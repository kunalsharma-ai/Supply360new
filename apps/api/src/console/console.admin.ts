import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_CONSOLE_SETTINGS,
  ENQUIRY_NAMES,
  type ConsoleAdmin,
  type ConsoleAdminCreate,
  type ConsoleAdminUpdate,
  type ConsoleEnquiry,
  type ConsoleMe,
  type ConsoleOverview,
  type ConsoleRole,
  type ConsoleSettings,
  type ConsoleSettingsKey,
  type OneTimeLink,
} from '@s360/contracts';
import { consoleAdmins, consoleSessions, consoleSettings, plans, siteEnquiries, type Db, type Tx } from '@s360/db';
import { and, asc, count, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { problem } from '../common/problem.js';
import { CONSOLE_DB } from '../db/db.module.js';
import { inDays, isTaken, newSecret, on, readSetting, record, today, type ConsoleContext } from './console.common.js';
import { ConsoleMail } from './console.mail.js';
import { ConsolePrices } from './console.prices.js';
import { ConsoleTickets } from './console.tickets.js';
import { ConsoleWorkspaces } from './console.workspaces.js';

const INVITE_HOURS = 72;

/** Console admins, settings, enquiries of the website and the first page. */
@Injectable()
export class ConsoleAdminService {
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    private readonly mail: ConsoleMail,
    private readonly workspaces: ConsoleWorkspaces,
    private readonly tickets: ConsoleTickets,
    private readonly prices: ConsolePrices,
  ) {}
  private get db() {
    return on(this.maybe);
  }

  async me(a: ConsoleContext): Promise<ConsoleMe> {
    const { on: subscriptions } = await readSetting(this.db, 'subscriptions');
    return { id: a.id, email: a.email, name: a.name, role: a.role, permissions: a.permissions, subscriptions };
  }

  // ───────────────────────────── admins ─────────────────────────────

  async admins(): Promise<ConsoleAdmin[]> {
    const rows = await this.db.select().from(consoleAdmins).orderBy(asc(consoleAdmins.createdAt));
    return rows.map((a) => ({
      id: a.id,
      email: a.email,
      name: a.name,
      role: a.role as ConsoleRole,
      status: a.status as ConsoleAdmin['status'],
      mfaEnabled: a.mfaEnabled,
      ready: a.passwordHash !== null,
      lastSignInAt: a.lastSignInAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
    }));
  }

  private async deliver(email: string, link: Omit<OneTimeLink, 'mailed'>, subject: string): Promise<OneTimeLink> {
    const mailed = await this.mail.sendLink(
      email,
      subject,
      `Choose your password for the Samp360 DIY Console with the button below. It works once, for ${INVITE_HOURS} hours. Then sign in with this e-mail address and set up two-step sign-in.`,
      { href: link.url, label: 'Choose your password' },
    );
    return { ...link, mailed };
  }
  private newLink() {
    const { token, hash } = newSecret();
    const linkExpiresAt = new Date(Date.now() + INVITE_HOURS * 3_600_000);
    return {
      columns: { linkHash: hash, linkExpiresAt },
      link: { url: `${this.mail.baseUrl}/console/set-password#${token}`, expiresAt: linkExpiresAt.toISOString() },
    };
  }

  async invite(a: ConsoleContext, b: ConsoleAdminCreate) {
    const { adminDomains } = await readSetting(this.db, 'security');
    if (adminDomains.length && !adminDomains.includes(b.email.split('@')[1]!))
      throw problem.badRequest('domain_not_allowed', `Console admins need an address at ${adminDomains.join(' or ')}`);
    const { columns, link } = this.newLink();
    const id = await this.db
      .transaction(async (tx) => {
        const [x] = await tx
          .insert(consoleAdmins)
          .values({ ...b, ...columns })
          .returning({ id: consoleAdmins.id });
        await record(tx, a, { action: 'admin.invited', target: b.email, after: { role: b.role } });
        return x!.id;
      })
      .catch((e: unknown) => {
        if (isTaken(e)) throw problem.conflict('email_taken', 'This address already has a Console account');
        throw e;
      });
    return { id, link: await this.deliver(b.email, link, 'Your Console account') };
  }

  private async other(tx: Tx, a: ConsoleContext, id: string) {
    if (a.id === id) throw problem.forbidden('self_change', 'Ask another primary admin to change your own account');
    const [x] = await tx.select().from(consoleAdmins).where(eq(consoleAdmins.id, id)).for('update');
    if (!x) throw problem.notFound('Admin not found');
    return x;
  }
  /** From the Master Console anybody can be changed, so the rule about one's own account is not enough. */
  private async keepsAnOwner(tx: Tx, id: string) {
    const owners = await tx
      .select({ id: consoleAdmins.id })
      .from(consoleAdmins)
      .where(and(eq(consoleAdmins.role, 'owner'), eq(consoleAdmins.status, 'active')))
      .orderBy(asc(consoleAdmins.id))
      .for('update');
    if (owners.length === 1 && owners[0]!.id === id)
      throw problem.conflict('last_owner', 'This is the only active primary admin. Make someone else one first.');
  }
  private endSessions = (tx: Tx, id: string) =>
    tx
      .update(consoleSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(consoleSessions.adminId, id), isNull(consoleSessions.revokedAt)));

  update(a: ConsoleContext, id: string, b: ConsoleAdminUpdate) {
    return this.db.transaction(async (tx) => {
      const x = await this.other(tx, a, id);
      const before = { role: x.role, status: x.status };
      const after = { role: b.role ?? x.role, status: b.status ?? x.status };
      if (before.role === after.role && before.status === after.status) return;
      if (after.role !== 'owner' || after.status !== 'active') await this.keepsAnOwner(tx, id);
      await tx
        .update(consoleAdmins)
        .set({ ...after, ...(after.status === 'disabled' ? { linkHash: null, linkExpiresAt: null } : {}) })
        .where(eq(consoleAdmins.id, id));
      if (after.status === 'disabled') await this.endSessions(tx, id);
      await record(tx, a, { action: 'admin.changed', target: x.email, before, after });
    });
  }

  /** A new password, and with `resetCode` a new authenticator, for someone who lost the phone. */
  async link(a: ConsoleContext, id: string, resetCode: boolean) {
    const { columns, link } = this.newLink();
    const email = await this.db.transaction(async (tx) => {
      const x = await this.other(tx, a, id);
      if (x.status !== 'active') throw problem.badRequest('admin_disabled', 'Enable the account first');
      await tx
        .update(consoleAdmins)
        .set({ ...columns, ...(resetCode ? { mfaEnabled: false, totpSecret: null, totpLastStep: null } : {}) })
        .where(eq(consoleAdmins.id, id));
      if (resetCode) await this.endSessions(tx, id);
      await record(tx, a, { action: 'admin.password_link_created', target: x.email, after: { resetCode } });
      return x.email;
    });
    return this.deliver(email, link, 'A new password for the Console');
  }

  // ───────────────────────────── settings ─────────────────────────────

  async settings(): Promise<ConsoleSettings> {
    const keys = Object.keys(DEFAULT_CONSOLE_SETTINGS) as ConsoleSettingsKey[];
    const values: [string, unknown][] = [];
    for (const k of keys) values.push([k, await readSetting(this.db, k)]);
    return Object.fromEntries(values) as ConsoleSettings;
  }
  saveSettings<K extends ConsoleSettingsKey>(a: ConsoleContext, key: K, value: ConsoleSettings[K]) {
    return this.db.transaction(async (tx) => {
      const before = await readSetting(tx, key);
      if ('defaultPlanId' in value && value.defaultPlanId) {
        const [p] = await tx.select({ s: plans.status }).from(plans).where(eq(plans.id, value.defaultPlanId));
        if (p?.s !== 'active') throw problem.badRequest('plan_unknown', 'Choose a plan that is in use');
      }
      await tx
        .insert(consoleSettings)
        .values({ key, value })
        .onConflictDoUpdate({
          target: consoleSettings.key,
          set: { value, version: sql`${consoleSettings.version} + 1`, updatedAt: new Date() },
        });
      await record(tx, a, { action: 'settings.changed', target: key, before, after: value });
      return value;
    });
  }

  // ───────────────────────────── enquiries of the website ─────────────────────────────

  async enquiries(q: { q?: string; id?: string; limit: number; offset: number }) {
    const text = q.q && `%${q.q.replace(/[\\%_]/g, '\\$&')}%`;
    const e = siteEnquiries;
    const where = and(
      q.id ? eq(e.id, q.id) : undefined,
      text ? or(ilike(e.name, text), ilike(e.email, text), ilike(e.company, text), ilike(e.message, text)) : undefined,
    );
    const [n] = await this.db.select({ n: count() }).from(e).where(where);
    const rows = await this.db
      .select()
      .from(e)
      .where(where)
      .orderBy(desc(e.createdAt), desc(e.id))
      .limit(q.limit)
      .offset(q.offset);
    const items: ConsoleEnquiry[] = rows.map(({ tenantId: _, createdAt, ...r }) => ({
      ...r,
      topic: ENQUIRY_NAMES[r.topic as keyof typeof ENQUIRY_NAMES] ?? r.topic,
      status: r.status as ConsoleEnquiry['status'],
      createdAt: createdAt.toISOString(),
    }));
    return { items, total: n!.n };
  }
  setEnquiry(a: ConsoleContext, id: string, status: 'new' | 'answered') {
    return this.db.transaction(async (tx) => {
      const [r] = await tx
        .update(siteEnquiries)
        .set({ status })
        .where(eq(siteEnquiries.id, id))
        .returning({ email: siteEnquiries.email });
      if (!r) throw problem.notFound('Enquiry not found');
      await record(tx, a, { action: 'enquiry.changed', target: r.email, after: { status } });
    });
  }

  async newEnquiries() {
    const [n] = await this.db
      .select({ enquiriesNew: count() })
      .from(siteEnquiries)
      .where(eq(siteEnquiries.status, 'new'));
    return n!;
  }

  // ───────────────────────────── the first page ─────────────────────────────

  async overview(): Promise<ConsoleOverview> {
    const [list, tickets, { enquiriesNew }, { on: subscribed, endingSoonDays }, prices] = await Promise.all([
      this.workspaces.list(),
      this.tickets.counts(),
      this.newEnquiries(),
      readSetting(this.db, 'subscriptions'),
      this.prices.counts(),
    ]);
    const from = today();
    const until = inDays(endingSoonDays);
    const running = list.filter((w) => w.subscription === 'trial' || w.subscription === 'active');
    const ending = running.filter((w) => w.runsOutOn && w.runsOutOn <= until);
    const expired = list.filter((w) => w.subscription === 'expired' && w.status === 'active');
    const full = list.filter((w) => w.userLimit !== null && w.activeUsers >= w.userLimit);
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - 11 + i);
      return d.toISOString().slice(0, 7);
    });
    const say = (n: number, one: string, many: string, href: string) =>
      n ? [{ text: `${n} ${n === 1 ? one : many}`, href }] : [];
    return {
      workspaces: {
        total: list.length,
        active: list.filter((w) => w.status === 'active').length,
        suspended: list.filter((w) => w.status === 'suspended').length,
        trial: list.filter((w) => w.subscription === 'trial').length,
        endingSoon: ending.length,
        expired: list.filter((w) => w.subscription === 'expired').length,
      },
      users: list.reduce((n, w) => n + w.activeUsers, 0),
      tickets: { open: tickets.open, resolved: tickets.resolved },
      enquiriesNew,
      prices,
      subscriptions: subscribed,
      newWorkspaces: months.map((month) => ({ month, n: list.filter((w) => w.createdAt.startsWith(month)).length })),
      attention: [
        ...say(prices.asked, 'project waits for a price', 'projects wait for a price', '/console/prices'),
        ...say(
          prices.confirmed,
          'confirmed project to launch',
          'confirmed projects to launch',
          '/console/prices?show=confirmed',
        ),
        ...say(tickets.fresh, 'ticket waits for the team', 'tickets wait for the team', '/console/tickets'),
        ...say(enquiriesNew, 'new enquiry from the website', 'new enquiries from the website', '/console/enquiries'),
        ...say(
          expired.length,
          'subscription has run out and the workspace still works',
          'subscriptions have run out and the workspaces still work',
          '/console/workspaces?show=expired',
        ),
        ...say(
          ending.length,
          `subscription ends within ${endingSoonDays} days`,
          `subscriptions end within ${endingSoonDays} days`,
          '/console/workspaces?show=ending',
        ),
        ...say(full.length, 'workspace is full', 'workspaces are full', '/console/workspaces?show=full'),
      ],
    };
  }
}
