import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  canGrant,
  permissionsFor,
  type AccessDecision,
  type AccessRequest,
  type ForgotPassword,
  type Permission,
  type ResetPassword,
  type Role,
  type SignupRequest,
} from '@s360/contracts';
import {
  accessRequests,
  notifications,
  passwordResets,
  sessions,
  settings,
  tenants,
  users,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { and, count, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { AlertsService } from '../alerts/alerts.service.js';
import type { Mail } from '../alerts/transport.js';
import { ConsoleMail } from '../console/console.mail.js';
import { actorOf, AuditService } from '../audit/audit.service.js';
import { AuthService } from '../auth/auth.service.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { ENV, type Env } from '../config.js';
import { CONSOLE_DB, DB } from '../db/db.module.js';
import { roomForOneMore } from '../users/user-limit.js';
import { accountMail, newToken, sha, tenantOf } from './links.js';

/** Open requests one workspace keeps, so the public page cannot fill the database. */
const MAX_PENDING = 200;
const MAX_LINKS_PER_HOUR = 3;
const MAIL_LINK_MINUTES = 30;
const ADMIN_LINK_MINUTES = 60;

/** Everybody in the workspace whose roles include a permission gets a personal notification. */
export async function notifyHolders(
  tx: Tx,
  tenantId: string,
  permission: Permission,
  n: { kind: string; title: string; body: string; link: string },
) {
  const all = await tx.select({ id: users.id, roles: users.roles }).from(users).where(eq(users.status, 'active'));
  const to = all.filter((u) => permissionsFor(u.roles as Role[]).includes(permission));
  if (to.length)
    await tx.insert(notifications).values(to.map((u) => ({ tenantId, userId: u.id, severity: 'info', ...n })));
}

/**
 * Accounts from the sign-up page and one-time password links. The public routes answer the same whatever they find,
 * so they never tell whether a workspace or an account exists; mail goes out after the answer.
 */
@Injectable()
export class AccountsService {
  private readonly log = new Logger('Accounts');
  private readonly baseUrl: string;
  /** Mails still on their way. Tests wait for them. */
  readonly outbox = new Set<Promise<unknown>>();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) env: Env,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
    @Inject(CONSOLE_DB) private readonly consoleDb: Db | null,
    private readonly platformMail: ConsoleMail,
  ) {
    this.baseUrl = env.WEB_ORIGIN.replace(/\/+$/, '');
  }

  private later(work: Promise<unknown>) {
    const p = work.catch((e: Error) => this.log.error(`mail: ${e.message}`)).finally(() => this.outbox.delete(p));
    this.outbox.add(p);
  }

  private mail(subject: string, text: string, link?: { href: string; label: string }): Mail {
    return accountMail(this.baseUrl, subject, text, link);
  }

  private async tenantBySlug(slug: string) {
    const [t] = await this.db.select().from(tenants).where(eq(tenants.slug, slug)).limit(1);
    return t?.status === 'active' ? t : null;
  }

  // ───────────────────────────── asking for an account ─────────────────────────────

  async signup(b: SignupRequest, correlationId: string): Promise<void> {
    // Hashed first in every case, so the time taken says nothing either.
    const passwordHash = await AuthService.hashPassword(b.password);
    await this.request(b, correlationId, { passwordHash });
  }

  /** The same request from somebody the OIDC server has confirmed: no password, and the address is known to be theirs. */
  askWithIdentity(
    b: Omit<SignupRequest, 'email' | 'password'>,
    who: { issuer: string; sub: string; email: string },
    correlationId: string,
  ): Promise<boolean> {
    return this.request({ ...b, email: who.email }, correlationId, { who });
  }

  /** True when there is a new request. Only the log and the Console may know that, never the person who asks. */
  private async request(
    b: Omit<SignupRequest, 'password'>,
    correlationId: string,
    by: { passwordHash: string; who?: undefined } | { who: { issuer: string; sub: string }; passwordHash?: undefined },
  ): Promise<boolean> {
    const tenant = await this.tenantBySlug(b.tenant);
    if (!tenant) return false;
    const canMail = !by.who && (await this.alerts.canMail(tenant.id));
    const { token, hash } = newToken(tenant.id);
    const created = await withTenant(this.db, tenant.id, async (tx) => {
      const actor = { tenantId: tenant.id, userId: null, email: b.email, correlationId };
      const [cfg] = await tx
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, 'tenant'))
        .limit(1);
      if ((cfg?.value as { signups?: boolean } | undefined)?.signups === false) return false;
      const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, b.email)).limit(1);
      if (user) {
        await this.audit.write(tx, actor, {
          action: 'access.request_ignored',
          targetType: 'user',
          targetId: user.id,
          details: { reason: 'has_account' },
        });
        return false;
      }
      const [open] = await tx.select({ n: count() }).from(accessRequests).where(eq(accessRequests.status, 'pending'));
      if ((open?.n ?? 0) >= MAX_PENDING) return false;
      // A second request for the same address changes nothing: it must not swap the password of the first.
      const [row] = await tx
        .insert(accessRequests)
        .values({
          tenantId: tenant.id,
          email: b.email,
          name: b.name,
          phone: b.phone ?? null,
          designation: b.designation ?? null,
          country: b.country ?? null,
          note: b.note ?? null,
          passwordHash: by.passwordHash ?? null,
          verifyHash: canMail ? hash : null,
          ...(by.who ? { emailVerifiedAt: new Date(), oidcIssuer: by.who.issuer, oidcSub: by.who.sub } : {}),
        })
        .onConflictDoNothing()
        .returning({ id: accessRequests.id });
      if (!row) return false;
      await notifyHolders(tx, tenant.id, 'users.manage', {
        kind: 'access.requested',
        title: `${b.name} asks for an account`,
        body: `${b.email}. Nobody gets in until you approve it and choose the roles.`,
        link: '/users?tab=requests',
      });
      await this.audit.write(tx, actor, { action: 'access.requested', targetType: 'access_request', targetId: row.id });
      return true;
    });
    if (created && canMail)
      this.later(
        this.alerts.mailTo(
          tenant.id,
          b.email,
          this.mail(
            'Confirm your e-mail address',
            'Someone asked for a Samp360 DIY account with this address. If it was you, confirm it. An admin then looks at your request. If it was not you, ignore this mail.',
            {
              href: `${this.baseUrl}/verify#${token}`,
              label: 'Confirm my address',
            },
          ),
        ),
      );
    return created;
  }

  async verify(token: string): Promise<void> {
    const tid = tenantOf(token);
    const ok =
      tid &&
      (await withTenant(this.db, tid, async (tx) => {
        const r = await tx
          .update(accessRequests)
          .set({ emailVerifiedAt: new Date(), verifyHash: null })
          .where(and(eq(accessRequests.verifyHash, sha(token)), eq(accessRequests.status, 'pending')))
          .returning({ id: accessRequests.id });
        return r.length > 0;
      }));
    if (!ok) throw problem.badRequest('link_invalid', 'This link has been used already or is no longer valid.');
  }

  list(ctx: RequestContext): Promise<{ items: AccessRequest[] }> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx.select().from(accessRequests).orderBy(desc(accessRequests.createdAt)).limit(200);
      const order = { pending: 0 } as Record<string, number>;
      return {
        items: rows
          .sort((a, b) => (order[a.status] ?? 1) - (order[b.status] ?? 1))
          .map((r) => ({
            id: r.id,
            name: r.name,
            email: r.email,
            phone: r.phone,
            designation: r.designation,
            country: r.country,
            note: r.note,
            status: r.status as AccessRequest['status'],
            emailVerified: !!r.emailVerifiedAt,
            createdAt: r.createdAt.toISOString(),
            decidedAt: r.decidedAt?.toISOString() ?? null,
            reason: r.reason,
          })),
      };
    });
  }

  async decide(ctx: RequestContext, id: string, d: AccessDecision) {
    if (d.decision === 'approve') {
      const bad = d.roles.filter((r) => !canGrant(ctx.permissions, r));
      if (bad.length) throw problem.forbidden('role_not_grantable', `You cannot grant ${bad.join(', ')}`);
    }
    // For an account without a password. "Forgot password" can set one later.
    const unusable = await AuthService.hashPassword(randomBytes(32).toString('base64url'));
    const { email, viaOidc } = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const [r] = await tx.select().from(accessRequests).where(eq(accessRequests.id, id)).for('update').limit(1);
      if (!r) throw problem.notFound('Request not found');
      if (r.status !== 'pending' || !(r.passwordHash || r.oidcSub))
        throw problem.conflict('already_decided', 'Someone has already decided this request');
      let userId: string | null = null;
      if (d.decision === 'approve') {
        const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, r.email)).limit(1);
        if (taken) throw problem.conflict('email_taken', 'Someone in this workspace already uses that e-mail');
        await roomForOneMore(tx, ctx.tenantId);
        const [u] = await tx
          .insert(users)
          .values({
            tenantId: ctx.tenantId,
            email: r.email,
            name: r.name,
            roles: d.roles,
            passwordHash: r.passwordHash ?? unusable,
            ownPassword: r.passwordHash !== null,
            emailConfirmedAt: r.emailVerifiedAt,
          })
          .returning({ id: users.id });
        userId = u!.id;
        if (r.oidcIssuer && r.oidcSub)
          // Written out, because the app's role may fill in only these columns.
          await tx.execute(
            sql`insert into user_identities (tenant_id, user_id, issuer, sub) values (${ctx.tenantId}, ${userId}, ${r.oidcIssuer}, ${r.oidcSub}) on conflict do nothing`,
          );
      }
      await tx
        .update(accessRequests)
        .set({
          status: d.decision === 'approve' ? 'approved' : 'declined',
          reason: d.decision === 'decline' ? d.reason : null,
          passwordHash: null,
          verifyHash: null,
          decidedBy: ctx.userId,
          decidedAt: new Date(),
        })
        .where(eq(accessRequests.id, id));
      await this.audit.write(tx, actorOf(ctx), {
        action: d.decision === 'approve' ? 'access.approved' : 'access.declined',
        targetType: userId ? 'user' : 'access_request',
        targetId: userId ?? id,
        reason: d.decision === 'decline' ? d.reason : null,
        details: {
          email: r.email,
          ...(d.decision === 'approve' ? { roles: d.roles, emailVerified: !!r.emailVerifiedAt } : {}),
        },
      });
      return { email: r.email, viaOidc: !r.passwordHash };
    });
    if (await this.alerts.canMail(ctx.tenantId))
      this.later(
        this.alerts.mailTo(
          ctx.tenantId,
          email,
          d.decision === 'approve'
            ? this.mail(
                'Your account is ready',
                `An admin approved your account in the workspace ${ctx.tenantSlug}. ${viaOidc ? 'Sign in the same way as when you asked for it.' : 'Sign in with the password you chose.'}`,
                { href: `${this.baseUrl}/login`, label: 'Sign in' },
              )
            : this.mail(
                'Your account request',
                'An admin looked at your request for a Samp360 DIY account and did not approve it. Ask them if you think this is a mistake.',
              ),
        ),
      );
    return { ok: true };
  }

  // ───────────────────────────── a new password ─────────────────────────────

  private async link(tx: Tx, tenantId: string, userId: string, minutes: number, createdBy: string | null) {
    const { token, hash } = newToken(tenantId);
    const expiresAt = new Date(Date.now() + minutes * 60_000);
    await tx.insert(passwordResets).values({ tenantId, userId, tokenHash: hash, expiresAt, createdBy });
    // After the #, so it never reaches a server log or another site.
    return { url: `${this.baseUrl}/reset#${token}`, expiresAt };
  }

  async forgot(b: ForgotPassword, correlationId: string): Promise<void> {
    // Everything happens after the answer, so its time does not tell whether the account exists.
    this.later(
      this.workspacesFor(b).then(async (ids) => {
        for (const id of ids) await this.forgotWork(id, b.email, correlationId);
      }),
    );
  }

  /** Without the workspace, every one that has an account with this address. */
  private async workspacesFor(b: ForgotPassword): Promise<string[]> {
    if (b.tenant) {
      const t = await this.tenantBySlug(b.tenant);
      return t ? [t.id] : [];
    }
    if (!this.consoleDb) return [];
    const rows = await this.consoleDb
      .select({ id: tenants.id })
      .from(users)
      .innerJoin(tenants, eq(tenants.id, users.tenantId))
      .where(and(eq(users.email, b.email), eq(users.status, 'active'), eq(tenants.status, 'active')))
      .limit(20);
    return rows.map((r) => r.id);
  }

  private async forgotWork(tenantId: string, email: string, correlationId: string) {
    const canMail = await this.alerts.canMail(tenantId);
    const platform = !canMail && this.consoleDb !== null && (await this.platformMail.ready());
    const url = await withTenant(this.db, tenantId, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.email, email)).for('update').limit(1);
      if (!u || u.status !== 'active') return null;
      const hourAgo = new Date(Date.now() - 3_600_000);
      const actor = { tenantId, userId: u.id, email: u.email, correlationId };
      // Nobody else in the workspace could make the link, so it goes through the mail server of the platform.
      const alone = async () => {
        const all = await tx.select({ id: users.id, roles: users.roles }).from(users).where(eq(users.status, 'active'));
        return !all.some((x) => x.id !== u.id && permissionsFor(x.roles as Role[]).includes('users.manage'));
      };
      if (canMail || (platform && (await alone()))) {
        const recent = await tx
          .select({ id: passwordResets.id })
          .from(passwordResets)
          .where(
            and(
              eq(passwordResets.userId, u.id),
              gt(passwordResets.createdAt, hourAgo),
              isNull(passwordResets.createdBy),
            ),
          );
        if (recent.length >= MAX_LINKS_PER_HOUR) return null;
        await this.audit.write(tx, actor, {
          action: 'auth.password_link_requested',
          targetType: 'user',
          targetId: u.id,
          details: { via: 'email' },
        });
        return (await this.link(tx, tenantId, u.id, MAIL_LINK_MINUTES, null)).url;
      }
      // No mail set up: an admin makes the link and hands it over. One reminder an hour is enough.
      const title = `${u.name} needs a new password`;
      const [told] = await tx
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.kind, 'access.password'),
            eq(notifications.title, title),
            gt(notifications.createdAt, hourAgo),
          ),
        )
        .limit(1);
      if (told) return null;
      await notifyHolders(tx, tenantId, 'users.manage', {
        kind: 'access.password',
        title,
        body: `${u.email} pressed "Forgot password". Check with the person, then make a link under People and roles.`,
        link: '/users',
      });
      await this.audit.write(tx, actor, {
        action: 'auth.password_link_requested',
        targetType: 'user',
        targetId: u.id,
        details: { via: 'admin' },
      });
      return null;
    });
    if (!url) return;
    const subject = 'Choose a new password';
    const text = `Someone asked for a new Samp360 DIY password for this address. The link works once, for ${MAIL_LINK_MINUTES} minutes. If it was not you, ignore this mail: nothing has changed.`;
    const link = { href: url, label: subject };
    if (canMail) await this.alerts.mailTo(tenantId, email, this.mail(subject, text, link));
    else await this.platformMail.sendLink(email, subject, text, link);
  }

  /** An admin makes the link and hands it over. The person's authenticator app still protects the account. */
  resetLink(ctx: RequestContext, userId: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!u) throw problem.notFound('User not found');
      if (!(u.roles as Role[]).every((r) => canGrant(ctx.permissions, r)))
        throw problem.forbidden('role_not_grantable', 'You cannot make a link for someone with more rights than you');
      if (u.status !== 'active') throw problem.badRequest('user_disabled', 'Enable the account first');
      const l = await this.link(tx, ctx.tenantId, u.id, ADMIN_LINK_MINUTES, ctx.userId);
      await this.audit.write(tx, actorOf(ctx), {
        action: 'user.password_link_created',
        targetType: 'user',
        targetId: u.id,
      });
      return { url: l.url, expiresAt: l.expiresAt.toISOString() };
    });
  }

  async reset(b: ResetPassword, correlationId: string): Promise<void> {
    const passwordHash = await AuthService.hashPassword(b.password);
    const tid = tenantOf(b.token);
    const done =
      tid &&
      (await withTenant(this.db, tid, async (tx) => {
        const [r] = await tx
          .update(passwordResets)
          .set({ usedAt: new Date() })
          .where(
            and(
              eq(passwordResets.tokenHash, sha(b.token)),
              isNull(passwordResets.usedAt),
              gt(passwordResets.expiresAt, new Date()),
            ),
          )
          .returning();
        if (!r) return false;
        const [u] = await tx
          .update(users)
          .set({ passwordHash, ownPassword: true, failedSignIns: 0, lockedUntil: null })
          .where(and(eq(users.id, r.userId), eq(users.status, 'active')))
          .returning({ id: users.id, email: users.email });
        if (!u) return false;
        const now = new Date();
        await tx
          .update(passwordResets)
          .set({ usedAt: now })
          .where(and(eq(passwordResets.userId, u.id), isNull(passwordResets.usedAt)));
        await tx
          .update(sessions)
          .set({ revokedAt: now })
          .where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt)));
        await this.audit.write(
          tx,
          { tenantId: tid, userId: u.id, email: u.email, correlationId },
          { action: 'user.password_reset', targetType: 'user', targetId: u.id, details: { via: 'link' } },
        );
        return true;
      }));
    if (!done)
      throw problem.badRequest('link_invalid', 'This link has been used already or has run out. Ask for a new one.');
  }
}
