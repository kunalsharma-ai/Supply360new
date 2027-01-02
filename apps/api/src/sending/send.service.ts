import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import {
  COUNTRY_TIMEZONES,
  type AudienceCriteria,
  type PanelCode,
  type Permission,
  type SendPage,
  type SendStart,
  type SendStyle,
  type SendView,
} from '@s360/contracts';
import {
  executionPolicies,
  invitationBatches,
  invitations,
  projects,
  quotaCells,
  sampleRequests,
  surveySends,
  tenants,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { AudienceService, MAX_HOLD } from '../audience/audience.service.js';
import { MARKET_CELL, split } from '../audience/quotas.js';
import { actorOf, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { DB } from '../db/db.module.js';
import { ExecutionService, REASON_TEXT, type Policy } from '../execution/execution.service.js';
import { inQuietHours, quietEndsAt, timesFor } from '../execution/policy.js';
import { fieldEnd } from '../ingestion/launch.js';
import { dispatchAllowed } from '../ingestion/lifecycle.js';
import { memberTitleOf } from '../ingestion/topic.js';

type Send = typeof surveySends.$inferSelect;
type Batch = typeof invitationBatches.$inferSelect;
interface SendCell {
  cellId: string;
  count: number;
  /** Why no more people go for this quota. */
  done?: string;
}

const MINUTE = 60_000;
const LEASE = 10 * MINUTE;
/** A press waits this long for the answer; a big send goes on in the background. */
const ANSWER_WITHIN = 2500;
/** What one scheduler pass spends on a workspace's sends, so the others get their turn. */
const PASS = 20_000;
const OPEN = ['approved', 'sending'];

/** What a new project sends by until someone changes it under Automation. */
const DEFAULTS = {
  quietStartHour: 21,
  quietEndHour: 9,
  quietHoursBy: 'country' as const,
  reminderOffsetsHours: [24, 72],
  linkValidDays: 7,
  escalateRefusalPercent: 30,
};
const cellName = (c: { countryCode: string; name: string; sourceCellId: string }) =>
  c.sourceCellId === MARKET_CELL ? c.countryCode : `${c.countryCode} · ${c.name}`;
/** What a batch still counts for: its whole size until it is over, then what it really sent. */
const counts = (b: Pick<Batch, 'status' | 'size' | 'sent'>) => (OPEN.includes(b.status) ? b.size : b.sent);

/**
 * Sending a survey in one press: a person says how many people of each quota get it, for how many points, and whether
 * they all go now, a few first, or in waves. People are picked at MADP right before each batch of up to 5,000. Every
 * batch goes through ExecutionService, so the emergency stop, consent, field dates, quotas and "never twice" hold here
 * as everywhere.
 */
@Injectable()
export class SendService {
  private readonly log = new Logger('SendService');

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly exec: ExecutionService,
    private readonly audience: AudienceService,
    private readonly audit: AuditService,
  ) {}

  private async project(tx: Tx, id: string, lock = false) {
    const q = tx.select().from(projects).where(eq(projects.id, id));
    const [p] = lock ? await q.for('update') : await q;
    if (!p) throw problem.notFound('No such project');
    return p;
  }

  /** The newest open SampTrek order that is on the project, with how it wants to be launched. */
  private async orderOf(tx: Tx, projectId: string) {
    const [r] = await tx
      .select()
      .from(sampleRequests)
      .where(and(eq(sampleRequests.projectId, projectId), eq(sampleRequests.sourceStatus, 'OPEN')))
      .orderBy(desc(sampleRequests.receivedAt))
      .limit(1);
    if (!r) return null;
    const plan = r.plan as { markets: { completes: number }[] }[];
    const sum = (w: typeof plan) => w.reduce((a, x) => a + x.markets.reduce((b, m) => b + m.completes, 0), 0);
    const all = sum(plan);
    if (!all) return null;
    const style: SendStyle = r.launchType === 'soft' ? 'soft' : r.launchType === 'batch' ? 'batches' : 'full';
    // Waves already on the project; before the first is, the one that goes on it with Launch.
    return { code: r.code, style, completes: all, released: sum(plan.slice(0, Math.max(1, r.applied))) };
  }

  private async stopped(tx: Tx, p: typeof projects.$inferSelect, now: Date) {
    const halt = await this.exec.halted(tx);
    const end = fieldEnd(p);
    if (halt.halted) return `The emergency stop is on: ${halt.reason ?? 'no reason given'}`;
    if (p.qaMode === 'synthetic_qa_only') return REASON_TEXT.qa_mode_synthetic_only!;
    if (!dispatchAllowed(p)) return 'The project is not live.';
    return end && end <= now ? REASON_TEXT.deadline_passed! : null;
  }

  async page(ctx: RequestContext, id: string): Promise<SendPage> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const now = new Date();
      const p = await this.project(tx, id);
      const policy = await this.exec.policyOf(tx, id);
      const ms = (await this.audience.marketsOf(tx, id)).filter((m) => m.vendorLinkId && m.sourceStatus !== 'REMOVED');
      const [n] = await tx
        .select({
          sent: count(invitations.sentAt),
          clicked: count(invitations.clickedAt),
          completes: sql<number>`(count(*) filter (where ${invitations.outcome} = 'complete'))::int`,
        })
        .from(invitations)
        .where(eq(invitations.projectId, id));
      const lois = ms.flatMap((m) => (m.loiMinutes ? [m.loiMinutes] : []));
      const times = (policy ?? { ...DEFAULTS, timezone: 'UTC' }) as Parameters<typeof timesFor>[0];
      const sends = await tx
        .select()
        .from(surveySends)
        .where(eq(surveySends.projectId, id))
        .orderBy(desc(surveySends.createdAt))
        .limit(20);
      return {
        stopped: await this.stopped(tx, p, now),
        automatic: !!policy && policy.mode !== 'manual',
        memberTitle: policy?.memberTitle ?? memberTitleOf(p.name),
        memberPoints: policy?.memberPoints ?? null,
        loiMinutes: lois.length ? Math.max(...lois) : null,
        target: ms.reduce((a, m) => a + (m.vendorTarget ?? m.targetCompletes), 0),
        completes: n!.completes,
        sent: n!.sent,
        clicked: n!.clicked,
        order: await this.orderOf(tx, id),
        night: [...new Set(ms.map((m) => m.countryCode))].flatMap((cc) => {
          const t = timesFor(times, cc, COUNTRY_TIMEZONES);
          return inQuietHours(t, now) ? [{ countryCode: cc, opensAt: quietEndsAt(t, now).toISOString() }] : [];
        }),
        sends: await this.views(tx, id, sends),
      };
    });
  }

  private async views(tx: Tx, projectId: string, sends: Send[]): Promise<SendView[]> {
    if (!sends.length) return [];
    const batches = await tx
      .select()
      .from(invitationBatches)
      .where(
        inArray(
          invitationBatches.sendId,
          sends.map((s) => s.id),
        ),
      );
    const cells = new Map(
      (await tx.select().from(quotaCells).where(eq(quotaCells.projectId, projectId))).map((c) => [c.id, c]),
    );
    return sends.map((s) => {
      const mine = batches.filter((b) => b.sendId === s.id);
      const open = mine.find((b) => OPEN.includes(b.status) && b.blockedReason);
      return {
        id: s.id,
        style: s.style as SendStyle,
        status: s.status as SendView['status'],
        total: s.total,
        sent: mine.reduce((a, b) => a + b.sent, 0),
        nextAt: s.status === 'running' ? (s.nextAt?.toISOString() ?? null) : null,
        waveSize: s.waveSize,
        everyMinutes: s.everyMinutes,
        memberPoints: s.memberPoints,
        bySource: s.bySource,
        waiting:
          s.status !== 'running'
            ? null
            : open
              ? (REASON_TEXT[open.blockedReason!] ?? open.blockedReason)
              : s.error
                ? REASON_TEXT.madp_unavailable!
                : null,
        notes: (s.cells as SendCell[]).flatMap((c) => {
          const cell = cells.get(c.cellId);
          return c.done && cell ? [{ cell: cellName(cell), detail: c.done }] : [];
        }),
        createdAt: s.createdAt.toISOString(),
      };
    });
  }

  async start(ctx: RequestContext, id: string, body: SendStart): Promise<SendPage> {
    const need: Permission[] = ['invitations.dispatch', 'audience.select'];
    const lacking = need.filter((x) => !ctx.permissions.includes(x));
    if (lacking.length) throw problem.forbidden('permission_denied', `Sending needs ${lacking.join(' and ')}`);
    const sendId = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const now = new Date();
      const p = await this.project(tx, id, true);
      const why = await this.stopped(tx, p, now);
      if (why) throw problem.conflict('cannot_send', why);
      const [going] = await tx
        .select()
        .from(surveySends)
        .where(and(eq(surveySends.projectId, id), inArray(surveySends.status, ['running', 'waiting'])));
      if (going?.status === 'running')
        throw problem.conflict('already_sending', 'A send is still going. Let it finish, or stop it first.');
      if (going) await this.finish(tx, going.id, 'stopped');
      const cells = await tx.select().from(quotaCells).where(eq(quotaCells.projectId, id));
      const chosen = body.cells.map((x) => {
        const c = cells.find((y) => y.id === x.id);
        if (!c) throw problem.badRequest('unknown_cell', 'No such quota in this project');
        if (c.removed || !c.isOpen) throw problem.conflict('cell_closed', `${cellName(c)} is closed at the source`);
        if (!c.criteria) throw problem.conflict('cell_unmapped', `Choose the audience of ${cellName(c)} first`);
        return c;
      });
      await this.savePolicy(tx, ctx, id, body, chosen);
      // A limit on people someone set earlier would only get in the way of the number typed now.
      await tx
        .update(quotaCells)
        .set({ inviteCap: null, updatedAt: now })
        .where(
          and(
            inArray(
              quotaCells.id,
              chosen.map((c) => c.id),
            ),
            isNotNull(quotaCells.inviteCap),
          ),
        );
      const total = body.cells.reduce((a, c) => a + c.count, 0);
      const order = body.bySource ? await this.orderOf(tx, id) : null;
      if (body.bySource && (!order || order.style === 'full'))
        throw problem.conflict('no_order', 'The source has no soft launch or batches for this project');
      const released = order
        ? Math.max(1, Math.round((total * order.released) / order.completes))
        : body.style === 'soft'
          ? body.first!
          : body.style === 'batches'
            ? body.waveSize!
            : total;
      const [s] = await tx
        .insert(surveySends)
        .values({
          tenantId: ctx.tenantId,
          projectId: id,
          style: order?.style ?? body.style,
          cells: body.cells.map((c): SendCell => ({ cellId: c.id, count: c.count })),
          total,
          released: Math.min(total, released),
          bySource: !!order,
          waveSize: !order && body.style === 'batches' ? body.waveSize! : null,
          everyMinutes: !order && body.style === 'batches' ? body.everyMinutes! : null,
          anyHour: body.anyHour,
          memberPoints: body.memberPoints,
          status: 'running',
          createdBy: ctx.userId,
        })
        .returning({ id: surveySends.id });
      await this.audit.write(tx, actorOf(ctx), {
        action: 'invitations.send_started',
        targetType: 'project',
        targetId: id,
        details: { ...body, sendId: s!.id, total },
      });
      return s!.id;
    });
    await this.kick(ctx, sendId);
    return this.page(ctx, id);
  }

  /** The name, points and panels of the send. The rest stays as Automation has it, or starts with the usual values. */
  private async savePolicy(
    tx: Tx,
    ctx: RequestContext,
    id: string,
    body: SendStart,
    cells: (typeof quotaCells.$inferSelect)[],
  ) {
    const prev: Policy | null = await this.exec.policyOf(tx, id);
    const panels = new Set([
      ...((prev?.allowedPanels as PanelCode[] | undefined) ?? []),
      ...cells.flatMap((c) => (c.criteria as AudienceCriteria).panels ?? []),
    ]);
    await this.exec.writePolicy(
      tx,
      // Saving the same mode again is not turning Automatic on, so it needs no approval right.
      prev?.mode === 'auto' ? { ...ctx, permissions: [...ctx.permissions, 'execution.approve'] } : ctx,
      id,
      {
        mode: (prev?.mode as 'manual' | 'semi_auto' | 'auto' | undefined) ?? 'manual',
        batchSize: prev?.batchSize ?? MAX_HOLD,
        dailyMax: prev?.dailyMax ?? 1_000_000,
        reviewIntervalMinutes: prev?.reviewIntervalMinutes ?? 1440,
        quietStartHour: prev?.quietStartHour ?? DEFAULTS.quietStartHour,
        quietEndHour: prev?.quietEndHour ?? DEFAULTS.quietEndHour,
        quietHoursBy: (prev?.quietHoursBy as 'project' | 'country' | undefined) ?? DEFAULTS.quietHoursBy,
        timezone: prev?.timezone ?? body.timezone,
        marketTimezones: (prev?.marketTimezones as Record<string, string> | undefined) ?? {},
        reminderOffsetsHours: (prev?.reminderOffsetsHours as number[] | undefined) ?? DEFAULTS.reminderOffsetsHours,
        linkValidDays: prev?.linkValidDays ?? DEFAULTS.linkValidDays,
        escalateRefusalPercent: prev?.escalateRefusalPercent ?? DEFAULTS.escalateRefusalPercent,
        speederPercent: prev?.speederPercent ?? null,
        deliveryChannel: (prev?.deliveryChannel as 'email' | 'sms' | undefined) ?? 'email',
        dripSize: prev?.dripSize ?? null,
        dripEveryMinutes: prev?.dripEveryMinutes ?? null,
        allowedPanels: [...panels],
        memberTitle: body.memberTitle,
        memberPoints: body.memberPoints,
        reason: 'Send',
      },
    );
    // Automation that stopped itself stays stopped until someone looks at it under Automation.
    if (prev?.escalatedAt)
      await tx
        .update(executionPolicies)
        .set({ escalatedAt: prev.escalatedAt, escalationReason: prev.escalationReason })
        .where(eq(executionPolicies.projectId, id));
  }

  private async one(tx: Tx, projectId: string, sendId: string) {
    await this.project(tx, projectId, true);
    const [s] = await tx
      .select()
      .from(surveySends)
      .where(and(eq(surveySends.id, sendId), eq(surveySends.projectId, projectId)));
    if (!s) throw problem.notFound('No such send');
    return s;
  }

  /** The soft launch went well (or the waves are too slow): everyone left goes now. */
  async rest(ctx: RequestContext, id: string, sendId: string): Promise<SendPage> {
    await withTenant(this.db, ctx.tenantId, async (tx) => {
      const s = await this.one(tx, id, sendId);
      if (s.status !== 'running' && s.status !== 'waiting')
        throw problem.conflict('send_over', 'This send is over. Start a new one.');
      await tx
        .update(surveySends)
        .set({ status: 'running', released: s.total, nextAt: null, bySource: false })
        .where(eq(surveySends.id, s.id));
      await this.audit.write(tx, actorOf(ctx), {
        action: 'invitations.send_rest',
        targetType: 'project',
        targetId: id,
        details: { sendId, total: s.total, releasedBefore: s.released },
      });
    });
    await this.kick(ctx, sendId);
    return this.page(ctx, id);
  }

  /** Nothing more goes from this send. Who has the survey keeps it. */
  async stop(ctx: RequestContext, id: string, sendId: string): Promise<SendPage> {
    await withTenant(this.db, ctx.tenantId, async (tx) => {
      const s = await this.one(tx, id, sendId);
      if (s.status === 'done' || s.status === 'stopped') return;
      await this.finish(tx, s.id, 'stopped');
      await this.audience.letGo(tx, actorOf(ctx), id);
      await this.audit.write(tx, actorOf(ctx), {
        action: 'invitations.send_stopped',
        targetType: 'project',
        targetId: id,
        details: { sendId },
      });
    });
    return this.page(ctx, id);
  }

  private async finish(tx: Tx, sendId: string, status: 'done' | 'stopped') {
    const now = new Date();
    await tx
      .update(surveySends)
      .set({ status, nextAt: null, error: null, finishedAt: now })
      .where(eq(surveySends.id, sendId));
    if (status === 'stopped')
      await tx
        .update(invitationBatches)
        .set({ status: 'cancelled', reason: 'Stopped by a person', finishedAt: now })
        .where(and(eq(invitationBatches.sendId, sendId), eq(invitationBatches.status, 'approved')));
  }

  // ─── The worker ───

  /** Starts right away in the background; small sends are finished before the person gets an answer. */
  private async kick(ctx: RequestContext, sendId: string) {
    const work = this.advance(ctx, sendId, LEASE).catch((e: Error) => this.log.error(`send ${sendId}: ${e.message}`));
    let t: NodeJS.Timeout;
    await Promise.race([work, new Promise((r) => (t = setTimeout(r, ANSWER_WITHIN)))]);
    clearTimeout(t!);
  }

  /** Each scheduler pass: waves that are due, batches whose people were not all picked yet, parts the client released. */
  async tick(tenantId: string) {
    const until = Date.now() + PASS;
    const due = await withTenant(this.db, tenantId, (tx) =>
      tx
        .select({ id: surveySends.id })
        .from(surveySends)
        .where(
          or(
            and(eq(surveySends.status, 'running'), or(isNull(surveySends.nextAt), lt(surveySends.nextAt, new Date()))),
            and(eq(surveySends.status, 'waiting'), eq(surveySends.bySource, true)),
          ),
        )
        .orderBy(asc(surveySends.createdAt)),
    );
    if (!due.length) return 0;
    const ctx = await this.system(tenantId);
    for (const s of due) {
      const left = until - Date.now();
      if (left <= 0) break;
      await this.advance(ctx, s.id, left).catch((e: Error) => this.log.error(`send ${s.id}: ${e.message}`));
    }
    return due.length;
  }

  private async system(tenantId: string): Promise<RequestContext> {
    const [t] = await this.db.select().from(tenants).where(eq(tenants.id, tenantId));
    return {
      tenantId,
      tenantSlug: t!.slug,
      tenantName: t!.name,
      userId: null as unknown as string,
      email: 'system',
      name: 'Samp360 DIY',
      roles: [],
      permissions: ['audience.select', 'invitations.dispatch'],
      featuresOff: [],
      sessionId: 'system',
      correlationId: `send-${Date.now()}`,
    };
  }

  private async advance(ctx: RequestContext, sendId: string, budget: number) {
    const until = Date.now() + budget;
    const run = <T>(f: (tx: Tx) => Promise<T>) => withTenant(this.db, ctx.tenantId, f);
    const lease = (first: boolean) =>
      run(async (tx) => {
        const free = or(isNull(surveySends.leaseUntil), lt(surveySends.leaseUntil, new Date()));
        const [s] = await tx
          .update(surveySends)
          .set({ leaseUntil: new Date(Date.now() + LEASE) })
          .where(
            and(
              eq(surveySends.id, sendId),
              inArray(surveySends.status, ['running', 'waiting']),
              ...(first ? [free] : []),
            ),
          )
          .returning();
        return s ?? null;
      });
    let s = await lease(true);
    if (!s) return;
    try {
      while (s && Date.now() < until && (await this.step(ctx, s))) s = await lease(false);
    } finally {
      await run((tx) => tx.update(surveySends).set({ leaseUntil: null }).where(eq(surveySends.id, sendId)));
    }
  }

  /** One move of a send: at most one batch. True when there is more to do right now. */
  private async step(ctx: RequestContext, s: Send): Promise<boolean> {
    const run = <T>(f: (tx: Tx) => Promise<T>) => withTenant(this.db, ctx.tenantId, f);
    const now = new Date();
    const cells = s.cells as SendCell[];
    const batches = await run((tx) =>
      tx
        .select()
        .from(invitationBatches)
        .where(eq(invitationBatches.sendId, s.id))
        .orderBy(asc(invitationBatches.createdAt)),
    );

    if (s.bySource) {
      const order = await run((tx) => this.orderOf(tx, s.projectId));
      const free = order ? Math.min(s.total, Math.round((s.total * order.released) / order.completes)) : s.released;
      if (free > s.released) {
        await run((tx) =>
          tx.update(surveySends).set({ released: free, status: 'running' }).where(eq(surveySends.id, s.id)),
        );
        return true;
      }
    }
    if (s.status === 'waiting') return false;

    const over = new Map<string, string>();
    for (const b of batches)
      if (b.status === 'blocked')
        over.set(b.cellId, REASON_TEXT[b.blockedReason ?? ''] ?? b.blockedReason ?? 'Stopped');
    const allowed = split(
      s.released,
      cells.map((c) => c.count),
    );
    const todo = cells
      .map((c, i) => ({
        ...c,
        left: allowed[i]! - batches.filter((b) => b.cellId === c.cellId).reduce((a, b) => a + counts(b), 0),
      }))
      .filter((c) => !c.done && c.left > 0);
    const setCell = (cellId: string, done: string) =>
      run((tx) =>
        tx
          .update(surveySends)
          .set({ cells: cells.map((c) => (c.cellId === cellId ? { ...c, done } : c)), error: null })
          .where(eq(surveySends.id, s.id)),
      );

    const waiting = batches.some((b) => OPEN.includes(b.status));
    const next = todo.find((c) => !batches.some((b) => b.cellId === c.cellId && OPEN.includes(b.status)));
    if (next) {
      const reason = over.get(next.cellId);
      if (reason) {
        await setCell(next.cellId, reason);
        return true;
      }
      const want = Math.min(MAX_HOLD, next.left);
      const ready = await run(async (tx) => {
        const [cell] = await tx.select().from(quotaCells).where(eq(quotaCells.id, next.cellId));
        return this.exec.available(tx, cell!, (await this.exec.policyOf(tx, s.projectId))!, now);
      });
      let got = 0;
      let why: string | null = null;
      if (ready < want)
        try {
          ({ held: got, why } = await this.audience.take(ctx, s.projectId, next.cellId, want - ready));
        } catch (e) {
          if (!(e instanceof HttpException)) throw e;
          const r = e.getResponse() as { code?: string; detail?: string };
          if (r.code === 'madp_unavailable') {
            await run((tx) =>
              tx
                .update(surveySends)
                .set({ error: r.detail ?? e.message })
                .where(eq(surveySends.id, s.id)),
            );
            return false; // the next scheduler pass tries again
          }
          why = r.detail ?? e.message;
        }
      const size = Math.min(want, ready + got);
      if (!size) {
        await setCell(next.cellId, why ?? 'Everyone who can be invited has it');
        return true;
      }
      const batchId = await run(async (tx) => {
        // Stopped while MADP was answering: nothing more goes.
        const [still] = await tx.select().from(surveySends).where(eq(surveySends.id, s.id)).for('update');
        if (still!.status !== 'running') return null;
        const policy = (await this.exec.policyOf(tx, s.projectId))!;
        const [b] = await tx
          .insert(invitationBatches)
          .values({
            tenantId: ctx.tenantId,
            projectId: s.projectId,
            cellId: next.cellId,
            size,
            status: 'approved',
            mode: policy.mode,
            policyVersion: policy.version,
            origin: 'person',
            approvedBy: s.createdBy,
            approvedAt: now,
            reason: 'Send',
            sendId: s.id,
            anyHour: s.anyHour,
            createdBy: s.createdBy,
          })
          .returning({ id: invitationBatches.id });
        if (still!.error) await tx.update(surveySends).set({ error: null }).where(eq(surveySends.id, s.id));
        return b!.id;
      });
      if (!batchId) return false;
      const b = await this.exec.sendBatch(ctx.tenantId, batchId, actorOf(ctx));
      // Nobody of this batch got it: say why instead of trying the same people again and again.
      if (b.status === 'sent' && !b.sent) await setCell(next.cellId, REASON_TEXT.all_refused!);
      return true;
    }
    if (waiting) return false; // the scheduler sends the batch once it may go

    const more = s.released < s.total && cells.some((c) => !c.done);
    if (!more) {
      await run((tx) => this.finish(tx, s.id, 'done'));
      return false;
    }
    if (s.style !== 'batches' || s.bySource) {
      await run((tx) => tx.update(surveySends).set({ status: 'waiting' }).where(eq(surveySends.id, s.id)));
      return false;
    }
    if (!s.nextAt) {
      const at = new Date(now.getTime() + s.everyMinutes! * MINUTE);
      await run((tx) => tx.update(surveySends).set({ nextAt: at }).where(eq(surveySends.id, s.id)));
      return false;
    }
    if (s.nextAt > now) return false;
    await run((tx) =>
      tx
        .update(surveySends)
        .set({ released: Math.min(s.total, s.released + s.waveSize!), nextAt: null })
        .where(eq(surveySends.id, s.id)),
    );
    return true;
  }
}
