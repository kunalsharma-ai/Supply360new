import { Inject, Injectable } from '@nestjs/common';
import {
  CONSOLE_ROLES,
  FEATURES,
  SUBSCRIPTION_LABELS,
  TICKET_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
  WorkspaceCreate,
  type WorkspaceSummary,
} from '@s360/contracts';
import { masterCommands, type Db, type Tx } from '@s360/db';
import { eq, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { problem, ProblemException } from '../common/problem.js';
import { ConsoleAdminService } from '../console/console.admin.js';
import { inDays, on, readSetting, today, type ConsoleContext } from '../console/console.common.js';
import { ConsoleMail } from '../console/console.mail.js';
import { ConsoleTickets } from '../console/console.tickets.js';
import { ConsoleWorkspaces } from '../console/console.workspaces.js';
import { CONSOLE_DB } from '../db/db.module.js';
import type { CommandRequest, CommandResult, ListKey } from './manifest.js';

type Field = string | number | boolean | null | undefined;
type Query = { q?: string; after?: string; limit: number };
const words = (s: string) => {
  const t = s.replace(/[_.]/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};
/** The version changes whenever a field shown here changes. */
function row(id: string, label: string, input: Record<string, Field>) {
  const fields = Object.fromEntries(
    Object.entries(input).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 4000) : (v ?? null)]),
  );
  const version = createHash('sha256').update(JSON.stringify(fields)).digest('base64url').slice(0, 22);
  return { id, version, label: label.slice(0, 300), fields };
}
type Row = ReturnType<typeof row>;
type Page = { items: Row[]; next: string | null; total?: number };

const workspaceRow = (w: WorkspaceSummary) =>
  row(w.id, w.name, {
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
  });

/** Answers for the Master Samp Console, from the services behind the Console's own screens, so both show the same. */
@Injectable()
export class MasterService {
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    private readonly work: ConsoleWorkspaces,
    private readonly tickets: ConsoleTickets,
    private readonly admin: ConsoleAdminService,
    private readonly mail: ConsoleMail,
  ) {}
  private get db() {
    return on(this.maybe);
  }

  async activePlans() {
    return (await this.work.plans()).filter((p) => p.status === 'active').map(({ id, name }) => ({ id, name }));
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
    const [list, t, { enquiriesNew }, { endingSoonDays }] = await Promise.all([
      this.work.list(),
      this.tickets.counts(),
      this.admin.newEnquiries(),
      readSetting(this.db, 'workspaces'),
    ]);
    const [from, until] = [today(), inDays(endingSoonDays)];
    const n = (f: (w: WorkspaceSummary) => unknown) => list.filter(f).length;
    return {
      clientsTotal: list.length,
      clientsActive: n((w) => w.status === 'active'),
      clientsSuspended: n((w) => w.status === 'suspended'),
      clientsTrial: n((w) => w.subscription === 'trial'),
      usersTotal: list.reduce((sum, w) => sum + w.activeUsers, 0),
      subscriptionsActive: n((w) => w.subscription === 'active'),
      subscriptionsExpiringSoon: n(
        (w) =>
          (w.subscription === 'trial' || w.subscription === 'active') &&
          w.runsOutOn &&
          w.runsOutOn >= from &&
          w.runsOutOn <= until,
      ),
      subscriptionsExpired: n((w) => w.subscription === 'expired'),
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

  async list(resource: ListKey, q: Query): Promise<Page> {
    const part = { q: q.q, limit: q.limit, offset: resource === 'audit' ? 0 : this.offset(q) };
    switch (resource) {
      case 'organisations':
        return this.whole((await this.work.list()).map(workspaceRow), q);
      case 'users': {
        const r = await this.work.people(part);
        const rows = r.items.map((u) =>
          row(u.id, u.name, {
            name: u.name,
            email: u.email,
            workspace: u.workspace,
            roles: u.roles.map(words).join(', '),
            status: words(u.status),
            twoStep: u.mfaEnabled,
            lastSignInAt: u.lastSignInAt,
            createdAt: u.createdAt,
          }),
        );
        return this.page(rows, q, r.total);
      }
      case 'admins':
        return this.whole(
          (await this.admin.admins()).map((a) =>
            row(a.id, a.name, {
              name: a.name,
              email: a.email,
              role: CONSOLE_ROLES[a.role].name,
              status: a.status === 'active' && !a.ready ? 'Invited' : words(a.status),
              twoStep: a.mfaEnabled,
              lastSignInAt: a.lastSignInAt,
            }),
          ),
          q,
        );
      case 'plans':
        return this.whole(
          (await this.work.plans()).map((p) =>
            row(p.id, p.name, {
              name: p.name,
              status: words(p.status),
              currency: p.currency,
              monthly: p.monthlyPrice,
              yearly: p.yearlyPrice,
              userLimit: p.userLimit,
              trialDays: p.trialDays,
              features: p.features.map((k) => FEATURES.find((f) => f.key === k)?.name ?? k).join(', '),
              workspaces: p.workspaces,
            }),
          ),
          q,
        );
      case 'features':
        return this.whole(
          (await this.work.features()).map((f) =>
            row(f.key, f.name, {
              name: f.name,
              about: f.about,
              status: f.on ? 'On' : 'Off',
              plans: f.plans.join(', '),
              workspaces: f.workspaces,
            }),
          ),
          q,
        );
      case 'tickets': {
        const r = await this.tickets.list(part);
        const rows = r.items.map((t) =>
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
          }),
        );
        return this.page(rows, q, r.total);
      }
      case 'enquiries': {
        const r = await this.admin.enquiries(part);
        const rows = r.items.map((e) =>
          row(e.id, e.company ? `${e.name}, ${e.company}` : e.name, {
            name: e.name,
            company: e.company,
            email: e.email,
            topic: e.topic,
            message: e.message,
            status: words(e.status),
            createdAt: e.createdAt,
          }),
        );
        return this.page(rows, q, r.total);
      }
      case 'audit': {
        const r = await this.work.auditLog({ q: q.q, cursor: q.after, limit: q.limit });
        const rows = r.items.map((e) =>
          row(e.id, words(e.action), {
            at: e.at,
            who: e.actor,
            what: words(e.action),
            target: e.target,
            workspace: e.workspace,
            reason: e.reason,
          }),
        );
        return { items: rows, next: r.next };
      }
    }
  }

  // ───────────────────────────── commands ─────────────────────────────

  /** A change is saved together with its answer under the command's id, so that asking again changes nothing. */
  async command(a: ConsoleContext, c: CommandRequest): Promise<CommandResult> {
    if (c.mode === 'execute') {
      const earlier = await this.earlier(c.id);
      if (earlier) return earlier;
    }
    const base: CommandResult = {
      outcome: 'preview',
      changes: [],
      warnings: [],
      version: null,
      client: null,
      targetLabel: null,
    };
    try {
      if (c.type === 'organisation.create') return await this.create(a, c, base);
      if (c.type === 'organisation.invite') return await this.invite(a, c, base);
      return { ...base, outcome: 'refused', message: 'Samp360 DIY does not know this command' };
    } catch (e) {
      // The same command twice at once: the other one has the answer.
      const earlier = c.mode === 'execute' ? await this.earlier(c.id) : null;
      if (earlier) return earlier;
      if (!(e instanceof ProblemException) || e.getStatus() >= 500) throw e;
      return { ...base, outcome: 'refused', message: (e.getResponse() as { detail: string }).detail };
    }
  }
  private async earlier(id: string) {
    const [r] = await this.db.select().from(masterCommands).where(eq(masterCommands.id, id));
    return r ? (r.result as CommandResult) : null;
  }
  private keep = (tx: Tx, c: CommandRequest, result: CommandResult) =>
    tx.insert(masterCommands).values({ id: c.id, type: c.type, result });

  /** Why an invitation would not go out now, or null. */
  private async noInvitation() {
    const m = await this.mail.status();
    if (!m.configured) return 'Mail is not set up';
    return m.automatic.find((x) => x.key === 'client.invitation')!.enabled ? null : 'The invitation is switched off';
  }

  private async create(a: ConsoleContext, c: CommandRequest, base: CommandResult): Promise<CommandResult> {
    const given = WorkspaceCreate.safeParse({ ...c.params, planId: c.params.planId || null });
    if (!given.success)
      return { ...base, outcome: 'refused', message: given.error.issues.map((i) => i.message).join('. ') };
    const b = given.data;
    const plan = (await this.activePlans()).find((p) => p.id === b.planId);
    if (b.planId && !plan) return { ...base, outcome: 'refused', message: 'That plan is not in use' };
    const shown = {
      ...base,
      targetLabel: b.name,
      changes: [
        { field: 'name', label: 'Workspace name', from: null, to: b.name },
        { field: 'slug', label: 'Sign-in name', from: null, to: b.slug },
        { field: 'adminName', label: 'Name of the first admin', from: null, to: b.adminName },
        { field: 'adminEmail', label: 'E-mail of the first admin', from: null, to: b.adminEmail },
        { field: 'planId', label: 'Plan', from: null, to: plan?.name ?? 'No plan' },
      ],
    };
    if (c.mode === 'preview') {
      if ((await this.work.list()).some((w) => w.slug === b.slug))
        return { ...shown, outcome: 'refused', message: `Another workspace already signs in as "${b.slug}"` };
      const why = await this.noInvitation();
      const warning = `${why}, so ${b.adminEmail} gets no e-mail. Make a password link for them in the Samp360 DIY Console.`;
      return { ...shown, warnings: why ? [warning] : [] };
    }
    let result: CommandResult = shown;
    await this.work.create(a, b, async (tx, made) => {
      result = {
        ...shown,
        outcome: 'applied',
        client: { id: made.id, name: b.name },
        message:
          made.invitation.status === 'queued'
            ? `The invitation is on its way to ${b.adminEmail}.`
            : `No invitation was sent: ${made.invitation.detail}. Make a password link in the Samp360 DIY Console.`,
      };
      await this.keep(tx, c, result);
    });
    return result;
  }

  private async invite(a: ConsoleContext, c: CommandRequest, base: CommandResult): Promise<CommandResult> {
    const [w] = /^[0-9a-f-]{36}$/.test(c.targetId ?? '') ? await this.work.list(c.targetId!) : [];
    if (!w) return { ...base, outcome: 'refused', message: 'The workspace does not exist' };
    const { version } = workspaceRow(w);
    const shown = { ...base, version, client: { id: w.id, name: w.name }, targetLabel: w.name };
    if (c.mode === 'execute' && c.baseVersion !== version)
      return { ...shown, outcome: 'conflict', message: 'Someone changed this workspace since your preview.' };
    try {
      if (c.mode === 'preview') {
        const to = await this.work.invitee(w.id);
        return { ...shown, changes: [{ field: 'to', label: 'Invitation to', from: null, to }] };
      }
      let result: CommandResult = shown;
      await this.work.inviteAgain(a, w.id, async (tx, to) => {
        result = {
          ...shown,
          outcome: 'applied',
          changes: [{ field: 'to', label: 'Invitation to', from: null, to }],
          message: `The invitation is on its way to ${to}.`,
        };
        await this.keep(tx, c, result);
      });
      return result;
    } catch (e) {
      if (!(e instanceof ProblemException) || e.getStatus() >= 500) throw e;
      return { ...shown, outcome: 'refused', message: (e.getResponse() as { detail: string }).detail };
    }
  }
}
