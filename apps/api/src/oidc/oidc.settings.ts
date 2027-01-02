import { Inject, Injectable } from '@nestjs/common';
import {
  NEW_ACCOUNT_CHOICES,
  OidcSettings,
  type OidcResult,
  type OidcSave,
  type OidcSaveResult,
  type OidcStatus,
  type OidcTestResult,
} from '@s360/contracts';
import { consoleSettings, identityStates, oidcAttempts, oidcSignIns, type Db, type Tx } from '@s360/db';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { ENV, type Env } from '../config.js';
import { on, record, type ConsoleContext } from '../console/console.common.js';
import { sealerFor, type Sealer } from '../crypto/sealer.js';
import { CONSOLE_DB } from '../db/db.module.js';
import { OidcServer, type OidcClient } from './oidc.server.js';

const KEY = 'oidc';
const TEST_KEY = 'oidc_test';
const SEAL = `console-settings:${KEY}`;
const KEEP_DAYS = 30;
type Stored = Omit<OidcSettings, 'clientSecret'>;

/** The one connection to the company's OIDC server. The Console and the Master Samp Console change the same record. */
@Injectable()
export class OidcConnection {
  private readonly sealer: Sealer;
  readonly server: OidcServer;
  readonly redirectUri: string;
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.sealer = sealerFor(env);
    this.server = new OidcServer(env.NODE_ENV === 'production');
    this.redirectUri = `${new URL(env.WEB_ORIGIN).origin}/api/v1/auth/oidc/callback`;
  }

  private async load(tx: Db | Tx) {
    const [row] = await tx.select().from(consoleSettings).where(eq(consoleSettings.key, KEY));
    const r = OidcSettings.omit({ clientSecret: true }).safeParse(row?.value);
    return {
      saved: r.success ? (r.data as Stored) : null,
      version: row?.version ?? 0,
      sealed: row?.secretSealed ?? null,
    };
  }
  private client(s: Stored, sealed: string): OidcClient {
    return {
      issuer: s.issuer,
      clientId: s.clientId,
      secret: this.sealer.open(sealed, SEAL),
      redirectUri: this.redirectUri,
    };
  }

  /** The settings as the sign-in needs them, or null while it is switched off. */
  async live(): Promise<(Stored & { client: () => OidcClient }) | null> {
    if (!this.maybe) return null;
    const { saved, sealed } = await this.load(this.maybe);
    return saved?.enabled && sealed ? { ...saved, client: () => this.client(saved, sealed) } : null;
  }

  /** The issuer that links belong to, also while the sign-in is switched off. */
  async issuer(): Promise<string | null> {
    return (await this.load(on(this.maybe))).saved?.issuer ?? null;
  }
  /** Suspended everywhere, as the Master Console said last. */
  async suspended(who: { issuer: string; sub: string }): Promise<boolean> {
    const [s] = await on(this.maybe)
      .select({ active: identityStates.active })
      .from(identityStates)
      .where(and(eq(identityStates.issuer, who.issuer), eq(identityStates.sub, who.sub)));
    return s?.active === false;
  }

  /** The ID token rests in the session only for logging out, and only sealed. */
  seal = (idToken: string) => this.sealer.seal(idToken, 'oidc-id-token');
  /** Where the browser goes after logging out here, or null. Logging out here never waits on the other server for long. */
  async endAddress(sealed: string): Promise<string | null> {
    try {
      const s = await this.live();
      const back = `${new URL(this.env.WEB_ORIGIN).origin}/login`;
      return s && (await this.server.endAddress(s.client(), this.sealer.open(sealed, 'oidc-id-token'), back));
    } catch {
      return null;
    }
  }

  async note(result: OidcResult, who: { email: string | null; button: string | null }, detail: string | null = null) {
    const db = on(this.maybe);
    await db.insert(oidcSignIns).values({ result, ...who, detail });
    await db.delete(oidcSignIns).where(lt(oidcSignIns.at, new Date(Date.now() - KEEP_DAYS * 86_400_000)));
  }

  async status(): Promise<OidcStatus> {
    const db = on(this.maybe);
    const { saved: s, version, sealed } = await this.load(db);
    const [test] = await db.select().from(consoleSettings).where(eq(consoleSettings.key, TEST_KEY));
    const recent = await db.select().from(oidcSignIns).orderBy(desc(oidcSignIns.at)).limit(20);
    return {
      version: String(version),
      live: !!s?.enabled && sealed !== null,
      enabled: s?.enabled ?? false,
      source: s ? 'saved' : 'none',
      locked: null,
      issuer: s?.issuer ?? null,
      clientId: s?.clientId ?? null,
      hasSecret: sealed !== null,
      buttons: s?.buttons ?? [],
      buttonsFromServer: false,
      newAccounts: s?.newAccounts ?? 'off',
      newAccountChoices: NEW_ACCOUNT_CHOICES,
      redirectUris: [this.redirectUri],
      lastTest: (test?.value as { test: OidcStatus['lastTest'] } | undefined)?.test ?? null,
      recent: recent.map((r) => ({
        at: r.at.toISOString(),
        email: r.email,
        button: r.button,
        result: r.result as OidcResult,
        detail: r.detail,
      })),
    };
  }

  async save(a: ConsoleContext, { baseVersion, settings }: OidcSave): Promise<OidcSaveResult> {
    const { clientSecret, ...next } = settings;
    const result = await on(this.maybe).transaction(async (tx): Promise<Omit<OidcSaveResult, 'status'>> => {
      // The row may not exist yet, so a lock on it would not keep two people apart.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('console-oidc', 0))`);
      const { saved: now, version, sealed } = await this.load(tx);
      if (String(version) !== baseVersion)
        return { outcome: 'conflict', message: 'Someone else has changed the sign-in settings. Look at them again.' };
      const same = now?.issuer === next.issuer && now.clientId === next.clientId;
      const fields: Record<string, string> = {};
      if (this.env.NODE_ENV === 'production' && !next.issuer.startsWith('https://'))
        fields.issuer = 'Enter an address that starts with https://';
      // Otherwise someone could send the stored secret to a server of their own.
      if (!clientSecret && !(same && sealed))
        fields.clientSecret = 'Enter the client secret for this server and client';
      if (Object.keys(fields).length) return { outcome: 'refused', message: 'Some entries do not fit', fields };
      const secretSealed = clientSecret ? this.sealer.seal(clientSecret, SEAL) : sealed;
      const set = { value: next, secretSealed, version: version + 1, updatedAt: new Date() };
      await tx
        .insert(consoleSettings)
        .values({ key: KEY, ...set })
        .onConflictDoUpdate({ target: consoleSettings.key, set });
      if (!same || clientSecret)
        await tx
          .update(consoleSettings)
          .set({ value: { test: null } })
          .where(eq(consoleSettings.key, TEST_KEY));
      // Whoever is on the way with the old settings starts again.
      if (!same || !next.enabled) await tx.delete(oidcAttempts);
      await record(tx, a, {
        action: 'settings.changed',
        target: 'Client sign-in (OIDC)',
        before: now,
        after: { ...next, secretChanged: !!clientSecret },
      });
      return { outcome: 'applied' };
    });
    return { ...result, status: await this.status() };
  }

  async test(a: ConsoleContext): Promise<OidcTestResult> {
    const db = on(this.maybe);
    const { saved, version, sealed } = await this.load(db);
    if (!saved || !sealed) return { ok: false, message: 'Save the settings first', status: await this.status() };
    const wrong = await this.server.check(this.client(saved, sealed));
    const ok = wrong === null;
    const message = wrong ?? 'The OIDC server answers, and accepts the client ID and secret';
    await db.transaction(async (tx) => {
      // Changed meanwhile: the result says nothing about the settings as they are now.
      if ((await this.load(tx)).version === version) {
        const set = { value: { test: { at: new Date().toISOString(), ok, message } }, updatedAt: new Date() };
        await tx
          .insert(consoleSettings)
          .values({ key: TEST_KEY, ...set })
          .onConflictDoUpdate({ target: consoleSettings.key, set });
      }
      await record(tx, a, { action: 'oidc.tested', after: { ok, message } });
    });
    return { ok, message, status: await this.status() };
  }
}
