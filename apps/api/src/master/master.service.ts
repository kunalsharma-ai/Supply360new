import { Inject, Injectable } from '@nestjs/common';
import {
  CONSOLE_ROLES,
  EMPTY_SUBSCRIPTION,
  FEATURES,
  PRICE_STATE_LABELS,
  SUBSCRIPTION_LABELS,
  TICKET_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
  type ConsoleAdmin,
  type ConsoleAuditEvent,
  type ConsoleEnquiry,
  type ConsolePriceRequest,
  type ConsoleSettings,
  type ConsoleSettingsKey,
  type ConsoleTicket,
  type ConsoleUser,
  type Plan,
  type SubscriptionInput,
  type TrialStart,
  type TrialStartResult,
  type WorkspaceSummary,
} from '@s360/contracts';
import { masterCommands, type Db } from '@s360/db';
import { eq, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { problem, ProblemException } from '../common/problem.js';
import { ConsoleAdminService } from '../console/console.admin.js';
import { inDays, inOneTransaction, on, readSetting, today, type ConsoleContext } from '../console/console.common.js';
import { ConsoleMail } from '../console/console.mail.js';
import { ConsolePrices } from '../console/console.prices.js';
import { ConsoleTrial } from '../console/console.trial.js';
import { ConsoleTickets } from '../console/console.tickets.js';
import { ConsoleWorkspaces } from '../console/console.workspaces.js';
import { CONSOLE_DB } from '../db/db.module.js';
import { COMMANDS, type Command, type Done } from './commands.js';
import { LISTS, type Change, type CommandRequest, type CommandResult, type ListKey } from './manifest.js';

type Field = string | number | boolean | null | undefined;
type Query = { q?: string; after?: string; parent?: string; limit: number };
const words = (s: string) => {
  const t = s.replace(/[_.]/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const featureNames = (keys: readonly string[]) => keys.map((k) => FEATURES.find((f) => f.key === k)?.name ?? k);
/**
 * The version changes whenever a field shown here changes. A field that is no column of the list fills in a form; the ones
 * ending in Id, Key or Keys stand for what a column says in words.
 */
function row(id: string, label: string, input: Record<string, Field>, commands?: string[]) {
  const fields = Object.fromEntries(
    Object.entries(input).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 4000) : (v ?? null)]),
  );
  const version = createHash('sha256').update(JSON.stringify(fields)).digest('base64url').slice(0, 22);
  return { id, version, label: label.slice(0, 300), fields, ...(commands ? { commands } : {}) };
}
type Row = ReturnType<typeof row>;
type Page = { items: Row[]; next: string | null; total?: number };
type Client = { id: string; name: string };
type Kind = 'text' | 'number' | 'date' | 'status' | 'boolean';
type Section =
  | { kind: 'facts'; title: string; facts: { label: string; value: string | number | boolean | null; kind: Kind }[] }
  | {
      kind: 'table';
      title: string;
      columns: { key: string; label: string; kind: Kind }[];
      rows: Record<string, string | boolean | null>[];
    }
  | { kind: 'messages'; title: string; messages: { who: string; at: string; text: string; note?: string }[] };

const workspaceRow = ({ s, ...w }: WorkspaceSummary & { s: SubscriptionInput }, subscribed: boolean) =>
  row(
    w.id,
    w.name,
    {
      name: w.name,
      slug: w.slug,
      status: words(w.status),
      plan: w.planName,
      subscription: SUBSCRIPTION_LABELS[w.subscription],
      runsOutOn: w.runsOutOn,
      users: w.activeUsers,
      userLimit: w.userLimit,
      lastSignInAt: w.lastSignInAt,
      createdAt: w.createdAt,
      planId: s.planId,
      startsOn: s.startsOn,
      trialEndsOn: s.trialEndsOn,
      endsOn: s.endsOn,
      cancelled: s.cancelled,
      ownLimit: s.userLimit,
      featuresOn: s.featuresOn.join(','),
      featuresOff: s.featuresOff.join(','),
      note: s.note,
    },
    [
      ...(subscribed ? ['organisation.subscription'] : []),
      'organisation.rename',
      ...(w.status === 'active'
        ? [...(w.lastSignInAt ? [] : ['organisation.invite']), 'organisation.suspend']
        : ['organisation.reinstate']),
    ],
  );
const userRow = (u: ConsoleUser) =>
  row(
    u.id,
    u.name,
    {
      name: u.name,
      email: u.email,
      workspace: u.workspace,
      roles: u.roles.map(words).join(', '),
      status: words(u.status),
      twoStep: u.mfaEnabled,
      lastSignInAt: u.lastSignInAt,
      createdAt: u.createdAt,
    },
    u.status === 'active' ? ['user.password-link', 'user.disable'] : ['user.enable'],
  );
const adminRow = (a: ConsoleAdmin) =>
  row(
    a.id,
    a.name,
    {
      name: a.name,
      email: a.email,
      role: CONSOLE_ROLES[a.role].name,
      status: a.status === 'active' && !a.ready ? 'Invited' : words(a.status),
      twoStep: a.mfaEnabled,
      lastSignInAt: a.lastSignInAt,
      roleKey: a.role,
    },
    ['admin.role', ...(a.status === 'active' ? ['admin.password-link', 'admin.disable'] : ['admin.enable'])],
  );
const planRow = (p: Plan) =>
  row(
    p.id,
    p.name,
    {
      name: p.name,
      description: p.description,
      status: words(p.status),
      currency: p.currency,
      monthly: p.monthlyPrice,
      yearly: p.yearlyPrice,
      userLimit: p.userLimit,
      trialDays: p.trialDays,
      features: featureNames(p.features).join(', '),
      workspaces: p.workspaces,
      featureKeys: p.features.join(','),
      public: p.public,
      priceText: p.priceText,
      points: p.points.join('\n'),
      highlighted: p.highlighted,
    },
    ['plan.update', p.status === 'active' ? 'plan.archive' : 'plan.reopen'],
  );
const featureRow = (f: Awaited<ReturnType<ConsoleWorkspaces['features']>>[number]) =>
  row(
    f.key,
    f.name,
    {
      name: f.name,
      about: f.about,
      status: f.on ? 'On' : 'Off',
      plans: f.plans.join(', '),
      workspaces: f.workspaces,
    },
    [f.on ? 'feature.off' : 'feature.on'],
  );
const ticketRow = (t: ConsoleTicket) =>
  row(t.id, `#${t.number} ${t.subject}`, {
    number: t.number,
    subject: t.subject,
    workspace: t.workspace,
    askedBy: t.askedBy,
    category: TICKET_CATEGORY_LABELS[t.category],
    priority: words(t.priority),
    status: TICKET_STATUS_LABELS[t.status],
    assignee: t.assignee,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    statusKey: t.status,
    priorityKey: t.priority,
    assigneeId: t.assignedTo,
  });
const priceRow = (r: ConsolePriceRequest) =>
  row(
    r.id,
    `#${r.number} ${r.title}`,
    {
      number: r.number,
      title: r.title,
      workspace: r.workspace,
      askedBy: r.askedBy,
      status: PRICE_STATE_LABELS[r.status],
      price: r.price,
      currency: r.currency,
      validUntil: r.validUntil,
      neededBy: r.neededBy,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      teamNote: r.teamNote,
    },
    [
      ...(['asked', 'priced', 'declined'].includes(r.status) ? ['price.answer'] : []),
      ...(['asked', 'priced'].includes(r.status) ? ['price.refuse'] : []),
      ...(r.status === 'confirmed' ? ['price.launched'] : []),
    ],
  );
const enquiryRow = (e: ConsoleEnquiry) =>
  row(
    e.id,
    e.company ? `${e.name}, ${e.company}` : e.name,
    {
      name: e.name,
      company: e.company,
      email: e.email,
      topic: e.topic,
      status: words(e.status),
      createdAt: e.createdAt,
    },
    [e.status === 'new' ? 'enquiry.answered' : 'enquiry.new'],
  );
const auditRow = (e: ConsoleAuditEvent) =>
  row(e.id, words(e.action), {
    at: e.at,
    who: e.actor,
    what: words(e.action),
    target: e.target,
    workspace: e.workspace,
    reason: e.reason,
  });
const SETTINGS: Record<ConsoleSettingsKey, string> = {
  accounts: 'Registration',
  subscriptions: 'Subscriptions',
  support: 'Support',
  security: 'Sign-in and security',
};
function settingsRows(s: ConsoleSettings, plans: Plan[]) {
  const defaultPlan = plans.find((p) => p.id === s.subscriptions.defaultPlanId)?.name ?? null;
  const make = (key: ConsoleSettingsKey, summary: string, fields: Record<string, Field>) =>
    row(key, SETTINGS[key], { name: SETTINGS[key], summary, ...fields }, [`settings.${key}`]);
  const { adminDomains, ...security } = s.security;
  return [
    make(
      'subscriptions',
      s.subscriptions.on
        ? `On. Plan for a new workspace: ${defaultPlan ?? 'none'}. Ending soon: ${s.subscriptions.endingSoonDays} days before.`
        : 'Off: Samp360 DIY is free for everybody.',
      { ...s.subscriptions, defaultPlan },
    ),
    make(
      'accounts',
      s.accounts.registerUrl ? `People register at ${s.accounts.registerUrl}` : 'No link on the sign-in page',
      s.accounts,
    ),
    make(
      'support',
      `Tickets ${s.support.ticketsOpen ? 'open' : 'closed'}. ${[s.support.email, s.support.hours].filter(Boolean).join(', ')}`.trim(),
      s.support,
    ),
    make(
      'security',
      `A sign-in lasts ${security.sessionHours} hours. Locked for ${security.lockMinutes} minutes after ${security.lockAfter} wrong passwords.`,
      { ...security, adminDomains: adminDomains.join(',') },
    ),
  ];
}

/** Said by other fields already, or no news. */
const SILENT = /(Id|Keys?)$|^(updatedAt|summary)$/;
const LABELS: Record<string, string> = { defaultPlan: 'Plan chosen beforehand for a new workspace' };
function differences(list: ListKey, before: Row, after: Row): Change[] {
  const fields = COMMANDS.filter((c) => c.target === list).flatMap((c) => c.fields);
  const columns = LISTS.find((l) => l.resource === list)!.columns;
  return Object.keys(after.fields)
    .filter((k) => !SILENT.test(k) && before.fields[k] !== after.fields[k])
    .map((k) => {
      const f = fields.find((x) => x.from === k);
      const say = (v: string | number | boolean | null) =>
        f?.kind === 'multiselect'
          ? featureNames(
              String(v ?? '')
                .split(',')
                .filter(Boolean),
            ).join(', ') || null
          : v;
      return {
        field: k,
        label: columns.find((c) => c.key === k)?.label ?? LABELS[k] ?? f?.label ?? words(k),
        from: say(before.fields[k] ?? null),
        to: say(after.fields[k] ?? null),
      };
    });
}
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const plain = (v: unknown) => (v === null || v === undefined ? null : typeof v === 'string' ? v : JSON.stringify(v));

/** Answers for the Master Samp Console, from the services behind the Console's own screens, so both show the same. */
@Injectable()
export class MasterService {
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    private readonly work: ConsoleWorkspaces,
    private readonly tickets: ConsoleTickets,
    private readonly admin: ConsoleAdminService,
    private readonly mail: ConsoleMail,
    private readonly trial: ConsoleTrial,
    private readonly prices: ConsolePrices,
  ) {}
  private get db() {
    return on(this.maybe);
  }

  async subscribed() {
    return (await readSetting(this.db, 'subscriptions')).on;
  }

  async health() {
    const ok = await this.db.execute(sql`select 1`).then(
      () => true,
      () => false,
    );
    const mail = ok ? await this.mail.status() : null;
    const checks = [
      { name: 'Database', ok },
      ...(mail?.lastTest ? [{ name: 'Mail server', ok: mail.lastTest.ok, detail: mail.lastTest.message }] : []),
    ];
    return { status: !ok ? 'down' : checks.every((c) => c.ok) ? 'ok' : 'degraded', checks };
  }

  /** Samp360 DIY has no approval of new clients and no list of registrations, so those counts are left out. */
  async stats() {
    const [list, t, { enquiriesNew }, { on: subscribed, endingSoonDays }] = await Promise.all([
      this.work.list(),
      this.tickets.counts(),
      this.admin.newEnquiries(),
      readSetting(this.db, 'subscriptions'),
    ]);
    const [from, until] = [today(), inDays(endingSoonDays)];
    const n = (f: (w: WorkspaceSummary) => unknown) => list.filter(f).length;
    return {
      clientsTotal: list.length,
      clientsActive: n((w) => w.status === 'active'),
      clientsSuspended: n((w) => w.status === 'suspended'),
      ...(subscribed
        ? {
            clientsTrial: n((w) => w.subscription === 'trial'),
            subscriptionsActive: n((w) => w.subscription === 'active'),
            subscriptionsExpiringSoon: n(
              (w) =>
                (w.subscription === 'trial' || w.subscription === 'active') &&
                w.runsOutOn &&
                w.runsOutOn >= from &&
                w.runsOutOn <= until,
            ),
            subscriptionsExpired: n((w) => w.subscription === 'expired'),
          }
        : {}),
      usersTotal: list.reduce((sum, w) => sum + w.activeUsers, 0),
      ticketsOpen: t.open,
      ticketsResolved: t.resolved,
      enquiriesNew,
    };
  }

  // ───────────────────────────── lists ─────────────────────────────

  private offset(q: Query) {
    if (q.after && !/^\d{1,7}$/.test(q.after)) throw problem.badRequest('bad_page', 'Unknown page');
    return Number(q.after ?? 0);
  }
  private page(items: Row[], q: Query, total: number): Page {
    const end = this.offset(q) + q.limit;
    return { items, next: end < total ? String(end) : null, total };
  }
  /** For lists the Console loads whole: search and paging happen here. */
  private whole(rows: Row[], q: Query): Page {
    const needle = q.q?.toLowerCase();
    const found = needle
      ? rows.filter((r) =>
          Object.values(r.fields).some((v) =>
            String(v ?? '')
              .toLowerCase()
              .includes(needle),
          ),
        )
      : rows;
    const from = this.offset(q);
    return this.page(found.slice(from, from + q.limit), q, found.length);
  }

  private async workspaces(only?: string) {
    const [list, subs] = [await this.work.list(only), await this.work.subscriptions(only)];
    const subscribed = await this.subscribed();
    return list.map((w) => workspaceRow({ ...w, s: subs.get(w.id) ?? EMPTY_SUBSCRIPTION }, subscribed));
  }

  async list(resource: ListKey, q: Query): Promise<Page> {
    const byCursor = resource === 'audit' || resource === 'workspace-history';
    const part = { q: q.q, workspaceId: q.parent, limit: q.limit, offset: byCursor ? 0 : this.offset(q) };
    switch (resource) {
      case 'organisations':
        return this.whole(await this.workspaces(), q);
      case 'users':
      case 'workspace-people': {
        const r = await this.work.people(part);
        return this.page(r.items.map(userRow), q, r.total);
      }
      case 'admins':
        return this.whole((await this.admin.admins()).map(adminRow), q);
      case 'plans':
        return this.whole((await this.work.plans()).map(planRow), q);
      case 'features':
        return this.whole((await this.work.features()).map(featureRow), q);
      case 'tickets':
      case 'workspace-tickets': {
        const r = await this.tickets.list(part);
        return this.page(r.items.map(ticketRow), q, r.total);
      }
      case 'prices': {
        const r = await this.prices.list(part);
        return this.page(r.items.map(priceRow), q, r.total);
      }
      case 'enquiries': {
        const r = await this.admin.enquiries(part);
        return this.page(r.items.map(enquiryRow), q, r.total);
      }
      case 'settings':
        return this.whole(settingsRows(await this.admin.settings(), await this.work.plans()), q);
      case 'audit':
      case 'workspace-history': {
        const r = await this.work.auditLog({ q: q.q, workspaceId: q.parent, cursor: q.after, limit: q.limit });
        return { items: r.items.map(auditRow), next: r.next };
      }
    }
  }

  /** One record, and the client it belongs to. */
  private async record(list: ListKey, id: string): Promise<{ row: Row; client: Client | null } | null> {
    const of = (r: Row | undefined, client: Client | null = null) => (r ? { row: r, client } : null);
    const one = { id, limit: 1, offset: 0 };
    if (list === 'features') return of((await this.work.features()).map(featureRow).find((r) => r.id === id));
    if (list === 'settings')
      return of(settingsRows(await this.admin.settings(), await this.work.plans()).find((r) => r.id === id));
    if (!UUID.test(id)) return null;
    switch (list) {
      case 'organisations': {
        const [w] = await this.workspaces(id);
        return of(w, w && { id, name: w.label });
      }
      case 'users': {
        const [u] = (await this.work.people(one)).items;
        return u ? of(userRow(u), { id: u.workspaceId, name: u.workspace }) : null;
      }
      case 'tickets': {
        const [t] = (await this.tickets.list(one)).items;
        return t ? of(ticketRow(t), { id: t.workspaceId, name: t.workspace }) : null;
      }
      case 'prices': {
        const [r] = (await this.prices.list(one)).items;
        return r ? of(priceRow(r), { id: r.workspaceId, name: r.workspace }) : null;
      }
      case 'enquiries':
        return of((await this.admin.enquiries(one)).items.map(enquiryRow)[0]);
      case 'plans':
        return of((await this.work.plans()).map(planRow).find((r) => r.id === id));
      case 'admins':
        return of((await this.admin.admins()).map(adminRow).find((r) => r.id === id));
      default:
        return null;
    }
  }

  /** What stands on a record's own page, beyond its row. */
  async details(list: ListKey, id: string): Promise<{ row: Row; sections: Section[] }> {
    if (!UUID.test(id)) throw problem.notFound();
    if (list === 'audit') {
      const [e] = (await this.work.auditLog({ id, limit: 1 })).items;
      if (!e) throw problem.notFound();
      const [b, a] = [e.before, e.after].map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}));
      const rows = [...new Set([...Object.keys(b!), ...Object.keys(a!)])].map((k) => ({
        what: words(k),
        before: plain(b![k])?.slice(0, 4000) ?? null,
        after: plain(a![k])?.slice(0, 4000) ?? null,
      }));
      const columns = [
        { key: 'what', label: 'What', kind: 'text' as const },
        { key: 'before', label: 'Before', kind: 'text' as const },
        { key: 'after', label: 'After', kind: 'text' as const },
      ];
      return { row: auditRow(e), sections: rows.length ? [{ kind: 'table', title: 'Change', columns, rows }] : [] };
    }
    const found = await this.record(list, id);
    if (!found) throw problem.notFound();
    const { row: r } = found;
    if (list === 'tickets') {
      const messages = (await this.tickets.detail(id)).messages.slice(-300).map((m) => ({
        who: m.fromTeam ? `${m.author} (team)` : m.author,
        at: m.at,
        text: m.body,
        ...(m.internal ? { note: 'Note, only for the team' } : {}),
      }));
      return { row: r, sections: [{ kind: 'messages', title: 'Conversation', messages }] };
    }
    if (list === 'enquiries') {
      const [e] = (await this.admin.enquiries({ id, limit: 1, offset: 0 })).items;
      const messages = [{ who: e!.name, at: e!.createdAt, text: e!.message }];
      return { row: r, sections: [{ kind: 'messages', title: 'Message', messages }] };
    }
    const fact = (label: string, value: string | number | boolean | null, kind: Kind = 'text') => ({
      label,
      value,
      kind,
    });
    if (list === 'prices') {
      const p = (await this.prices.list({ id, limit: 1, offset: 0 })).items[0]!;
      const messages = [
        { who: p.askedBy, at: p.createdAt, text: p.details },
        ...(p.teamNote ? [{ who: 'Samp360 DIY team', at: p.pricedAt ?? p.updatedAt, text: p.teamNote }] : []),
        ...(p.clientNote
          ? [{ who: p.decidedBy ?? p.askedBy, at: p.decidedAt ?? p.updatedAt, text: p.clientNote }]
          : []),
      ];
      return {
        row: r,
        sections: [
          {
            kind: 'facts',
            title: 'Project',
            facts: [
              fact('Countries', p.countries.join(', ')),
              fact('Completes', p.completes, 'number'),
              fact('Minutes to answer', p.minutes, 'number'),
              fact('E-mail', p.email),
              fact('Decided by', p.decidedBy),
              fact('Decided', p.decidedAt, 'date'),
            ],
          },
          { kind: 'messages', title: 'Messages', messages },
        ],
      };
    }
    const w = await this.work.detail(id, false, false);
    const subscribed = await this.subscribed();
    const plan: Section[] = subscribed
      ? [
          {
            kind: 'facts',
            title: 'Subscription',
            facts: [
              fact('Plan', w.planName ?? 'No plan: everything is on, without a limit'),
              fact('Starts', w.settings.startsOn, 'date'),
              fact('Trial ends', w.settings.trialEndsOn, 'date'),
              fact('Ends', w.settings.endsOn, 'date'),
              fact('Cancelled', w.settings.cancelled, 'boolean'),
              fact('Own limit of active people', w.settings.userLimit, 'number'),
              fact('Note', w.settings.note || null),
            ],
          },
        ]
      : [];
    return {
      row: r,
      sections: [
        ...plan,
        {
          kind: 'table',
          title: 'Features',
          columns: [
            { key: 'name', label: 'Feature', kind: 'text' },
            { key: 'on', label: 'Can use it', kind: 'boolean' },
            ...(subscribed ? [{ key: 'own', label: 'Set for this workspace', kind: 'text' as const }] : []),
          ],
          rows: FEATURES.map((f) => ({
            name: f.name,
            on: !w.featuresOff.includes(f.key),
            own: !subscribed
              ? null
              : w.settings.featuresOn.includes(f.key)
                ? 'Extra'
                : w.settings.featuresOff.includes(f.key)
                  ? 'Taken away'
                  : null,
          })),
        },
      ],
    };
  }

  // ───────────────────────────── commands ─────────────────────────────

  /**
   * The preview runs the change itself and undoes it, so the Console's own rules answer. A change is saved together with
   * its answer under the command's id, so that asking again changes nothing.
   */
  async command(a: ConsoleContext, c: CommandRequest): Promise<CommandResult> {
    const base: CommandResult = {
      outcome: c.mode === 'preview' ? 'preview' : 'applied',
      changes: [],
      warnings: [],
      version: null,
      client: null,
      targetLabel: null,
    };
    const def = COMMANDS.find((x) => x.type === c.type)!;
    const unknown = Object.keys(c.params).find((k) => !def.fields.some((f) => f.key === k));
    if (unknown) return { ...base, outcome: 'refused', message: `"${unknown}" is not part of this change` };
    const about = { ...base };
    try {
      return await this.once(c, () => this.carryOut(a, c, def, about));
    } catch (e) {
      if (!(e instanceof ProblemException) || e.getStatus() >= 500) throw e;
      const outcome = e.code === 'changed_meanwhile' ? 'conflict' : 'refused';
      return { ...about, outcome, message: (e.getResponse() as { detail: string }).detail };
    }
  }

  async startTrial(a: ConsoleContext, b: TrialStart): Promise<TrialStartResult> {
    const c = { id: `trial:${b.id}`, type: 'trial.start', mode: 'execute' };
    try {
      return await this.once<TrialStartResult>(
        c,
        () => this.trial.start(a, b),
        (r) => r.outcome === 'started',
      );
    } catch (e) {
      if (!(e instanceof ProblemException) || e.getStatus() >= 500) throw e;
      return { outcome: 'refused', message: (e.getResponse() as { detail: string }).detail };
    }
  }

  /** Under one id a change happens once, also when it is asked for twice at the same moment. */
  private once<T extends object>(
    c: { id: string; type: string; mode: string },
    work: () => Promise<T>,
    counts: (r: T) => boolean = () => true,
  ): Promise<T> {
    return inOneTransaction(this.db, c.mode === 'preview', async (tx) => {
      if (c.mode === 'preview') return work();
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`master:${c.id}`}, 0))`);
      const [earlier] = await tx.select().from(masterCommands).where(eq(masterCommands.id, c.id));
      if (earlier) return earlier.result as T;
      const result = await work();
      if (counts(result)) await tx.insert(masterCommands).values({ id: c.id, type: c.type, result });
      return result;
    });
  }

  private async carryOut(
    a: ConsoleContext,
    c: CommandRequest,
    def: Command,
    about: CommandResult,
  ): Promise<CommandResult> {
    const id = c.targetId ?? '';
    const before = def.target ? await this.record(def.target, id) : null;
    if (def.target) {
      if (!before) throw problem.notFound('This record does not exist');
      about.version = before.row.version;
      about.client = before.client;
      about.targetLabel = before.row.label;
      if (c.mode === 'execute' && c.baseVersion !== before.row.version)
        throw problem.conflict('changed_meanwhile', 'Someone changed this since your preview.');
    }
    const done: Done =
      (await def.run(
        { a, work: this.work, tickets: this.tickets, prices: this.prices, admin: this.admin },
        id,
        c.params,
      )) ?? {};
    const at = done.made ?? (def.target ? { list: def.target, id } : null);
    const after = at && (await this.record(at.list, at.id));
    const given = (): Change[] =>
      def.fields
        .filter((f) => ![undefined, null, ''].includes(c.params[f.key] as null))
        .map((f) => {
          const v = c.params[f.key]!;
          const chosen = f.options ? String(v).split(',') : [];
          const names = chosen.map((x) => f.options!.find((o) => o.value === x)?.label ?? x);
          // The only record named by its id while something is made is the plan.
          const to = f.source ? (after?.row.fields.plan ?? v) : f.options ? names.join(', ') : v;
          return { field: f.key, label: f.label, from: null, to };
        });
    return {
      ...about,
      changes: [
        ...(before && after ? differences(def.target!, before.row, after.row) : given()),
        ...(done.changes ?? []),
      ],
      warnings: done.warnings ?? [],
      // A preview answers with the version it looked at: that is the one the change may overwrite.
      version: (c.mode === 'preview' ? before : after)?.row.version ?? null,
      client: after?.client ?? before?.client ?? null,
      targetLabel: after?.row.label ?? null,
      ...(done.message && c.mode === 'execute' ? { message: done.message } : {}),
    };
  }
}
