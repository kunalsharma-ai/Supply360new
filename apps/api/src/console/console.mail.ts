import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import {
  AUTOMATIC_MAILS,
  CLIENT_INVITATION,
  MAIL_PORTS,
  MailSettings,
  type AutomaticMail,
  type MailSave,
  type MailSaveResult,
  type MailStatus,
  type MailTestResult,
} from '@s360/contracts';
import {
  consoleMails,
  consoleSettings,
  passwordResets,
  tenants,
  userIdentities,
  users,
  type Db,
  type Tx,
} from '@s360/db';
import { and, desc, eq, lte, sql } from 'drizzle-orm';
import { accountMail, newToken } from '../accounts/links.js';
import { AlertSendError, liveTransport, type AlertTransport } from '../alerts/transport.js';
import { ENV, type Env } from '../config.js';
import { sealerFor, type Sealer } from '../crypto/sealer.js';
import { CONSOLE_DB } from '../db/db.module.js';
import { insideTransaction, on, record, type ConsoleContext } from './console.common.js';

const KEY = 'email';
const TEST_KEY = 'email_test';
const SEAL = `console-settings:${KEY}`;
const INVITATION_HOURS = 72;
/** Minutes until the next try. After the last one the mail has failed. */
const RETRY_MINUTES = [1, 5, 30, 120];
/** A mail that waited longer, say while the Console was off, would only puzzle the person. */
const MAX_WAIT_HOURS = 24;
const TICK_MS = 30_000;
const SEND_MS = 20_000;
type Link = { href: string; label: string };
type Stored = Omit<MailSettings, 'password'>;

/** In our own words: mail servers sometimes repeat what they were sent. */
function whatWentWrong(e: unknown): string {
  if (!(e instanceof AlertSendError)) return 'The mail could not be sent';
  // Without a code it is a refusal of ours, such as a server on a private address.
  if (!e.code) return e.message;
  if (e.code === 'EAUTH') return 'The mail server did not accept the user name or password';
  if (['ECONNECTION', 'ESOCKET', 'ETIMEDOUT', 'EDNS', 'ECONNREFUSED', 'ECONNRESET'].includes(e.code))
    return 'The mail server could not be reached with this port and security';
  if (e.code === 'ETLS') return 'The mail server offers no encrypted connection on this port';
  if (e.code === 'EENVELOPE') return 'The mail server refused the sender or the recipient';
  return 'The mail server did not accept the mail';
}

async function settingsOf(tx: Db | Tx) {
  const [row] = await tx.select().from(consoleSettings).where(eq(consoleSettings.key, KEY));
  const r = MailSettings.omit({ password: true }).safeParse(row?.value);
  return {
    saved: r.success ? (r.data as Stored) : null,
    version: row?.version ?? 0,
    sealed: row?.secretSealed ?? null,
  };
}
const isOn = (s: Stored | null, kind: AutomaticMail) =>
  AUTOMATIC_MAILS.find((m) => m.key === kind)!.fixed || (s?.automatic[kind] ?? false);

/** Why a mail of this kind would not go out now, or null. */
function held(s: Stored | null, kind: AutomaticMail): string | null {
  if (!s) return 'Mail is not set up';
  return isOn(s, kind) ? null : 'This mail is switched off';
}

/**
 * Writes down the one invitation of a new workspace, in the transaction that makes the workspace. It goes only when mail
 * is set up and the switch is on at that moment; otherwise it is kept as skipped and never sent later by itself.
 */
export async function queueInvitation(tx: Tx, w: { workspaceId: string; userId: string; to: string }) {
  const detail = held((await settingsOf(tx)).saved, CLIENT_INVITATION);
  const status = detail ? ('skipped' as const) : ('queued' as const);
  await tx.insert(consoleMails).values({
    kind: CLIENT_INVITATION,
    invitationFor: w.workspaceId,
    workspaceId: w.workspaceId,
    userId: w.userId,
    toAddress: w.to,
    status,
    detail,
  });
  return { status, detail };
}

/**
 * Mail of the platform itself, through the mail server in the Console's settings: invitations, password links and
 * tickets. Workspaces have mail servers of their own (AlertsService), which this never touches.
 */
@Injectable()
export class ConsoleMail implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('ConsoleMail');
  private readonly sealer: Sealer;
  readonly baseUrl: string;
  /** Tests swap it for one that records. */
  transport: AlertTransport = liveTransport;
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;

  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.sealer = sealerFor(env);
    this.baseUrl = env.WEB_ORIGIN.replace(/\/+$/, '');
  }
  onModuleInit() {
    if (!this.maybe || this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => this.wake(), TICK_MS);
    this.timer.unref();
  }
  async onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }

  // ───────────────────────────── settings ─────────────────────────────

  async status(): Promise<MailStatus> {
    const db = on(this.maybe);
    const { saved: s, version, sealed } = await settingsOf(db);
    const [test] = await db.select().from(consoleSettings).where(eq(consoleSettings.key, TEST_KEY));
    const recent = await db.select().from(consoleMails).orderBy(desc(consoleMails.createdAt)).limit(20);
    return {
      version: String(version),
      configured: s !== null,
      source: s ? 'saved' : 'none',
      locked: null,
      host: s?.host ?? null,
      port: s?.port ?? null,
      security: s?.security ?? null,
      username: s?.username ?? null,
      hasPassword: sealed !== null,
      fromName: s?.fromName ?? null,
      fromEmail: s?.fromEmail ?? null,
      replyTo: s?.replyTo ?? null,
      automatic: AUTOMATIC_MAILS.map((m) => ({ ...m, enabled: isOn(s, m.key) })),
      lastTest: (test?.value as { test: MailStatus['lastTest'] } | undefined)?.test ?? null,
      recent: recent.map((r) => ({
        at: r.updatedAt.toISOString(),
        label: AUTOMATIC_MAILS.find((m) => m.key === r.kind)?.label ?? r.kind,
        to: r.toAddress,
        status: r.status as MailStatus['recent'][number]['status'],
        detail: r.detail,
      })),
    };
  }

  async save(a: ConsoleContext, { baseVersion, settings }: MailSave): Promise<MailSaveResult> {
    const { password, ...next } = settings;
    const result = await on(this.maybe).transaction(async (tx): Promise<Omit<MailSaveResult, 'status'>> => {
      // The row may not exist yet, so a lock on it would not keep two people apart.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('console-mail', 0))`);
      const { saved: now, version, sealed } = await settingsOf(tx);
      if (String(version) !== baseVersion)
        return { outcome: 'conflict', message: 'Someone else has changed the mail settings. Look at them again.' };
      const fields: Record<string, string> = {};
      if (!(MAIL_PORTS as readonly number[]).includes(next.port)) fields.port = `Use ${MAIL_PORTS.join(', ')}`;
      const same =
        now !== null &&
        now.host === next.host &&
        now.port === next.port &&
        now.security === next.security &&
        now.username === next.username;
      // Otherwise someone could send the stored password to a server of their own.
      if (next.username && !password && !(same && sealed))
        fields.password = 'Enter the password for this server and account';
      if (Object.keys(fields).length) return { outcome: 'refused', message: 'Some entries do not fit', fields };
      const automatic = { ...now?.automatic };
      for (const m of AUTOMATIC_MAILS) {
        const wanted = next.automatic[m.key];
        if (wanted !== undefined && !m.fixed) automatic[m.key] = wanted;
      }
      const value = { ...next, automatic };
      const secretSealed = !next.username ? null : password ? this.sealer.seal(password, SEAL) : sealed;
      const set = { value, secretSealed, version: version + 1, updatedAt: new Date() };
      await tx
        .insert(consoleSettings)
        .values({ key: KEY, ...set })
        .onConflictDoUpdate({ target: consoleSettings.key, set });
      if (!same || password)
        await tx
          .update(consoleSettings)
          .set({ value: { test: null } })
          .where(eq(consoleSettings.key, TEST_KEY));
      await record(tx, a, {
        action: 'settings.changed',
        target: 'Mail server',
        before: now,
        after: { ...value, passwordChanged: !!password },
      });
      return { outcome: 'applied' };
    });
    return { ...result, status: await this.status() };
  }

  async test(a: ConsoleContext, to: string): Promise<MailTestResult> {
    const db = on(this.maybe);
    const { saved, version } = await settingsOf(db);
    if (!saved) return { ok: false, message: 'Save the mail server first', status: await this.status() };
    let ok = true;
    let message = `Accepted by ${saved.host}`;
    try {
      await this.send(to, 'Test mail', 'The mail server of Samp360 DIY works. This is the test you asked for.');
    } catch (e) {
      ok = false;
      message = whatWentWrong(e);
    }
    await db.transaction(async (tx) => {
      // Changed meanwhile: the result says nothing about the settings as they are now.
      if ((await settingsOf(tx)).version === version) {
        const set = { value: { test: { at: new Date().toISOString(), ok, message } }, updatedAt: new Date() };
        await tx
          .insert(consoleSettings)
          .values({ key: TEST_KEY, ...set })
          .onConflictDoUpdate({ target: consoleSettings.key, set });
      }
      await record(tx, a, { action: 'mail.tested', target: to, after: { ok, message } });
    });
    return { ok, message, status: await this.status() };
  }

  // ───────────────────────────── sending ─────────────────────────────

  private async send(to: string, subject: string, text: string, link?: Link) {
    const { saved: s, sealed } = await settingsOf(on(this.maybe));
    if (!s) throw new AlertSendError('Mail is not set up');
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new AlertSendError('timeout'), { code: 'ETIMEDOUT' })), SEND_MS);
    });
    try {
      await Promise.race([
        this.transport.email(
          {
            host: s.host,
            port: s.port,
            secure: s.security === 'tls',
            user: s.username,
            password: sealed && this.sealer.open(sealed, SEAL),
            from: `"${s.fromName}" <${s.fromEmail}>`,
            replyTo: s.replyTo,
            to: [to],
          },
          accountMail(this.baseUrl, subject, text, link),
        ),
        late,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Whether the platform can send one-time links. */
  async ready(): Promise<boolean> {
    return !held((await settingsOf(on(this.maybe))).saved, 'account.link');
  }

  /** A one-time link goes at once or not at all: the person who made it can hand it over. Says whether it went. */
  async sendLink(to: string, subject: string, text: string, link: Link): Promise<boolean> {
    const db = on(this.maybe);
    if (held((await settingsOf(db)).saved, 'account.link')) return false;
    if (insideTransaction()?.trial) return true;
    let detail: string | null = null;
    try {
      await this.send(to, subject, text, link);
    } catch (e) {
      detail = whatWentWrong(e);
    }
    const status = detail ? 'failed' : 'sent';
    await db.insert(consoleMails).values({ kind: 'account.link', toAddress: to, status, detail, attempts: 1 });
    return !detail;
  }

  /** A mail without secrets, to go out after the caller's transaction. */
  async queue(tx: Db | Tx, kind: AutomaticMail, m: { to: string; subject: string; body: string; path: string }) {
    if (!m.to || held((await settingsOf(tx)).saved, kind)) return;
    await tx.insert(consoleMails).values({ kind, toAddress: m.to, subject: m.subject, body: m.body, path: m.path });
  }

  /** Sends the invitation once more, when somebody asks for it. False while mail is not set up. */
  async inviteAgain(tx: Db | Tx, w: { workspaceId: string; userId: string; to: string }): Promise<boolean> {
    if (!(await settingsOf(tx)).saved) return false;
    await tx
      .insert(consoleMails)
      .values({ kind: CLIENT_INVITATION, workspaceId: w.workspaceId, userId: w.userId, toAddress: w.to });
    return true;
  }

  /** Sends what waits, now rather than at the next tick. Nobody waits for it. */
  wake = () => {
    const t = insideTransaction();
    // What waits is not there for anybody else before the commit.
    if (t) return void t.later.add(this.wake);
    if (this.running || !this.maybe) return;
    this.running = this.deliver()
      .catch((e: Error) => this.log.error(`mail: ${e.message}`))
      .finally(() => (this.running = null));
  };
  /** For tests: until everything due was tried. */
  async settled() {
    this.wake();
    while (this.running) await this.running;
  }

  private async deliver() {
    for (let n = 0; n < 50; n++) if (!(await this.deliverOne())) return;
  }

  /** The row stays locked while it is sent, so no second server sends it too. */
  private deliverOne(): Promise<boolean> {
    return on(this.maybe).transaction(async (tx) => {
      const [m] = await tx
        .select()
        .from(consoleMails)
        .where(and(eq(consoleMails.status, 'queued'), lte(consoleMails.nextAt, sql`now()`)))
        .orderBy(consoleMails.nextAt)
        .limit(1)
        .for('update', { skipLocked: true });
      if (!m) return false;
      const done = (set: Partial<typeof consoleMails.$inferInsert>) =>
        tx
          .update(consoleMails)
          .set({ attempts: m.attempts + 1, updatedAt: new Date(), ...set })
          .where(eq(consoleMails.id, m.id));
      if (Date.now() - m.createdAt.getTime() > MAX_WAIT_HOURS * 3_600_000) {
        await done({ status: 'failed', detail: 'It waited for more than a day' });
        return true;
      }
      try {
        // Inside, so that a link whose mail did not go is not kept.
        await tx.transaction(async (inner) => {
          if (m.kind === CLIENT_INVITATION) await this.sendInvitation(inner, m);
          else
            await this.send(m.toAddress, m.subject!, m.body!, {
              href: this.baseUrl + m.path!,
              label: 'Open Samp360 DIY',
            });
        });
        await done({ status: 'sent', detail: null });
      } catch (e) {
        if (!(e instanceof AlertSendError)) this.log.error(`mail: ${(e as Error).message}`);
        const wait = RETRY_MINUTES[m.attempts];
        await done(
          wait === undefined
            ? { status: 'failed', detail: whatWentWrong(e) }
            : { nextAt: new Date(Date.now() + wait * 60_000), detail: whatWentWrong(e) },
        );
      }
      return true;
    });
  }

  private async sendInvitation(tx: Tx, m: typeof consoleMails.$inferSelect) {
    const [w] = await tx
      .select({ slug: tenants.slug, name: tenants.name, userId: users.id, linked: userIdentities.id })
      .from(tenants)
      .innerJoin(users, and(eq(users.tenantId, tenants.id), eq(users.id, m.userId!)))
      .leftJoin(userIdentities, eq(userIdentities.userId, users.id))
      .where(eq(tenants.id, m.workspaceId!));
    if (!w) throw new AlertSendError('The account does not exist any more');
    // Registered with a Sampledge account: that opens the workspace, and there is no password to choose.
    if (w.linked)
      return this.send(
        m.toAddress,
        `Your workspace ${w.name} is ready`,
        `Welcome to Samp360 DIY. Your workspace ${w.name} is ready. Open it with the button below and your Sampledge account. ` +
          `The first time, you set up two-step sign-in. Later you can also start at ${this.baseUrl}/login.`,
        { href: `${this.baseUrl}/api/v1/auth/oidc/start`, label: 'Open Samp360 DIY' },
      );
    const { token, hash } = newToken(m.workspaceId!);
    await tx.insert(passwordResets).values({
      tenantId: m.workspaceId!,
      userId: w.userId,
      tokenHash: hash,
      expiresAt: new Date(Date.now() + INVITATION_HOURS * 3_600_000),
    });
    await this.send(
      m.toAddress,
      `Your workspace ${w.name} is ready`,
      `Welcome to Samp360 DIY. Your workspace ${w.name} is ready. Choose your password with the button below; it works once, for ${INVITATION_HOURS} hours. ` +
        `After that, sign in at ${this.baseUrl}/login with this e-mail address and your password, and set up two-step sign-in.`,
      { href: `${this.baseUrl}/reset#${token}`, label: 'Choose your password' },
    );
  }
}
