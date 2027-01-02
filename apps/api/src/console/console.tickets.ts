import { Body, Controller, Get, HttpCode, Inject, Injectable, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  CONSOLE_ROLES,
  isSettled,
  TicketCreate,
  TicketMessage,
  type ConsoleRole,
  type ConsoleTicket,
  type ConsoleTicketUpdate,
  type TeamSupport,
  type Ticket,
  type TicketLine,
  type TicketStatus,
} from '@s360/contracts';
import {
  consoleAdmins,
  consoleSettings,
  notifications,
  platformTicketMessages,
  platformTickets,
  tenants,
  users,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { and, asc, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { actorOf, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CONSOLE_DB, DB } from '../db/db.module.js';
import { on, readSetting, record, type ConsoleContext } from './console.common.js';
import { ConsoleMail } from './console.mail.js';

type Message = typeof platformTicketMessages.$inferSelect;
const line = (m: Message): TicketLine => ({
  id: m.id,
  author: m.author,
  fromTeam: m.fromTeam,
  internal: m.internal,
  body: m.body,
  at: m.createdAt.toISOString(),
});
const LINK = '/help?view=team';

/** Tickets as the Console sees them: of every workspace, with notes, priority and who works on it. */
@Injectable()
export class ConsoleTickets {
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    private readonly mail: ConsoleMail,
  ) {}
  private get db() {
    return on(this.maybe);
  }

  async list(q: { q?: string; status?: string; workspaceId?: string; id?: string; limit: number; offset: number }) {
    const settled: TicketStatus[] = ['resolved', 'closed'];
    const text = q.q && `%${q.q.replace(/[\\%_]/g, '\\$&')}%`;
    const where = and(
      q.id ? eq(platformTickets.id, q.id) : undefined,
      q.workspaceId ? eq(platformTickets.tenantId, q.workspaceId) : undefined,
      q.status === 'open'
        ? sql`${platformTickets.status} not in ('resolved', 'closed')`
        : q.status === 'done'
          ? inArray(platformTickets.status, settled)
          : undefined,
      text
        ? or(
            ilike(platformTickets.subject, text),
            ilike(tenants.name, text),
            ilike(users.name, text),
            eq(sql`${platformTickets.number}::text`, q.q!.replace(/^#/, '')),
          )
        : undefined,
    );
    const [n] = await this.db
      .select({ n: count() })
      .from(platformTickets)
      .innerJoin(tenants, eq(tenants.id, platformTickets.tenantId))
      .innerJoin(users, eq(users.id, platformTickets.userId))
      .where(where);
    const rows = await this.db
      .select({ t: platformTickets, workspace: tenants.name, askedBy: users.name, assignee: consoleAdmins.name })
      .from(platformTickets)
      .innerJoin(tenants, eq(tenants.id, platformTickets.tenantId))
      .innerJoin(users, eq(users.id, platformTickets.userId))
      .leftJoin(consoleAdmins, eq(consoleAdmins.id, platformTickets.assignedTo))
      .where(where)
      .orderBy(desc(platformTickets.updatedAt), desc(platformTickets.id))
      .limit(q.limit)
      .offset(q.offset);
    const items: ConsoleTicket[] = rows.map(({ t, ...r }) => ({
      id: t.id,
      number: t.number,
      category: t.category as Ticket['category'],
      subject: t.subject,
      status: t.status as TicketStatus,
      priority: t.priority as ConsoleTicket['priority'],
      workspaceId: t.tenantId,
      assignedTo: t.assignedTo,
      resolvedAt: t.resolvedAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      ...r,
    }));
    return { items, total: n!.n };
  }

  async detail(id: string) {
    const [ticket] = (await this.list({ id, limit: 1, offset: 0 })).items;
    if (!ticket) throw problem.notFound('Ticket not found');
    const rows = await this.db
      .select()
      .from(platformTicketMessages)
      .where(eq(platformTicketMessages.ticketId, id))
      .orderBy(asc(platformTicketMessages.createdAt), asc(platformTicketMessages.id));
    return { ticket, messages: rows.map(line) };
  }

  /** Who can be given a ticket. */
  async helpers(db: Db | Tx = this.db) {
    const rows = await db
      .select({ id: consoleAdmins.id, name: consoleAdmins.name, role: consoleAdmins.role })
      .from(consoleAdmins)
      .where(eq(consoleAdmins.status, 'active'))
      .orderBy(asc(consoleAdmins.name));
    return rows
      .filter((r) => CONSOLE_ROLES[r.role as ConsoleRole].permissions.includes('tickets.manage'))
      .map(({ id, name }) => ({ id, name }));
  }

  private async open(tx: Tx, id: string) {
    const [t] = await tx.select().from(platformTickets).where(eq(platformTickets.id, id)).for('update');
    if (!t) throw problem.notFound('Ticket not found');
    return t;
  }

  async write(a: ConsoleContext, id: string, body: string, internal: boolean) {
    await this.db.transaction(async (tx) => {
      const t = await this.open(tx, id);
      await tx.insert(platformTicketMessages).values({
        tenantId: t.tenantId,
        ticketId: id,
        adminId: a.master ? null : a.id,
        author: a.name,
        fromTeam: true,
        internal,
        body,
      });
      const action = internal ? 'ticket.note_added' : 'ticket.answered';
      await record(tx, a, { action, workspaceId: t.tenantId, target: `#${t.number} ${t.subject}` });
      if (internal) return;
      await tx
        .update(platformTickets)
        .set({ status: 'waiting', resolvedAt: null, updatedAt: new Date() })
        .where(eq(platformTickets.id, id));
      await tx.insert(notifications).values({
        tenantId: t.tenantId,
        userId: t.userId,
        kind: 'team.answered',
        severity: 'info',
        title: 'The Samp360 DIY team answered you',
        body: t.subject,
        link: LINK,
      });
      const [u] = await tx.select({ email: users.email }).from(users).where(eq(users.id, t.userId));
      if (u)
        await this.mail.queue(tx, 'ticket.answer', {
          to: u.email,
          subject: `Answer to your ticket #${t.number}`,
          body: `The Samp360 DIY team answered "${t.subject}":\n\n${body}`,
          path: LINK,
        });
    });
    this.mail.wake();
  }

  update(a: ConsoleContext, id: string, b: ConsoleTicketUpdate) {
    return this.db.transaction(async (tx) => {
      const t = await this.open(tx, id);
      if (b.assignedTo && !(await this.helpers(tx)).some((h) => h.id === b.assignedTo))
        throw problem.badRequest('not_a_helper', 'That person cannot answer tickets');
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      for (const k of ['status', 'priority', 'assignedTo'] as const)
        if (b[k] !== undefined && b[k] !== t[k]) {
          before[k] = t[k];
          after[k] = b[k];
        }
      if (!Object.keys(after).length) return;
      await tx
        .update(platformTickets)
        .set({
          ...after,
          ...(b.status ? { resolvedAt: isSettled(b.status) ? (t.resolvedAt ?? new Date()) : null } : {}),
          updatedAt: new Date(),
        })
        .where(eq(platformTickets.id, id));
      await record(tx, a, {
        action: 'ticket.changed',
        workspaceId: t.tenantId,
        target: `#${t.number} ${t.subject}`,
        before,
        after,
      });
    });
  }

  async counts() {
    const [n] = await this.db
      .select({
        open: sql<number>`count(*) filter (where ${platformTickets.status} not in ('resolved', 'closed'))::int`,
        resolved: sql<number>`count(*) filter (where ${platformTickets.status} in ('resolved', 'closed'))::int`,
        fresh: sql<number>`count(*) filter (where ${platformTickets.status} in ('new', 'open', 'escalated'))::int`,
      })
      .from(platformTickets);
    return n!;
  }
}

/**
 * The same tickets from the workspace's side: its admins write to the Samp360 DIY team. It works with the app's own role,
 * which sees this workspace only and never a note of the team.
 */
@Controller('team-support')
@RequirePermissions('settings.manage')
export class TeamSupportController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONSOLE_DB) private readonly consoleDb: Db | null,
    private readonly audit: AuditService,
    private readonly mail: ConsoleMail,
  ) {}

  private async contact(tx: Tx) {
    const [row] = await tx
      .select({ key: consoleSettings.key })
      .from(consoleSettings)
      .where(eq(consoleSettings.key, 'support'));
    const s = await readSetting(tx, 'support');
    return { open: this.consoleDb !== null && s.ticketsOpen, email: (row && s.email) || null, hours: s.hours || null };
  }

  @Get()
  list(@Ctx() ctx: RequestContext): Promise<TeamSupport> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx
        .select({
          id: platformTickets.id,
          number: platformTickets.number,
          category: platformTickets.category,
          subject: platformTickets.subject,
          status: platformTickets.status,
          askedBy: users.name,
          createdAt: platformTickets.createdAt,
          updatedAt: platformTickets.updatedAt,
        })
        .from(platformTickets)
        .innerJoin(users, eq(users.id, platformTickets.userId))
        .orderBy(desc(platformTickets.updatedAt))
        .limit(100);
      const ids = rows.map((r) => r.id);
      const all = ids.length
        ? await tx
            .select()
            .from(platformTicketMessages)
            .where(inArray(platformTicketMessages.ticketId, ids))
            .orderBy(asc(platformTicketMessages.createdAt), asc(platformTicketMessages.id))
        : [];
      return {
        ...(await this.contact(tx)),
        tickets: rows.map((r) => ({
          ...r,
          category: r.category as Ticket['category'],
          status: r.status as TicketStatus,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
          messages: all.filter((m) => m.ticketId === r.id).map(line),
        })),
      };
    });
  }

  private async write(tx: Tx, ctx: RequestContext, ticketId: string, body: string) {
    await tx.insert(platformTicketMessages).values({
      tenantId: ctx.tenantId,
      ticketId,
      userId: ctx.userId,
      author: ctx.name,
      fromTeam: false,
      body,
    });
  }

  @Post()
  async create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(TicketCreate)) b: TicketCreate) {
    const r = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const { open, email } = await this.contact(tx);
      if (!open) throw problem.notFound('Tickets are switched off');
      // Written out, because the app's role may fill in only these columns.
      const made = await tx.execute<{ id: string; number: number }>(
        sql`insert into platform_tickets (tenant_id, user_id, category, subject) values (${ctx.tenantId}, ${ctx.userId}, ${b.category}, ${b.subject}) returning id, number`,
      );
      const t = made.rows[0]!;
      await this.write(tx, ctx, t.id, b.message);
      await this.audit.write(tx, actorOf(ctx), {
        action: 'team_support.requested',
        targetType: 'platform_ticket',
        targetId: t.id,
      });
      return { ...t, email };
    });
    // The Console's tables are out of reach for the transaction above. A ticket counts also when this mail is lost.
    if (r.email)
      await this.mail
        .queue(on(this.consoleDb), 'ticket.new', {
          to: r.email,
          subject: `New ticket #${r.number} from ${ctx.tenantName}`,
          body: `${ctx.name} wrote: ${b.subject}\n\n${b.message}`,
          path: `/console/tickets?open=${r.id}`,
        })
        .catch(() => {});
    this.mail.wake();
    return { id: r.id, number: r.number };
  }

  @Post(':id/messages')
  @HttpCode(200)
  reply(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(TicketMessage)) b: { message: string },
  ) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const r = await tx
        .update(platformTickets)
        .set({ status: 'open', resolvedAt: null, updatedAt: new Date() })
        .where(eq(platformTickets.id, id))
        .returning({ id: platformTickets.id });
      if (!r.length) throw problem.notFound('Ticket not found');
      await this.write(tx, ctx, id, b.message);
      return { ok: true };
    });
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const r = await tx
        .update(platformTickets)
        .set({ status: 'closed', resolvedAt: new Date(), updatedAt: new Date() })
        .where(eq(platformTickets.id, id))
        .returning({ id: platformTickets.id });
      if (!r.length) throw problem.notFound('Ticket not found');
      return { ok: true };
    });
  }
}
