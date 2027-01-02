import { Inject, Injectable } from '@nestjs/common';
import type { IdentityAccount, IdentityFind, IdentityState, Person } from '@s360/contracts';
import { identityStates, masterRequestIds, sessions, userIdentities, users, type Db } from '@s360/db';
import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { problem } from '../common/problem.js';
import { inOneTransaction, on, record, tellWorkspace, type ConsoleContext } from '../console/console.common.js';
import { CONSOLE_DB } from '../db/db.module.js';
import { OidcConnection } from './oidc.settings.js';
import { OidcSignIn } from './oidc.signin.js';

/**
 * One person in every Samp application (docs/identity-contract.md of the Master Samp Console): who has an account here,
 * suspending a person everywhere, and logging out at the identity server. Console admins are never part of it.
 */
@Injectable()
export class OidcIdentities {
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    private readonly connection: OidcConnection,
    private readonly signIn: OidcSignIn,
  ) {}
  private get db() {
    return on(this.maybe);
  }
  private async mustBeOurs(p: Person) {
    if (p.issuer !== (await this.connection.issuer()))
      throw problem.badRequest('other_issuer', 'Samp360 DIY is not connected to this identity server');
  }

  async find(p: IdentityFind): Promise<{ accounts: IdentityAccount[] }> {
    await this.mustBeOurs(p);
    const rows = await this.signIn.accountsOf(p);
    return {
      accounts: rows.map((r) => ({
        id: r.userId,
        client: { id: r.tenantId, name: r.name },
        status: this.signIn.mayEnter(r) ? 'active' : 'suspended',
        linked: r.linked,
      })),
    };
  }

  /** Kept also when there is no account yet, so that a later one starts suspended. Only this block is ever lifted. */
  async state(a: ConsoleContext, s: IdentityState): Promise<{ ok: true; accounts: number }> {
    await this.mustBeOurs(s);
    return inOneTransaction(this.db, false, async (tx) => {
      const at = new Date(s.at);
      const person = { issuer: s.issuer, sub: s.sub };
      const newer = await tx
        .insert(identityStates)
        .values({ ...person, active: s.active, at })
        .onConflictDoUpdate({
          target: [identityStates.issuer, identityStates.sub],
          set: { active: s.active, at },
          setWhere: lt(identityStates.at, sql`excluded.at`),
        })
        .returning({ sub: identityStates.sub });
      const mine = await tx
        .select({ id: users.id, tenantId: users.tenantId, email: users.email, blocked: userIdentities.blocked })
        .from(userIdentities)
        .innerJoin(users, eq(users.id, userIdentities.userId))
        .where(and(eq(userIdentities.issuer, s.issuer), eq(userIdentities.sub, s.sub)));
      if (!newer.length) return { ok: true as const, accounts: mine.length };
      const changed = mine.filter((u) => u.blocked === s.active);
      if (changed.length)
        await tx
          .update(userIdentities)
          .set({ blocked: !s.active })
          .where(
            inArray(
              userIdentities.userId,
              changed.map((u) => u.id),
            ),
          );
      if (!s.active) await this.endSessions(tx, person);
      const action = s.active ? 'identity.reinstated' : 'identity.suspended';
      if (!mine.length) await record(tx, a, { action, target: 'A Sampledge account without an account here' });
      for (const u of changed) {
        await record(tx, a, { action, workspaceId: u.tenantId, target: u.email });
        await tellWorkspace(tx, a, u.tenantId, { action, targetType: 'user', targetId: u.id });
      }
      return { ok: true as const, accounts: mine.length };
    });
  }

  private async endSessions(tx: Pick<Db, 'update' | 'select'>, p: Person) {
    const theirs = tx
      .select({ id: userIdentities.userId })
      .from(userIdentities)
      .where(and(eq(userIdentities.issuer, p.issuer), eq(userIdentities.sub, p.sub)));
    await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(inArray(sessions.userId, theirs), isNull(sessions.revokedAt)));
  }

  /** The identity server says that somebody has logged out. It counts once. */
  async loggedOut(token: string): Promise<boolean> {
    const s = await this.connection.live();
    const t = s && (await this.connection.server.loggedOut(s.client(), token));
    if (!t) return false;
    const fresh = await this.db
      .insert(masterRequestIds)
      .values({ jti: `oidc:${t.jti}`, expiresAt: new Date(Date.now() + 10 * 60_000) })
      .onConflictDoNothing()
      .returning();
    if (!fresh.length) return false;
    if (t.sid)
      await this.db
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(sessions.oidcSid, t.sid), isNull(sessions.revokedAt)));
    else await this.endSessions(this.db, { issuer: s.issuer, sub: t.sub! });
    return true;
  }
}
