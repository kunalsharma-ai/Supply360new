import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import {
  BUILT_IN_GREETINGS,
  compose,
  DEFAULT_PREFS,
  DEFAULT_SETUP,
  GreetingInput,
  GreetingMoment,
  GreetingPrefs,
  GreetingSetup,
  type Greeting,
  type GreetingAdmin,
  type GreetingKind,
} from '@s360/contracts';
import {
  accessRequests,
  auditLogs,
  greetingMessages,
  greetingPrefs,
  greetingsSeen,
  notifications,
  projects,
  sessions,
  settings,
  users,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { and, asc, desc, eq, gte, lt, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { actorOf, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DB } from '../db/db.module.js';
import {
  inSeason,
  isDayOfYear,
  mergeMessages,
  periodKey,
  pickMessage,
  trustedDate,
  type StoredMessage,
} from './choose.js';

const KEY = 'greetings';
const DAY = 86_400_000;
const Archive = z.object({ archived: z.boolean() });

/** Something that would be worth a greeting now: `key` is what makes it come only once. */
interface Reason {
  kind: GreetingKind;
  key: string;
  project?: string;
  years?: number;
}

/**
 * Greetings: which one, for whom and how often is decided here, so a page only shows what it is given. Everything a
 * greeting says about work comes from what really happened: a notice, an audit entry, a sign-in.
 */
@Controller('greetings')
export class GreetingsController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private async setup(tx: Tx): Promise<GreetingSetup> {
    const [row] = await tx.select().from(settings).where(eq(settings.key, KEY)).limit(1);
    if (!row) return DEFAULT_SETUP;
    const v = row.value as Partial<GreetingSetup>;
    // A kind added in a later version starts with its default.
    const r = GreetingSetup.safeParse({ ...DEFAULT_SETUP, ...v, rules: { ...DEFAULT_SETUP.rules, ...v.rules } });
    return r.success ? r.data : DEFAULT_SETUP;
  }

  private async messages(tx: Tx) {
    const rows = await tx.select().from(greetingMessages).orderBy(asc(greetingMessages.createdAt));
    return mergeMessages(
      rows.map((r): StoredMessage => ({
        id: r.id,
        builtIn: r.builtIn,
        kind: r.kind as GreetingKind,
        title: r.title,
        line: r.line,
        from: r.fromDay,
        to: r.toDay,
        yearly: r.yearly,
        archived: r.archived,
      })),
    );
  }

  private async prefs(tx: Tx, userId: string): Promise<GreetingPrefs> {
    const [row] = await tx.select().from(greetingPrefs).where(eq(greetingPrefs.userId, userId)).limit(1);
    const r = GreetingPrefs.safeParse({ ...DEFAULT_PREFS, ...(row?.prefs as object | undefined) });
    return r.success ? r.data : DEFAULT_PREFS;
  }

  /** What signing in may be greeted with, the most special first. */
  private async signInReasons(tx: Tx, ctx: RequestContext, date: string, mine: GreetingPrefs): Promise<Reason[]> {
    const [me] = await tx.select().from(users).where(eq(users.id, ctx.userId)).limit(1);
    const [before] = await tx
      .select({ at: sessions.createdAt })
      .from(sessions)
      .where(and(eq(sessions.userId, ctx.userId), eq(sessions.stage, 'full'), ne(sessions.id, ctx.sessionId)))
      .orderBy(desc(sessions.createdAt))
      .limit(1);
    const year = date.slice(0, 4);
    // The film comes before everything else, and by default only once in a lifetime.
    const out: Reason[] = [{ kind: 'story', key: 'story' }];
    if (!before && me && Date.now() - me.createdAt.getTime() < 30 * DAY) {
      const [asked] = await tx
        .select({ id: accessRequests.id })
        .from(accessRequests)
        .where(and(eq(accessRequests.email, ctx.email), eq(accessRequests.status, 'approved')))
        .limit(1);
      if (asked) out.push({ kind: 'account', key: `account:${asked.id}` });
      out.push({ kind: 'first', key: 'first' });
    }
    if (mine.birthday && isDayOfYear(mine.birthday, date)) out.push({ kind: 'birthday', key: `birthday:${year}` });
    if (mine.startedOn && isDayOfYear(mine.startedOn.slice(5), date)) {
      const years = Number(year) - Number(mine.startedOn.slice(0, 4));
      if (years > 0) out.push({ kind: 'anniversary', key: `anniversary:${year}`, years });
    }
    out.push({ kind: 'occasion', key: `occasion:${year}` });
    const [roles] = await tx
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(
        and(
          gte(auditLogs.at, before?.at ?? new Date(Date.now() - 7 * DAY)),
          gte(auditLogs.at, new Date(Date.now() - 30 * DAY)),
          eq(auditLogs.action, 'user.roles_changed'),
          eq(auditLogs.targetId, ctx.userId),
          ne(auditLogs.actorId, ctx.userId),
        ),
      )
      .orderBy(desc(auditLogs.at))
      .limit(1);
    if (roles) out.push({ kind: 'access', key: `access:${roles.id}` });
    if (before && Date.now() - before.at.getTime() >= 3 * DAY) out.push({ kind: 'back', key: `back:${ctx.sessionId}` });
    out.push({ kind: 'login', key: 'login' });
    return out;
  }

  private async openReasons(tx: Tx, ctx: RequestContext): Promise<Reason[]> {
    const out: Reason[] = [];
    if (ctx.permissions.includes('projects.read')) {
      const reached = await tx
        .select({ id: notifications.id, link: notifications.link })
        .from(notifications)
        .where(
          and(
            eq(notifications.kind, 'target_achieved'),
            gte(notifications.createdAt, new Date(Date.now() - 7 * DAY)),
            sql`not exists (select 1 from ${greetingsSeen} g where g.user_id = ${ctx.userId} and g.key = 'milestone:' || ${notifications.id})`,
          ),
        )
        .orderBy(desc(notifications.createdAt))
        .limit(1);
      const id = reached[0]?.link?.match(/project=([0-9a-f-]{36})$/)?.[1];
      if (id) {
        const [p] = await tx.select({ name: projects.name }).from(projects).where(eq(projects.id, id)).limit(1);
        if (p) out.push({ kind: 'milestone', key: `milestone:${reached[0]!.id}`, project: p.name });
      }
    }
    out.push({ kind: 'daily', key: 'daily' });
    return out;
  }

  private async projectReasons(tx: Tx, ctx: RequestContext, id: string): Promise<Reason[]> {
    if (!ctx.permissions.includes('projects.read')) return [];
    const [p] = await tx.select().from(projects).where(eq(projects.id, id)).limit(1);
    if (!p) return [];
    if (p.lifecycle === 'live' || p.lifecycle === 'closed') {
      const [e] = await tx
        .select({ id: auditLogs.id })
        .from(auditLogs)
        .where(
          and(
            gte(auditLogs.at, new Date(Date.now() - (p.lifecycle === 'live' ? 1 : 7) * DAY)),
            eq(auditLogs.action, 'project.lifecycle_changed'),
            eq(auditLogs.targetId, id),
            sql`${auditLogs.details}->>'to' = ${p.lifecycle}`,
            // Going on after a pause is not a launch.
            sql`${auditLogs.details}->>'from' not in ('paused', 'source_hold')`,
          ),
        )
        .orderBy(desc(auditLogs.at))
        .limit(1);
      return e ? [{ kind: p.lifecycle, key: `${p.lifecycle}:${id}`, project: p.name }] : [];
    }
    const fresh = Date.now() - p.createdAt.getTime() < 7 * DAY;
    return fresh && (p.lifecycle === 'imported' || p.lifecycle === 'ready')
      ? [{ kind: 'arrived', key: `arrived:${id}`, project: p.name }]
      : [];
  }

  /** The greeting for this moment, or none. Giving it out also marks it as seen, so a second tab gets nothing. */
  @Post('next')
  @HttpCode(200)
  next(
    @Ctx() ctx: RequestContext,
    @Body(new ZodPipe(GreetingMoment)) at: GreetingMoment,
  ): Promise<{ greeting: Greeting | null; volume: number }> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const setup = await this.setup(tx);
      if (!setup.on) return { greeting: null, volume: 0 };
      const mine = await this.prefs(tx, ctx.userId);
      const date = trustedDate(at.date);
      const seen = await tx
        .select()
        .from(greetingsSeen)
        .where(eq(greetingsSeen.userId, ctx.userId))
        .orderBy(desc(greetingsSeen.createdAt))
        .limit(200);
      const since = (ms: number) => seen.filter((s) => Date.now() - s.createdAt.getTime() < ms).length;
      if (since(DAY) >= setup.perDay) return { greeting: null, volume: 0 };
      const reasons =
        at.at === 'signin'
          ? await this.signInReasons(tx, ctx, date, mine)
          : at.at === 'open'
            ? await this.openReasons(tx, ctx)
            : at.projectId
              ? await this.projectReasons(tx, ctx, at.projectId)
              : [];
      let messages: Awaited<ReturnType<typeof this.messages>> | null = null;
      for (const r of reasons) {
        const rule = setup.rules[r.kind];
        if (!rule.on || mine.off.includes(r.kind)) continue;
        if (rule.roles.length && !rule.roles.some((x) => ctx.roles.includes(x))) continue;
        // The everyday ones step back when something was said a short while ago.
        if ((r.kind === 'daily' || r.kind === 'arrived') && since(4 * 3_600_000)) continue;
        messages ??= await this.messages(tx);
        const fits = messages.filter((m) => m.kind === r.kind && !m.archived && inSeason(m, date));
        const message = pickMessage(
          fits,
          seen.filter((s) => s.kind === r.kind).map((s) => s.messageId),
        );
        if (!message) continue;
        const key =
          r.kind === 'login' || r.kind === 'daily' || (r.kind === 'story' && rule.every !== 'event')
            ? `${r.kind}:${periodKey(rule.every, date, ctx.sessionId)}`
            : r.kind === 'occasion'
              ? `occasion:${message.id}:${date.slice(0, 4)}`
              : r.key;
        const won = await tx
          .insert(greetingsSeen)
          .values({ tenantId: ctx.tenantId, userId: ctx.userId, kind: r.kind, key, messageId: message.id })
          .onConflictDoNothing()
          .returning({ id: greetingsSeen.id });
        if (!won.length) continue;
        // Old sign-ins and days are only kept to avoid repeating a message; what comes once is kept for good.
        await tx
          .delete(greetingsSeen)
          .where(
            and(
              eq(greetingsSeen.userId, ctx.userId),
              sql`(${greetingsSeen.kind} in ('login', 'daily', 'back') or ${greetingsSeen.key} like 'story:%')`,
              lt(greetingsSeen.createdAt, new Date(Date.now() - 90 * DAY)),
            ),
          );
        const words = {
          name: ctx.name,
          hour: at.hour,
          ...(r.project ? { project: r.project } : {}),
          ...(r.years ? { years: r.years } : {}),
        };
        return {
          greeting: { key, ...compose(r.kind, rule, message, words) },
          volume: mine.sound ? mine.volume : 0,
        };
      }
      return { greeting: null, volume: 0 };
    });
  }

  @Get('mine')
  mine(@Ctx() ctx: RequestContext): Promise<GreetingPrefs> {
    return withTenant(this.db, ctx.tenantId, (tx) => this.prefs(tx, ctx.userId));
  }

  @Put('mine')
  saveMine(@Ctx() ctx: RequestContext, @Body(new ZodPipe(GreetingPrefs)) prefs: GreetingPrefs) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      await tx
        .insert(greetingPrefs)
        .values({ tenantId: ctx.tenantId, userId: ctx.userId, prefs })
        .onConflictDoUpdate({ target: greetingPrefs.userId, set: { prefs, updatedAt: new Date() } });
      return prefs;
    });
  }

  @Get()
  @RequirePermissions('settings.read')
  all(@Ctx() ctx: RequestContext): Promise<GreetingAdmin> {
    return withTenant(this.db, ctx.tenantId, async (tx) => ({
      setup: await this.setup(tx),
      messages: await this.messages(tx),
    }));
  }

  @Put()
  @RequirePermissions('settings.manage')
  saveSetup(@Ctx() ctx: RequestContext, @Body(new ZodPipe(GreetingSetup)) value: GreetingSetup) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const before = await this.setup(tx);
      await tx
        .insert(settings)
        .values({ tenantId: ctx.tenantId, key: KEY, value, updatedBy: ctx.userId })
        .onConflictDoUpdate({
          target: [settings.tenantId, settings.key],
          set: { value, updatedBy: ctx.userId, updatedAt: new Date(), version: sql`${settings.version} + 1` },
        });
      await this.audit.write(tx, actorOf(ctx), {
        action: 'settings.changed',
        targetType: 'settings',
        targetId: KEY,
        details: { before, after: value },
      });
      return value;
    });
  }

  private row = (ctx: RequestContext, b: GreetingInput) => ({
    kind: b.kind,
    title: b.title,
    line: b.line,
    fromDay: b.from,
    toDay: b.to,
    yearly: b.yearly,
    updatedBy: ctx.userId,
    updatedAt: new Date(),
  });

  @Post('messages')
  @RequirePermissions('settings.manage')
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(GreetingInput)) b: GreetingInput) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(greetingMessages);
      if (n!.n >= 500) throw problem.conflict('too_many_messages', 'A workspace can keep 500 messages of its own');
      const [r] = await tx
        .insert(greetingMessages)
        .values({ tenantId: ctx.tenantId, ...this.row(ctx, b) })
        .returning({ id: greetingMessages.id });
      await this.log(tx, ctx, 'greeting.created', r!.id, b);
      return { id: r!.id };
    });
  }

  @Put('messages/:id')
  @RequirePermissions('settings.manage')
  edit(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body(new ZodPipe(GreetingInput)) b: GreetingInput,
  ): Promise<{ id: string }> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      await this.change(tx, ctx, id, b, this.row(ctx, b));
      await this.log(tx, ctx, 'greeting.changed', id, b);
      return { id };
    });
  }

  @Post('messages/:id/archive')
  @HttpCode(200)
  @RequirePermissions('settings.manage')
  archive(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body(new ZodPipe(Archive)) b: { archived: boolean },
  ): Promise<{ id: string }> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      await this.change(tx, ctx, id, null, { archived: b.archived, updatedBy: ctx.userId, updatedAt: new Date() });
      await this.log(tx, ctx, b.archived ? 'greeting.archived' : 'greeting.restored', id, {});
      return { id };
    });
  }

  /** A built-in message gets a row of its own the first time a workspace changes it. */
  private async change(
    tx: Tx,
    ctx: RequestContext,
    id: string,
    b: GreetingInput | null,
    set: Partial<typeof greetingMessages.$inferInsert>,
  ) {
    const base = BUILT_IN_GREETINGS.find((m) => m.id === id);
    if (base) {
      if (b && b.kind !== base.kind) throw problem.badRequest('kind_fixed', 'A built-in message keeps its kind');
      await tx
        .insert(greetingMessages)
        .values({ tenantId: ctx.tenantId, builtIn: id, ...this.row(ctx, base), ...set })
        .onConflictDoUpdate({ target: [greetingMessages.tenantId, greetingMessages.builtIn], set });
      return;
    }
    const done = z.uuid().safeParse(id).success
      ? await tx
          .update(greetingMessages)
          .set(set)
          .where(eq(greetingMessages.id, id))
          .returning({ id: greetingMessages.id })
      : [];
    if (!done.length) throw problem.notFound('Message not found');
  }

  private log(tx: Tx, ctx: RequestContext, action: string, targetId: string, details: object) {
    return this.audit.write(tx, actorOf(ctx), {
      action,
      targetType: 'greeting',
      targetId,
      details: details as Record<string, unknown>,
    });
  }
}
