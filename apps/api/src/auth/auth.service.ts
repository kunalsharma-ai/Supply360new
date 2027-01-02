import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_LOOK,
  featuresOffFor,
  Look,
  LookTheme,
  permissionsFor,
  OIDC_PROBLEMS,
  type SignInRequest,
  type LoginResponse,
  type Role,
} from '@s360/contracts';
import {
  notifications,
  passwordResets,
  plans,
  platformFeaturesOff,
  sessions,
  settings,
  subscriptions,
  tenants,
  userIdentities,
  users,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import * as argon2 from 'argon2';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import { ENV, type Env } from '../config.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { sealerFor, Sealer } from '../crypto/sealer.js';
import { sha } from '../accounts/links.js';
import { subscriptionsOn } from '../console/console.common.js';
import { CONSOLE_DB, DB } from '../db/db.module.js';
import { SessionTokens } from './session-token.js';
import { newTotpSecret, otpauthUri, verifyTotp } from './totp.js';

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
/** Password-stage sessions only live long enough to enter a code. */
const MFA_STAGE_SECONDS = 10 * 60;
/** Used when the account does not exist, so timing does not reveal which e-mails are registered. */
const DUMMY_HASH = await argon2.hash('not-a-real-password-placeholder', { type: argon2.argon2id });

type Refusal = 'invalid' | 'locked' | 'suspended';
/** What a session keeps of the sign-in at the identity server: its id there, and the sealed ID token for logging out. */
export interface IdentitySession {
  sid: string | null;
  idToken: string | null;
}

export interface Issued {
  token: string;
  maxAgeSeconds: number;
}

export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
  correlationId: string;
}

@Injectable()
export class AuthService {
  readonly tokens: SessionTokens;
  readonly sealer: Sealer;
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
    @Inject(CONSOLE_DB) private readonly consoleDb: Db | null,
  ) {
    this.tokens = new SessionTokens(env.SESSION_SECRET);
    this.sealer = sealerFor(env);
  }

  static hashPassword(p: string) {
    return argon2.hash(p, { type: argon2.argon2id });
  }

  /**
   * The workspace may be left out: then it is found from the address. Every workspace with that address checks the
   * password, and a wrong one counts there as always, so leaving it out gives nobody more tries.
   */
  async login(req: SignInRequest, client: ClientInfo): Promise<{ response: LoginResponse; issued: Issued | null }> {
    const found = await this.workspacesFor(req);
    if (!found.length) {
      await argon2.verify(DUMMY_HASH, req.password);
      throw this.refusal('invalid');
    }
    const right: typeof found = [];
    let worst: Refusal = 'invalid';
    for (const t of found) {
      // Failures are committed (counter, lock, audit) and only then reported, so a throw cannot roll them back.
      const r = await withTenant(this.db, t.id, (tx) => this.checkPassword(tx, t, req, client));
      if ('user' in r) right.push(t);
      else if (r.refused !== 'invalid') worst = r.refused;
    }
    if (!right.length) throw this.refusal(worst);
    if (right.length > 1)
      return {
        response: { stage: 'workspace', workspaces: right.map(({ slug, name }) => ({ slug, name })) },
        issued: null,
      };
    const tenant = right[0]!;
    return withTenant(this.db, tenant.id, async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.email, req.email)).for('update').limit(1);
      if (!user) throw this.refusal('invalid');
      return this.firstStepDone(tx, tenant, user, client, 'auth.password_accepted');
    });
  }

  private async workspacesFor(req: SignInRequest) {
    const columns = { id: tenants.id, slug: tenants.slug, name: tenants.name };
    if (req.tenant)
      return this.db
        .select(columns)
        .from(tenants)
        .where(and(eq(tenants.slug, req.tenant), eq(tenants.status, 'active')))
        .limit(1);
    if (!this.consoleDb) throw problem.badRequest('workspace_needed', 'Enter your workspace');
    return this.consoleDb
      .select(columns)
      .from(users)
      .innerJoin(tenants, eq(tenants.id, users.tenantId))
      .where(and(eq(users.email, req.email), eq(users.status, 'active'), eq(tenants.status, 'active')))
      .orderBy(tenants.name)
      .limit(20);
  }

  private refusal(why: Refusal) {
    if (why === 'locked')
      return problem.locked('Too many attempts. Try again in 15 minutes or ask an admin to unlock the account.');
    if (why === 'suspended') return problem.forbidden('suspended', OIDC_PROBLEMS.suspended);
    return problem.unauthorized('invalid_credentials', 'Workspace, e-mail or password is wrong');
  }

  /** In the caller's transaction, which has to be committed also when the answer is no. */
  private async checkPassword(
    tx: Tx,
    tenant: { id: string },
    req: { email: string; password: string },
    client: ClientInfo,
  ): Promise<{ user: typeof users.$inferSelect } | { refused: Refusal }> {
    const [user] = await tx
      .select()
      .from(users)
      .where(and(eq(users.tenantId, tenant.id), eq(users.email, req.email)))
      .for('update')
      .limit(1);
    const actor = {
      tenantId: tenant.id,
      userId: user?.id ?? null,
      email: req.email,
      correlationId: client.correlationId,
    };
    if (!user) {
      await argon2.verify(DUMMY_HASH, req.password);
      await this.audit.write(tx, actor, {
        action: 'auth.sign_in_failed',
        targetType: 'user',
        details: { reason: 'unknown_user' },
      });
      return { refused: 'invalid' };
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await this.audit.write(tx, actor, {
        action: 'auth.sign_in_refused_locked',
        targetType: 'user',
        targetId: user.id,
      });
      return { refused: 'locked' };
    }
    const ok = await argon2.verify(user.passwordHash, req.password);
    if (!ok || user.status !== 'active') {
      const failures = user.failedSignIns + 1;
      const lock = failures >= MAX_FAILURES ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null;
      await tx
        .update(users)
        .set({ failedSignIns: lock ? 0 : failures, lockedUntil: lock })
        .where(eq(users.id, user.id));
      await this.audit.write(tx, actor, {
        action: lock ? 'auth.account_locked' : 'auth.sign_in_failed',
        targetType: 'user',
        targetId: user.id,
        details: { reason: ok ? 'disabled' : 'bad_password' },
      });
      return { refused: lock ? 'locked' : 'invalid' };
    }
    // Said only to somebody who knows the password.
    const [link] = await tx.select().from(userIdentities).where(eq(userIdentities.userId, user.id)).limit(1);
    if (link?.blocked) {
      await this.audit.write(tx, actor, {
        action: 'auth.sign_in_refused_suspended',
        targetType: 'user',
        targetId: user.id,
      });
      return { refused: 'suspended' };
    }
    await tx.update(users).set({ failedSignIns: 0, lockedUntil: null }).where(eq(users.id, user.id));
    return { user };
  }

  /** The first of the two steps is done: what the second one asks for, and a session that is good for that alone. */
  private async firstStepDone(
    tx: Tx,
    tenant: { id: string; slug: string },
    user: typeof users.$inferSelect,
    client: ClientInfo,
    action: string,
    via?: IdentitySession,
  ): Promise<{ response: LoginResponse; issued: Issued }> {
    let response: LoginResponse;
    if (user.mfaEnabled && user.totpSecret) {
      response = { stage: 'mfa_challenge' };
    } else {
      const secret = newTotpSecret();
      await tx
        .update(users)
        .set({ totpSecret: this.sealer.seal(secret, `totp:${user.id}`) })
        .where(eq(users.id, user.id));
      response = { stage: 'mfa_setup', otpauthUri: otpauthUri(secret, `${tenant.slug}:${user.email}`) };
    }
    const [s] = await tx
      .insert(sessions)
      .values({
        tenantId: tenant.id,
        userId: user.id,
        stage: 'password',
        oidcSid: via?.sid ?? null,
        oidcIdToken: via?.idToken ?? null,
        expiresAt: new Date(Date.now() + MFA_STAGE_SECONDS * 1000),
        ip: client.ip,
        userAgent: client.userAgent?.slice(0, 300) ?? null,
      })
      .returning({ id: sessions.id });
    await this.audit.write(
      tx,
      { tenantId: tenant.id, userId: user.id, email: user.email, correlationId: client.correlationId },
      { action, targetType: 'user', targetId: user.id },
    );
    const token = await this.tokens.sign({ sid: s!.id, tid: tenant.id }, MFA_STAGE_SECONDS);
    return { response, issued: { token, maxAgeSeconds: MFA_STAGE_SECONDS } };
  }

  /**
   * The same first step for somebody the OIDC server has confirmed (src/oidc). `proof` is needed while nothing else shows
   * that the account is theirs: its password, or a one-time link made for it. Two-step sign-in still follows.
   */
  async enterWithIdentity(
    to: { tenantId: string; userId: string; email: string },
    who: { issuer: string; sub: string } & IdentitySession,
    client: ClientInfo,
    proof: { password: string } | { link: string } | null,
  ): Promise<{ response: LoginResponse; issued: Issued }> {
    const r = await withTenant(this.db, to.tenantId, async (tx) => {
      if (proof && 'password' in proof) {
        const checked = await this.checkPassword(tx, { id: to.tenantId }, { ...to, password: proof.password }, client);
        if ('refused' in checked) return checked;
      }
      if (proof && 'link' in proof) await this.useLink(tx, to.userId, proof.link);
      const [user] = await tx.select().from(users).where(eq(users.id, to.userId)).for('update').limit(1);
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, to.tenantId)).limit(1);
      if (!user || user.status !== 'active' || tenant?.status !== 'active')
        throw problem.forbidden('no_account', 'You have no active account in this workspace');
      if (user.lockedUntil && user.lockedUntil > new Date()) return { refused: 'locked' as const };
      await this.link(tx, user, who, client.correlationId, true);
      return this.firstStepDone(tx, tenant, user, client, 'auth.oidc_accepted', who);
    });
    if ('refused' in r) throw this.refusal(r.refused);
    return r;
  }

  /** The link works once, like the one for a new password, and all others of the account end with it. */
  private async useLink(tx: Tx, userId: string, token: string) {
    const open = and(
      eq(passwordResets.userId, userId),
      isNull(passwordResets.usedAt),
      gt(passwordResets.expiresAt, new Date()),
    );
    const [mine] = await tx
      .select({ id: passwordResets.id })
      .from(passwordResets)
      .where(and(eq(passwordResets.tokenHash, sha(token)), open))
      .for('update');
    if (!mine)
      throw problem.badRequest('link_invalid', 'This link has been used already or has run out. Ask for a new one.');
    await tx.update(passwordResets).set({ usedAt: new Date() }).where(open);
  }

  /** One account belongs to one Sampledge account, and the other way round within a workspace. */
  async link(
    tx: Tx,
    user: { id: string; tenantId: string; email: string },
    who: { issuer: string; sub: string },
    correlationId: string,
    tell: boolean,
  ): Promise<void> {
    const [now] = await tx.select().from(userIdentities).where(eq(userIdentities.userId, user.id)).limit(1);
    if (now?.issuer === who.issuer && now.sub === who.sub) return;
    // Written out, because the app's role cannot fill in whether somebody is suspended everywhere.
    const made = now
      ? null
      : await tx.execute(
          sql`insert into user_identities (tenant_id, user_id, issuer, sub) values (${user.tenantId}, ${user.id}, ${who.issuer}, ${who.sub}) on conflict do nothing returning id`,
        );
    if (!made?.rows.length)
      throw problem.conflict(
        'linked_already',
        'This account, or your Sampledge account, is linked to another one here',
      );
    await this.audit.write(
      tx,
      { tenantId: user.tenantId, userId: user.id, email: user.email, correlationId },
      { action: 'auth.oidc_linked', targetType: 'user', targetId: user.id, details: { issuer: who.issuer } },
    );
    if (tell)
      await tx.insert(notifications).values({
        tenantId: user.tenantId,
        userId: user.id,
        kind: 'account.linked',
        severity: 'info',
        title: 'Your Sampledge account now opens this workspace',
        body: 'Your password here keeps working. You can undo the link under Your account.',
        link: '/account',
      });
  }

  /** Completes MFA (first enrolment or a challenge) and swaps the password-stage session for a full one. */
  async completeMfa(ctx: RequestContext, code: string, client: ClientInfo): Promise<Issued> {
    const issued = await withTenant(this.db, ctx.tenantId, async (tx): Promise<Issued | null> => {
      const [user] = await tx.select().from(users).where(eq(users.id, ctx.userId)).for('update').limit(1);
      if (!user?.totpSecret) throw problem.badRequest('mfa_not_started', 'Sign in again to set up your authenticator');
      const secret = this.sealer.open(user.totpSecret, `totp:${user.id}`);
      const step = verifyTotp(secret, code);
      const actor = { tenantId: ctx.tenantId, userId: user.id, email: user.email, correlationId: client.correlationId };
      if (step === null || (user.totpLastStep !== null && step <= user.totpLastStep)) {
        await this.audit.write(tx, actor, { action: 'auth.mfa_failed', targetType: 'user', targetId: user.id });
        return null;
      }
      const [step1] = await tx.select().from(sessions).where(eq(sessions.id, ctx.sessionId)).limit(1);
      const enrolling = !user.mfaEnabled;
      await tx
        .update(users)
        .set({ mfaEnabled: true, totpLastStep: step, lastSignInAt: new Date() })
        .where(eq(users.id, user.id));
      await tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, ctx.sessionId));
      const ttl = this.env.SESSION_TTL_HOURS * 3600;
      const [s] = await tx
        .insert(sessions)
        .values({
          tenantId: ctx.tenantId,
          userId: user.id,
          stage: 'full',
          oidcSid: step1?.oidcSid ?? null,
          oidcIdToken: step1?.oidcIdToken ?? null,
          expiresAt: new Date(Date.now() + ttl * 1000),
          ip: client.ip,
          userAgent: client.userAgent?.slice(0, 300) ?? null,
        })
        .returning({ id: sessions.id });
      await this.audit.write(tx, actor, {
        action: enrolling ? 'auth.mfa_enrolled' : 'auth.signed_in',
        targetType: 'user',
        targetId: user.id,
      });
      return { token: await this.tokens.sign({ sid: s!.id, tid: ctx.tenantId }, ttl), maxAgeSeconds: ttl };
    });
    if (!issued)
      throw problem.unauthorized('invalid_code', 'That code is not valid. Use the current code from your app.');
    return issued;
  }

  /** Answers with what the identity server needs to end the sign-in there too, for somebody who came from it. */
  logout(ctx: RequestContext): Promise<string | null> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [s] = await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.id, ctx.sessionId))
        .returning({ idToken: sessions.oidcIdToken });
      await this.audit.write(
        tx,
        { tenantId: ctx.tenantId, userId: ctx.userId, email: ctx.email, correlationId: ctx.correlationId },
        {
          action: 'auth.signed_out',
          targetType: 'session',
          targetId: ctx.sessionId,
        },
      );
      return s?.idToken ?? null;
    });
  }

  /** The person's saved look, and the workspace's theme for people who have not chosen one. */
  lookOf(ctx: RequestContext) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [u] = await tx.select({ look: users.look }).from(users).where(eq(users.id, ctx.userId)).limit(1);
      const [t] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, 'tenant')).limit(1);
      const look = Look.safeParse(u?.look);
      const theme = LookTheme.safeParse((t?.value as { defaultTheme?: unknown } | undefined)?.defaultTheme);
      return { look: look.success ? look.data : null, defaultTheme: theme.success ? theme.data : DEFAULT_LOOK.theme };
    });
  }

  async saveLook(ctx: RequestContext, look: Look): Promise<void> {
    await withTenant(this.db, ctx.tenantId, (tx) => tx.update(users).set({ look }).where(eq(users.id, ctx.userId)));
  }

  /** Resolves a cookie to a context, or null when the session is unknown, revoked, expired or the user is disabled. */
  async resolve(token: string, correlationId: string): Promise<(RequestContext & { stage: string }) | null> {
    const claims = await this.tokens.verify(token);
    if (!claims) return null;
    return withTenant(this.db, claims.tid, async (tx) => {
      const [row] = await tx
        .select({
          s: sessions,
          u: users,
          t: tenants,
          planFeatures: plans.features,
          featuresOn: subscriptions.featuresOn,
          featuresOff: subscriptions.featuresOff,
          blocked: userIdentities.blocked,
          platformOff: sql<string[]>`array(select ${platformFeaturesOff.feature} from ${platformFeaturesOff})`,
        })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .innerJoin(tenants, eq(tenants.id, sessions.tenantId))
        .leftJoin(subscriptions, and(eq(subscriptions.tenantId, sessions.tenantId), subscriptionsOn))
        .leftJoin(plans, eq(plans.id, subscriptions.planId))
        .leftJoin(userIdentities, eq(userIdentities.userId, users.id))
        .where(and(eq(sessions.id, claims.sid), isNull(sessions.revokedAt), sql`${sessions.expiresAt} > now()`))
        .limit(1);
      if (!row || row.u.status !== 'active' || row.t.status !== 'active' || row.blocked) return null;
      const roles = row.u.roles as Role[];
      return {
        tenantId: row.t.id,
        tenantSlug: row.t.slug,
        tenantName: row.t.name,
        userId: row.u.id,
        email: row.u.email,
        name: row.u.name,
        roles,
        permissions: permissionsFor(roles),
        featuresOff: featuresOffFor({
          planFeatures: row.planFeatures,
          featuresOn: row.featuresOn ?? [],
          featuresOff: row.featuresOff ?? [],
          platformOff: row.platformOff,
        }),
        sessionId: row.s.id,
        correlationId,
        stage: row.s.stage,
      };
    });
  }
}
