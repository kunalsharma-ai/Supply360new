import { Body, Controller, Get, HttpCode, Inject, Injectable, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  isPriceOver,
  permissionsFor,
  PriceAsk,
  PriceDecision,
  type ConsolePriceRequest,
  type Permission,
  type PriceAnswer,
  type PriceRequest,
  type PriceRequests,
  type PriceState,
  type Role,
} from '@s360/contracts';
import { notifications, priceRequests, tenants, users, withTenant, type Db, type Tx } from '@s360/db';
import { and, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { actorOf, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CONSOLE_DB, DB } from '../db/db.module.js';
import { on, readSetting, record, tellWorkspace, today, type ConsoleContext } from './console.common.js';
import { ConsoleMail } from './console.mail.js';

type Row = typeof priceRequests.$inferSelect;
const LINK = '/prices';
const money = (r: { price: number | null; currency: string | null }) =>
  `${r.currency} ${(r.price ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
const shown = (r: Row, askedBy: string): PriceRequest => ({
  id: r.id,
  number: r.number,
  title: r.title,
  details: r.details,
  countries: r.countries,
  completes: r.completes,
  minutes: r.minutes,
  neededBy: r.neededBy,
  status: r.status as PriceState,
  askedBy,
  price: r.price,
  currency: r.currency,
  validUntil: r.validUntil,
  teamNote: r.teamNote,
  pricedAt: r.pricedAt?.toISOString() ?? null,
  clientNote: r.clientNote,
  decidedBy: r.decidedBy,
  decidedAt: r.decidedAt?.toISOString() ?? null,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});
const SHOW: Record<string, PriceState[]> = {
  asked: ['asked'],
  priced: ['priced'],
  confirmed: ['confirmed'],
  done: ['declined', 'withdrawn', 'refused', 'launched'],
};
export type PriceShow = keyof typeof SHOW;

/** Requests for a price as the Console sees them, of every workspace. Only here is a price ever written. */
@Injectable()
export class ConsolePrices {
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    private readonly mail: ConsoleMail,
  ) {}
  private get db() {
    return on(this.maybe);
  }

  async list(q: { q?: string; show?: PriceShow; id?: string; limit: number; offset: number }) {
    const text = q.q && `%${q.q.replace(/[\\%_]/g, '\\$&')}%`;
    const r = priceRequests;
    const where = and(
      q.id ? eq(r.id, q.id) : undefined,
      q.show ? inArray(r.status, SHOW[q.show]!) : undefined,
      text
        ? or(
            ilike(r.title, text),
            ilike(tenants.name, text),
            ilike(users.name, text),
            eq(sql`${r.number}::text`, q.q!.replace(/^#/, '')),
          )
        : undefined,
    );
    const [n] = await this.db
      .select({ n: count() })
      .from(r)
      .innerJoin(tenants, eq(tenants.id, r.tenantId))
      .innerJoin(users, eq(users.id, r.userId))
      .where(where);
    const rows = await this.db
      .select({ r, workspace: tenants.name, askedBy: users.name, email: users.email })
      .from(r)
      .innerJoin(tenants, eq(tenants.id, r.tenantId))
      .innerJoin(users, eq(users.id, r.userId))
      .where(where)
      .orderBy(desc(r.updatedAt), desc(r.id))
      .limit(q.limit)
      .offset(q.offset);
    const items: ConsolePriceRequest[] = rows.map((x) => ({
      ...shown(x.r, x.askedBy),
      workspaceId: x.r.tenantId,
      workspace: x.workspace,
      email: x.email,
    }));
    return { items, total: n!.n };
  }

  async counts() {
    const [n] = await this.db
      .select({
        asked: sql<number>`count(*) filter (where ${priceRequests.status} = 'asked')::int`,
        confirmed: sql<number>`count(*) filter (where ${priceRequests.status} = 'confirmed')::int`,
      })
      .from(priceRequests);
    return n!;
  }

  private async open(tx: Tx, id: string, from: PriceState[], otherwise: string) {
    const [r] = await tx.select().from(priceRequests).where(eq(priceRequests.id, id)).for('update');
    if (!r) throw problem.notFound('Request not found');
    if (!from.includes(r.status as PriceState)) throw problem.conflict('already_decided', otherwise);
    return r;
  }
  /** Everybody who can confirm hears of it, and the person who asked. */
  private async tell(tx: Tx, r: Row, title: string, body: string) {
    const all = await tx
      .select({ id: users.id, email: users.email, roles: users.roles })
      .from(users)
      .where(and(eq(users.tenantId, r.tenantId), eq(users.status, 'active')));
    const may = (u: { roles: string[] }) => permissionsFor(u.roles as Role[]).includes('settings.manage');
    const to = all.filter((u) => u.id === r.userId || may(u));
    if (!to.length) return;
    await tx.insert(notifications).values(
      to.map((u) => ({
        tenantId: r.tenantId,
        userId: u.id,
        kind: 'price.news',
        severity: 'info',
        title,
        body: r.title,
        link: LINK,
      })),
    );
    for (const u of to.slice(0, 20))
      await this.mail.queue(tx, 'price.answer', { to: u.email, subject: `${title}: ${r.title}`, body, path: LINK });
  }

  async answer(a: ConsoleContext, id: string, b: PriceAnswer) {
    if (b.validUntil && b.validUntil < today())
      throw problem.badRequest('already_over', 'The last day to confirm is over already');
    await this.db.transaction(async (tx) => {
      const r = await this.open(tx, id, ['asked', 'priced', 'declined'], 'This request cannot get a price any more');
      const now = new Date();
      await tx
        .update(priceRequests)
        .set({
          status: 'priced',
          price: b.price,
          currency: b.currency,
          validUntil: b.validUntil,
          teamNote: b.note || null,
          pricedAt: now,
          clientNote: null,
          decidedBy: null,
          decidedAt: null,
          updatedAt: now,
        })
        .where(eq(priceRequests.id, id));
      const before = { status: r.status, price: r.price, currency: r.currency };
      const after = { price: b.price, currency: b.currency, validUntil: b.validUntil };
      await record(tx, a, {
        action: 'price.sent',
        workspaceId: r.tenantId,
        target: `#${r.number} ${r.title}`,
        before,
        after,
      });
      await tellWorkspace(tx, a, r.tenantId, {
        action: 'price.sent',
        targetType: 'price_request',
        targetId: id,
        details: after,
      });
      await this.tell(
        tx,
        r,
        'The price for your project is here',
        [
          `The price for "${r.title}" is ${money(b)} for the whole project.`,
          b.validUntil && `You can confirm it until ${b.validUntil}.`,
          b.note,
          'Nothing starts and nothing is owed before you confirm the launch.',
        ]
          .filter(Boolean)
          .join('\n\n'),
      );
    });
    this.mail.wake();
  }

  async refuse(a: ConsoleContext, id: string, note: string) {
    await this.db.transaction(async (tx) => {
      const r = await this.open(tx, id, ['asked', 'priced'], 'This request has been decided already');
      await tx
        .update(priceRequests)
        .set({ status: 'refused', teamNote: note, updatedAt: new Date() })
        .where(eq(priceRequests.id, id));
      await record(tx, a, {
        action: 'price.refused',
        workspaceId: r.tenantId,
        target: `#${r.number} ${r.title}`,
        reason: note,
      });
      await tellWorkspace(tx, a, r.tenantId, {
        action: 'price.refused',
        targetType: 'price_request',
        targetId: id,
        reason: note,
      });
      await this.tell(
        tx,
        r,
        'We cannot offer this project',
        `We cannot offer a price for "${r.title}".\n\n${note}\n\nYou can change the project and ask again.`,
      );
    });
    this.mail.wake();
  }

  async launched(a: ConsoleContext, id: string) {
    await this.db.transaction(async (tx) => {
      const r = await this.open(tx, id, ['confirmed'], 'Only a project whose launch was confirmed can be launched');
      await tx.update(priceRequests).set({ status: 'launched', updatedAt: new Date() }).where(eq(priceRequests.id, id));
      await record(tx, a, { action: 'price.launched', workspaceId: r.tenantId, target: `#${r.number} ${r.title}` });
      await tellWorkspace(tx, a, r.tenantId, {
        action: 'price.launched',
        targetType: 'price_request',
        targetId: id,
      });
      await this.tell(tx, r, 'Your project is launched', `The project "${r.title}" is launched.`);
    });
    this.mail.wake();
  }
}

/**
 * The same requests from the workspace's side. It asks and decides with the app's own role, which can read a price but not
 * write one.
 */
@Controller('prices')
@RequirePermissions('projects.read')
export class PricesController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONSOLE_DB) private readonly consoleDb: Db | null,
    private readonly audit: AuditService,
    private readonly mail: ConsoleMail,
  ) {}

  @Get()
  list(@Ctx() ctx: RequestContext): Promise<PriceRequests> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx
        .select({ r: priceRequests, askedBy: users.name })
        .from(priceRequests)
        .innerJoin(users, eq(users.id, priceRequests.userId))
        .orderBy(desc(priceRequests.updatedAt), desc(priceRequests.id))
        .limit(200);
      return { open: this.consoleDb !== null, items: rows.map((x) => shown(x.r, x.askedBy)) };
    });
  }

  /** The Console's tables are out of reach for the app's role. What was asked or decided counts also when this is lost. */
  private async tellTeam(ctx: RequestContext, subject: string, body: string) {
    if (!this.consoleDb) return;
    const db = this.consoleDb;
    await readSetting(db, 'support')
      .then((s) => this.mail.queue(db, 'price.news', { to: s.email, subject, body, path: '/console/prices' }))
      .catch(() => {});
    this.mail.wake();
  }

  @Post()
  @RequirePermissions('projects.manage')
  async ask(@Ctx() ctx: RequestContext, @Body(new ZodPipe(PriceAsk)) b: PriceAsk) {
    if (!this.consoleDb) throw problem.notFound('Prices cannot be asked for at the moment');
    if (b.neededBy && b.neededBy < today()) throw problem.badRequest('already_over', 'That day is over already');
    const made = await withTenant(this.db, ctx.tenantId, async (tx) => {
      // Written out, because the app's role may fill in only these columns.
      const r = await tx.execute<{ id: string; number: number }>(
        sql`insert into price_requests (tenant_id, user_id, title, details, countries, completes, minutes, needed_by) values (${ctx.tenantId}, ${ctx.userId}, ${b.title}, ${b.details}, ${sql.param(b.countries, priceRequests.countries)}, ${b.completes}, ${b.minutes}, ${b.neededBy}) returning id, number`,
      );
      await this.audit.write(tx, actorOf(ctx), {
        action: 'price.asked',
        targetType: 'price_request',
        targetId: r.rows[0]!.id,
      });
      return r.rows[0]!;
    });
    await this.tellTeam(
      ctx,
      `${ctx.tenantName} asks for a price (#${made.number})`,
      `${ctx.name} asks what this costs: ${b.title}\n\n${b.completes} completes, ${b.minutes} minutes, ${b.countries.join(', ')}.\n\n${b.details}`,
    );
    return { id: made.id, number: made.number };
  }

  @Post(':id/decision')
  @HttpCode(200)
  async decide(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(PriceDecision)) d: PriceDecision,
  ) {
    const needs: Permission = d.decision === 'withdraw' ? 'projects.manage' : 'settings.manage';
    if (!ctx.permissions.includes(needs)) throw problem.forbidden('permission_denied', `Needs ${needs}`);
    const r = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const [now] = await tx.select().from(priceRequests).where(eq(priceRequests.id, id)).for('update');
      if (!now) throw problem.notFound('Request not found');
      const open: PriceState[] = d.decision === 'withdraw' ? ['asked', 'priced'] : ['priced'];
      if (!open.includes(now.status as PriceState))
        throw problem.conflict('already_decided', 'This request has changed. Look at it again.');
      if (d.decision === 'confirm') {
        if (now.price !== d.price || now.currency !== d.currency)
          throw problem.conflict('price_changed', 'The price has changed. Look at it again before you confirm.');
        if (isPriceOver({ status: 'priced', validUntil: now.validUntil }, today()))
          throw problem.conflict('price_over', 'This price has run out. Ask the team for a new one.');
      }
      const status = ({ confirm: 'confirmed', decline: 'declined', withdraw: 'withdrawn' } as const)[d.decision];
      await tx
        .update(priceRequests)
        .set({ status, clientNote: d.note || null, decidedBy: ctx.name, decidedAt: new Date(), updatedAt: new Date() })
        .where(eq(priceRequests.id, id));
      await this.audit.write(tx, actorOf(ctx), {
        action: `price.${status}`,
        targetType: 'price_request',
        targetId: id,
        details: d.decision === 'confirm' ? { price: d.price, currency: d.currency } : {},
      });
      return { ...now, status };
    });
    const did = { confirmed: 'confirmed the launch of', declined: 'declined the price for', withdrawn: 'withdrew' };
    await this.tellTeam(
      ctx,
      `${ctx.tenantName} ${did[r.status]} #${r.number}`,
      [`${ctx.name} ${did[r.status]} "${r.title}".`, d.decision === 'confirm' && `Price: ${money(r)}.`, d.note]
        .filter(Boolean)
        .join('\n\n'),
    );
    return { status: r.status };
  }
}
