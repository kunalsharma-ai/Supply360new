import { Inject, Injectable } from '@nestjs/common';
import { OIDC_PROBLEMS } from '@s360/contracts';
import type {
  LoginResponse,
  OidcAsk,
  OidcEnter,
  OidcLink,
  OidcProblem,
  OidcWays,
  OidcWho,
  Person,
} from '@s360/contracts';
import { accessRequests, oidcAttempts, tenants, userIdentities, users, withTenant, type Db } from '@s360/db';
import { and, eq, gt, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { AccountsService } from '../accounts/accounts.service.js';
import { AuthService, type ClientInfo, type Issued } from '../auth/auth.service.js';
import { problem } from '../common/problem.js';
import { actorOf, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { on, readSetting, sha } from '../console/console.common.js';
import { CONSOLE_DB, DB } from '../db/db.module.js';
import { OidcError, random, type OidcPerson } from './oidc.server.js';
import { OidcConnection } from './oidc.settings.js';

export const ATTEMPT_MINUTES = 10;
/** What is kept between two requests. The ID token is sealed. */
type Who = OidcPerson;
/** A page of this application, never another site or a route of the server. */
export const ownPath = (v: string | null | undefined): string | null =>
  v && v.length <= 500 && /^\/(?![/\\])[^\\\s]*$/.test(v) && !/^\/api(\/|$)/.test(v) ? v : null;

/**
 * Signing in through the OIDC server. The browser holds only a random cookie. After the way back, `who` says which
 * workspaces the person has; `enter` goes on to the same two-step sign-in as a password does; `ask` is "Ask for an account".
 */
@Injectable()
export class OidcSignIn {
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    private readonly connection: OidcConnection,
    private readonly auth: AuthService,
    private readonly accounts: AccountsService,
    @Inject(DB) private readonly appDb: Db,
    private readonly audit: AuditService,
  ) {}
  private get db() {
    return on(this.maybe);
  }

  async ways(): Promise<OidcWays> {
    if (!this.maybe) return { buttons: [], newAccounts: 'off', emailOnly: false, registerUrl: null };
    const s = await this.connection.live();
    const { registerUrl } = await readSetting(this.db, 'accounts');
    return {
      buttons: !s ? [] : s.buttons.length ? s.buttons : [{ id: '', name: 'Sampledge account' }],
      newAccounts: s?.newAccounts ?? 'off',
      emailOnly: true,
      registerUrl: registerUrl || null,
    };
  }

  private async keep(v: Omit<typeof oidcAttempts.$inferInsert, 'browserHash' | 'expiresAt'>) {
    const cookie = random();
    await this.db.delete(oidcAttempts).where(lt(oidcAttempts.expiresAt, new Date()));
    await this.db.insert(oidcAttempts).values({
      ...v,
      browserHash: sha(cookie),
      expiresAt: new Date(Date.now() + ATTEMPT_MINUTES * 60_000),
    });
    return cookie;
  }

  /** Without a button it opens the identity server's own page: that is the address other Sampledge pages lead to. */
  async start(q: {
    button: string | null;
    loginHint: string | null;
    returnTo: string | null;
    purpose: 'enter' | 'link';
  }): Promise<{ to: string; cookie: string } | { problem: OidcProblem }> {
    const { button, purpose } = q;
    const s = await this.connection.live();
    if (!s || (button && !s.buttons.some((b) => b.id === button))) return { problem: 'off' };
    const a = { state: random(), nonce: random(), verifier: random(), button };
    try {
      const to = await this.connection.server.address(s.client(), { ...a, loginHint: q.loginHint });
      return { to, cookie: await this.keep({ ...a, purpose, returnTo: ownPath(q.returnTo) }) };
    } catch (e) {
      return { problem: await this.refused(e, { email: null, button }) };
    }
  }
  private async refused(e: unknown, who: { email: string | null; button: string | null }): Promise<OidcProblem> {
    if (!(e instanceof OidcError)) throw e;
    await this.connection.note('refused', who, e.message);
    return e.problem;
  }

  async callback(
    cookie: string | undefined,
    q: { state?: string; code?: string },
  ): Promise<{ cookie: string; purpose: string; returnTo: string | null } | { problem: OidcProblem }> {
    const s = await this.connection.live();
    if (!s) return { problem: 'off' };
    // Taken out at once, so that the same way back never counts twice.
    const [a] = cookie
      ? await this.db
          .delete(oidcAttempts)
          .where(and(eq(oidcAttempts.browserHash, sha(cookie)), isNull(oidcAttempts.identity)))
          .returning()
      : [];
    try {
      if (!a || a.expiresAt < new Date() || a.state !== q.state)
        throw new OidcError('expired', 'It took too long, or was started in another browser');
      if (!q.code) throw new OidcError('cancelled', 'The person went back, or the provider said no');
      const identity = await this.connection.server.identify(s.client(), q.code, a);
      if (await this.connection.suspended(identity))
        throw new OidcError('suspended', 'This Sampledge account is suspended');
      if (!identity.email && a.purpose === 'enter' && !(await this.accountsOf(identity)).length)
        throw new OidcError('unverified', 'The e-mail address is not confirmed with the provider');
      const { state, nonce, verifier, button, purpose, returnTo } = a;
      const kept: Who = { ...identity, idToken: this.connection.seal(identity.idToken) };
      const cookie = await this.keep({ state, nonce, verifier, button, purpose, returnTo, identity: kept });
      return { cookie, purpose, returnTo };
    } catch (e) {
      return { problem: await this.refused(e, { email: null, button: a?.button ?? null }) };
    }
  }

  // ───────────────────────────── after the way back ─────────────────────────────

  private async ticket(cookie: string | undefined) {
    const s = await this.connection.live();
    const [a] =
      s && cookie
        ? await this.db
            .select()
            .from(oidcAttempts)
            .where(
              and(
                eq(oidcAttempts.browserHash, sha(cookie)),
                isNotNull(oidcAttempts.identity),
                gt(oidcAttempts.expiresAt, new Date()),
              ),
            )
        : [];
    if (!s || !a) throw problem.unauthorized('oidc_expired', 'This took too long. Please start again.');
    const who = a.identity as Who;
    if (await this.connection.suspended(who)) throw problem.forbidden('suspended', OIDC_PROBLEMS.suspended);
    return { who, button: a.button, purpose: a.purpose, newAccounts: s.newAccounts };
  }
  private done = (cookie: string) => this.db.delete(oidcAttempts).where(eq(oidcAttempts.browserHash, sha(cookie)));

  /**
   * The accounts of this person. An account that was linked before counts by issuer and subject. Otherwise the address
   * has to match, and the password is asked for once, unless the address of the account was confirmed. An account that
   * belongs to another Sampledge account is never among them.
   */
  async accountsOf(who: Person & { email: string | null }) {
    const linked = sql<boolean>`exists (select 1 from ${userIdentities} i where i.user_id = ${users.id}
      and i.issuer = ${who.issuer} and i.sub = ${who.sub})`;
    const free = sql`not exists (select 1 from ${userIdentities} i where i.user_id = ${users.id})`;
    const confirmed = sql<boolean>`${users.emailConfirmedAt} is not null or exists (select 1 from ${accessRequests} r where r.tenant_id = ${users.tenantId}
      and r.email = ${users.email} and r.status = 'approved' and r.email_verified_at is not null)`;
    const rows = await this.db
      .select({
        tenantId: tenants.id,
        slug: tenants.slug,
        name: tenants.name,
        userId: users.id,
        email: users.email,
        status: users.status,
        tenantStatus: tenants.status,
        blocked: sql<boolean>`exists (select 1 from ${userIdentities} i where i.user_id = ${users.id} and i.blocked)`,
        linked,
        confirmed,
      })
      .from(users)
      .innerJoin(tenants, eq(tenants.id, users.tenantId))
      .where(or(linked, who.email ? and(eq(users.email, who.email), free) : undefined))
      .orderBy(tenants.name)
      .limit(50);
    // In one workspace the linked account wins over another one that has the address.
    return rows.filter((r) => r.linked || !rows.some((o) => o.linked && o.tenantId === r.tenantId));
  }
  private needsPassword = (r: { linked: boolean; confirmed: boolean }) => !r.linked && !r.confirmed;
  mayEnter = (r: { status: string; tenantStatus: string; blocked: boolean }) =>
    r.status === 'active' && r.tenantStatus === 'active' && !r.blocked;

  async who(cookie: string | undefined): Promise<OidcWho> {
    const t = await this.ticket(cookie);
    const mine = (await this.accountsOf(t.who)).filter(this.mayEnter);
    if (!mine.length && t.newAccounts === 'off')
      await this.connection.note('refused', { email: t.who.email, button: t.button }, 'There is no account for them');
    return {
      email: t.who.email,
      name: t.who.name,
      workspaces: mine.map((r) => ({ slug: r.slug, name: r.name, needsPassword: this.needsPassword(r) })),
      newAccounts: t.newAccounts,
    };
  }

  async enter(
    cookie: string | undefined,
    b: OidcEnter,
    client: ClientInfo,
  ): Promise<{ response: LoginResponse; issued: Issued }> {
    const t = await this.ticket(cookie);
    if (t.purpose !== 'enter') throw problem.unauthorized('oidc_expired', 'Please start again.');
    const r = (await this.accountsOf(t.who)).find((x) => x.slug === b.workspace && this.mayEnter(x));
    if (!r) throw problem.forbidden('no_account', 'You have no active account in this workspace');
    const proof = b.password ? { password: b.password } : b.link ? { link: b.link } : null;
    if (this.needsPassword(r) && !proof)
      throw problem.badRequest('password_needed', 'Enter the password of this account once');
    const out = await this.auth.enterWithIdentity(r, t.who, client, this.needsPassword(r) ? proof : null);
    await this.done(cookie!);
    await this.connection.note('signed-in', { email: t.who.email, button: t.button }, `Workspace ${r.slug}`);
    return out;
  }

  /** The ordinary request for an account: an admin of the workspace approves it. The answer never tells what exists. */
  async ask(cookie: string | undefined, b: OidcAsk, correlationId: string): Promise<void> {
    const t = await this.ticket(cookie);
    if (t.newAccounts !== 'approval')
      throw problem.forbidden('new_accounts_off', 'New accounts cannot be asked for here at the moment');
    const { email } = t.who;
    if (!email) throw problem.forbidden('unverified', OIDC_PROBLEMS.unverified);
    const made = await this.accounts.askWithIdentity(b, { ...t.who, email }, correlationId);
    await this.done(cookie!);
    await this.connection.note(
      made ? 'approval-requested' : 'refused',
      { email: t.who.email, button: t.button },
      made ? `Workspace ${b.tenant}` : `No request was made for "${b.tenant}"`,
    );
  }

  // ───────────────────────────── for somebody who is signed in ─────────────────────────────

  async linkOf(ctx: RequestContext, cookie: string | undefined): Promise<OidcLink> {
    const none = { available: false, linked: false, since: null, canUnlink: false, waiting: null };
    if (!this.maybe) return none;
    const available = (await this.connection.live()) !== null;
    const t = available && cookie ? await this.ticket(cookie).catch(() => null) : null;
    return withTenant(this.appDb, ctx.tenantId, async (tx) => {
      const [link] = await tx.select().from(userIdentities).where(eq(userIdentities.userId, ctx.userId));
      const [u] = await tx.select({ own: users.ownPassword }).from(users).where(eq(users.id, ctx.userId));
      return {
        available,
        linked: !!link,
        since: link?.createdAt.toISOString() ?? null,
        canUnlink: !!link && !!u?.own,
        waiting: t?.purpose === 'link' && !link ? { email: t.who.email } : null,
      };
    });
  }

  /** Under any address: the person is signed in here and there, and says so with a click. */
  async linkMe(ctx: RequestContext, cookie: string | undefined): Promise<void> {
    const t = await this.ticket(cookie);
    if (t.purpose !== 'link') throw problem.unauthorized('oidc_expired', 'Please start again.');
    await withTenant(this.appDb, ctx.tenantId, (tx) =>
      this.auth.link(tx, { id: ctx.userId, tenantId: ctx.tenantId, email: ctx.email }, t.who, ctx.correlationId, false),
    );
    await this.done(cookie!);
  }

  unlinkMe(ctx: RequestContext): Promise<void> {
    return withTenant(this.appDb, ctx.tenantId, async (tx) => {
      const [u] = await tx.select({ own: users.ownPassword }).from(users).where(eq(users.id, ctx.userId)).for('update');
      if (!u?.own)
        throw problem.conflict(
          'no_password',
          'Choose a password first, with "Forgot password" on the sign-in page. Without it you could not get in any more.',
        );
      const gone = await tx.delete(userIdentities).where(eq(userIdentities.userId, ctx.userId)).returning();
      if (!gone.length) return;
      await this.audit.write(tx, actorOf(ctx), {
        action: 'auth.oidc_unlinked',
        targetType: 'user',
        targetId: ctx.userId,
        details: { issuer: gone[0]!.issuer },
      });
    });
  }
}
