import { HttpException, Inject, Injectable } from '@nestjs/common';
import {
  PanelCode,
  type AudienceCriteria,
  type ExecutionMode,
  type ExecutionPolicyUpdate,
  type SendingNextBatch,
  type SendingPlanStart,
  type SendingPlanView,
  type SendingResult,
} from '@s360/contracts';
import { executionPolicies, invitationBatches, projects, quotaCells, withTenant, type Db, type Tx } from '@s360/db';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { AudienceService } from '../audience/audience.service.js';
import { cellStates, MARKET_CELL } from '../audience/quotas.js';
import { actorOf, AuditService } from '../audit/audit.service.js';
import { AUTOPILOT_DEFAULTS, AutopilotService } from '../autopilot/autopilot.service.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { DB } from '../db/db.module.js';
import { batchView, ExecutionService, REASON_TEXT, type Policy } from '../execution/execution.service.js';
import { dispatchAllowed } from '../ingestion/lifecycle.js';
import { fieldEnd } from '../ingestion/launch.js';
import { memberTitleOf } from '../ingestion/topic.js';
import { forecast } from '../intelligence/forecast.js';
import { IntelligenceService } from '../intelligence/intelligence.service.js';
import { QuickService } from '../quick/quick.service.js';
import { daysAt, MAX_BATCH, planCells, suggestedDays, type PlanInput } from './plan.js';

/**
 * Offered to the person with the plan and saved only when they press Start; Mode and limits changes each of them.
 * Sizes are never fixed here: they come from the project.
 */
const OFFERED = {
  quietStartHour: 21,
  quietEndHour: 9,
  quietHoursBy: 'country' as const,
  reminderOffsetsHours: [24, 72],
  linkValidDays: 7,
  escalateRefusalPercent: 30,
};
/** Automatic looks every hour (Autopilot sizes each wave); semi-automatic proposes one batch a day. */
const REVIEW: Record<ExecutionMode, number> = { manual: 1440, semi_auto: 1440, auto: 60 };
const OPEN = ['proposed', 'approved', 'sending'];
const where = (c: { countryCode: string; name: string; isMarketCell: boolean }) =>
  c.isMarketCell ? c.countryCode : `${c.countryCode} · ${c.name}`;

/**
 * The step after Launch. It works out how many people to invite and in which batches, and a person confirms it with
 * the survey name and points. Everything goes through the same policy, holds, batches and checks as before.
 */
@Injectable()
export class SendingService {
  /** Project id to when people were last picked for it. */
  private readonly triedAt = new Map<string, number>();

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly exec: ExecutionService,
    private readonly audience: AudienceService,
    private readonly autopilot: AutopilotService,
    private readonly intelligence: IntelligenceService,
    private readonly quick: QuickService,
    private readonly audit: AuditService,
  ) {}

  private async work(tx: Tx, id: string, o: { days?: number; way?: ExecutionMode } = {}) {
    const now = new Date();
    const [p] = await tx.select().from(projects).where(eq(projects.id, id));
    if (!p) throw problem.notFound('No such project');
    const policy = await this.exec.policyOf(tx, id);
    const halt = await this.exec.halted(tx);
    const ms = (await this.audience.marketsOf(tx, id)).filter((m) => m.sourceStatus !== 'REMOVED');
    const mine = new Set(ms.filter((m) => m.vendorLinkId).map((m) => m.countryCode));
    const cells = (await cellStates(tx, id, ms, now)).filter(
      (c) => !c.removed && c.isOpen && c.criteria && mine.has(c.countryCode),
    );
    const panels = policy
      ? (policy.allowedPanels as string[])
      : [
          ...new Set(
            cells.flatMap((c) => (c.criteria as AudienceCriteria).panels ?? ([...PanelCode.options] as string[])),
          ),
        ];
    const base = await this.intelligence.inputs(tx, p, now);
    const { value: assumptions } = await this.intelligence.assumptionsTx(tx);
    const fc = new Map(
      ms.map((m) => [m.countryCode, forecast({ ...base, briefIrPercent: m.irPercent, assumptions })] as const),
    );
    const inputs: PlanInput[] = [];
    const progress = await this.exec.progressOf(tx, id, cells, now);
    const free = await this.exec.availableIn(tx, id, cells, { allowedPanels: panels }, now);
    for (const c of cells) {
      const prog = progress.get(c.id)!;
      inputs.push({
        id: c.id,
        countryCode: c.countryCode,
        name: c.name,
        isMarketCell: c.sourceCellId === MARKET_CELL,
        group: c.groupName,
        // Before Launch or an order sets a target, the cell's share of Samp360 DIY's target in the country.
        target: c.allocationTarget ? prog.target : c.allocation,
        completes: prog.own,
        sent: prog.sent,
        outstanding: prog.outstanding,
        rate: fc.get(c.countryCode)!.completesPerInvite.value,
        ready: free.get(c.id) ?? 0,
        held: c.held,
        cap: c.inviteCap ?? Infinity,
      });
    }
    const way = o.way ?? (policy?.mode as ExecutionMode | undefined) ?? null;
    const days = o.days ?? (policy ? daysAt(inputs, policy.batchSize) : suggestedDays(base.daysLeft));
    const plan = planCells(
      inputs,
      days,
      o.days || !policy ? MAX_BATCH : policy.batchSize,
      way !== null && way !== 'manual',
    );
    const end = fieldEnd(p);
    const stopped = halt.halted
      ? `The emergency stop is on: ${halt.reason ?? 'no reason given'}`
      : p.qaMode === 'synthetic_qa_only'
        ? REASON_TEXT.qa_mode_synthetic_only!
        : !dispatchAllowed(p)
          ? 'The project is not live.'
          : end && end <= now
            ? REASON_TEXT.deadline_passed!
            : null;
    return { p, policy, ms, plan, inputs, days, way, panels, base, fc, stopped };
  }

  async view(
    ctx: RequestContext,
    id: string,
    o: { days?: number; way?: ExecutionMode } = {},
  ): Promise<SendingPlanView> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const w = await this.work(tx, id, o);
      const sum = (f: (c: (typeof w.plan)[number]) => number) => w.plan.reduce((a, c) => a + f(c), 0);
      const need = sum((c) => c.need);
      // What the plan's invitations bring in over all countries, not one country's rate.
      const brought = w.inputs.reduce((a, c, i) => a + w.plan[i]!.need * c.rate, 0);
      const rate = need ? brought / need : (w.inputs[0]?.rate ?? 0);
      const lois = w.ms.flatMap((m) => (m.vendorLinkId && m.loiMinutes ? [m.loiMinutes] : []));
      return {
        stopped: w.stopped,
        way: (w.policy?.mode as ExecutionMode | undefined) ?? null,
        needsReview: w.policy?.escalatedAt
          ? (REASON_TEXT[w.policy.escalationReason ?? ''] ?? w.policy.escalationReason ?? 'Something looked wrong')
          : null,
        memberTitle: w.policy?.memberTitle ?? memberTitleOf(w.p.name),
        memberPoints: w.policy?.memberPoints ?? null,
        loiMinutes: lois.length ? Math.max(...lois) : null,
        days: w.days,
        daysLeft: w.base.daysLeft,
        need,
        next: sum((c) => c.next),
        target: w.ms.reduce((a, m) => a + (m.vendorLinkId ? (m.vendorTarget ?? m.targetCompletes) : 0), 0),
        completes: w.base.counts.complete,
        sent: w.base.counts.sent,
        per100: Math.round(rate * 1000) / 10,
        estimated: [...w.fc.values()].some((f) => f.assumptionsUsed.length > 0),
        dailyMax: o.days || !w.policy ? this.dailyMax(w.plan) : w.policy.dailyMax,
        limits: {
          quietStartHour: w.policy?.quietStartHour ?? OFFERED.quietStartHour,
          quietEndHour: w.policy?.quietEndHour ?? OFFERED.quietEndHour,
          quietHoursBy: (w.policy?.quietHoursBy as 'project' | 'country' | undefined) ?? OFFERED.quietHoursBy,
          timezone: w.policy?.timezone ?? null,
          reminderOffsetsHours:
            (w.policy?.reminderOffsetsHours as number[] | undefined) ?? OFFERED.reminderOffsetsHours,
          linkValidDays: w.policy?.linkValidDays ?? OFFERED.linkValidDays,
          allowedPanels: w.panels,
        },
        cells: w.plan,
      };
    });
  }

  /** Room for two batches a day, so one extra batch on a slow day is not refused. */
  private dailyMax(plan: { next: number }[]) {
    return Math.max(1, 2 * plan.reduce((a, c) => a + c.next, 0));
  }

  private check(w: { stopped: string | null; plan: { need: number }[] }) {
    if (w.stopped) throw problem.conflict('cannot_send', w.stopped);
    if (!w.plan.some((c) => c.need > 0))
      throw problem.conflict('nothing_needed', 'Nothing more is needed: every quota has enough invitations out');
  }

  /** Saves the confirmed plan as the project's mode and limits, then sends the first batch or hands over. */
  async start(ctx: RequestContext, id: string, body: SendingPlanStart): Promise<SendingResult> {
    if (body.way === 'manual' && !ctx.permissions.includes('invitations.dispatch'))
      throw problem.forbidden('permission_denied', 'Sending a batch needs the invitations.dispatch permission');
    const w = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const w = await this.work(tx, id, { days: body.days, way: body.way });
      this.check(w);
      await this.exec.writePolicy(tx, ctx, id, this.policyFor(w.policy, w.plan, w.panels, body));
      return w;
    });
    const ap = await this.autopilot.view(ctx, id);
    if (body.way === 'auto' || ap.settings.enabled) {
      const { pace, maxWaveSize, excludeQualityFailPercent, autoReinvite, reinviteAfterHours } = {
        ...AUTOPILOT_DEFAULTS,
        ...ap.settings,
      };
      await this.autopilot.update(ctx, id, {
        enabled: body.way === 'auto',
        pace: pace as 'even' | 'front_loaded',
        maxWaveSize,
        excludeQualityFailPercent,
        autoReinvite,
        reinviteAfterHours,
        behindAlertPercent: ap.settings.behindAlertPercent,
        pauseQualityPercent: ap.settings.pauseQualityPercent,
        reason: 'Sending plan',
      });
    }
    const held = await this.hold(ctx, id, w.plan, body.raiseLimits);
    if (body.way !== 'manual') return { held: held.held, notes: held.notes, sent: 0, refused: 0 };
    return this.send(ctx, id, w.plan, held);
  }

  /** Manual way, after the first batch: works the plan out again from what came in, and sends the next batch. */
  async next(ctx: RequestContext, id: string, body: SendingNextBatch): Promise<SendingResult> {
    const w = await withTenant(this.db, ctx.tenantId, (tx) => this.work(tx, id));
    if (!w.policy) throw problem.conflict('no_policy', 'Confirm the sending plan first');
    if (w.policy.mode !== 'manual')
      throw problem.conflict(
        'not_manual',
        'Samp360 DIY makes the batches of this project; change the plan to send yourself',
      );
    this.check(w);
    return this.send(ctx, id, w.plan, await this.hold(ctx, id, w.plan, body.raiseLimits));
  }

  /**
   * Projects that send by themselves (Automatic, or batches someone approves) always have people ready for their next
   * batch. Tried again after half an hour when MADP had nobody more.
   */
  async topUp(tenantId: string) {
    const now = Date.now();
    const rows = await withTenant(this.db, tenantId, (tx) =>
      tx
        .select({ id: projects.id })
        .from(executionPolicies)
        .innerJoin(projects, eq(projects.id, executionPolicies.projectId))
        .where(
          and(
            eq(projects.lifecycle, 'live'),
            inArray(executionPolicies.mode, ['semi_auto', 'auto']),
            isNull(executionPolicies.escalatedAt),
          ),
        ),
    );
    for (const { id } of rows) {
      if ((this.triedAt.get(id) ?? 0) > now - 30 * 60_000) continue;
      const w = await withTenant(this.db, tenantId, (tx) => this.work(tx, id));
      const short = w.plan.filter((c) => c.ready < c.next);
      if (w.stopped || !short.length) continue;
      this.triedAt.set(id, now);
      const ctx = {
        tenantId,
        userId: null as unknown as string,
        email: 'system',
        permissions: ['audience.select', 'allocation.manage'],
        correlationId: `top-up-${now}`,
      } as unknown as RequestContext;
      await this.hold(ctx, id, short, true);
    }
  }

  private policyFor(
    prev: Policy | null,
    plan: { next: number }[],
    panels: string[],
    body: SendingPlanStart,
  ): ExecutionPolicyUpdate {
    return {
      mode: body.way,
      batchSize: Math.max(1, ...plan.map((c) => c.next)),
      dailyMax: this.dailyMax(plan),
      reviewIntervalMinutes: prev?.mode === body.way ? prev.reviewIntervalMinutes : REVIEW[body.way],
      quietStartHour: prev?.quietStartHour ?? OFFERED.quietStartHour,
      quietEndHour: prev?.quietEndHour ?? OFFERED.quietEndHour,
      timezone: prev?.timezone ?? body.timezone,
      reminderOffsetsHours: (prev?.reminderOffsetsHours as number[] | undefined) ?? OFFERED.reminderOffsetsHours,
      allowedPanels: panels as PanelCode[],
      linkValidDays: prev?.linkValidDays ?? OFFERED.linkValidDays,
      escalateRefusalPercent: prev?.escalateRefusalPercent ?? OFFERED.escalateRefusalPercent,
      speederPercent: prev?.speederPercent ?? null,
      deliveryChannel: (prev?.deliveryChannel as 'email' | 'sms' | undefined) ?? 'email',
      dripSize: prev?.dripSize ?? null,
      dripEveryMinutes: prev?.dripEveryMinutes ?? null,
      quietHoursBy: (prev?.quietHoursBy as 'project' | 'country' | undefined) ?? OFFERED.quietHoursBy,
      marketTimezones: (prev?.marketTimezones as Record<string, string> | undefined) ?? {},
      memberTitle: body.memberTitle,
      memberPoints: body.memberPoints,
      reason: 'Sending plan',
    };
  }

  /** Holds the people the plan still needs. A limit goes up only when the person agreed to it. */
  private async hold(ctx: RequestContext, id: string, plan: SendingPlanView['cells'], raise: boolean) {
    const want = plan.filter((c) => c.toHold > 0);
    if (!want.length || !ctx.permissions.includes('audience.select'))
      return { held: 0, notes: [], empty: new Set<string>() };
    const up = want.filter((c) => c.raiseLimitTo !== null);
    if (raise && up.length) {
      if (!ctx.permissions.includes('allocation.manage'))
        throw problem.forbidden('permission_denied', 'Raising the limit needs the allocation.manage permission');
      await withTenant(this.db, ctx.tenantId, async (tx) => {
        for (const c of up)
          await tx
            .update(quotaCells)
            .set({ inviteCap: c.raiseLimitTo!, updatedAt: new Date() })
            .where(eq(quotaCells.id, c.id));
        await this.audit.write(tx, actorOf(ctx), {
          action: 'allocation.updated',
          targetType: 'project',
          targetId: id,
          details: { caps: Object.fromEntries(up.map((c) => [c.id, c.raiseLimitTo])), via: 'sending_plan' },
        });
      });
    }
    const r = await this.quick.holdMore(ctx, id, new Map(want.map((c) => [c.id, c.toHold])));
    const by = new Map(plan.map((c) => [c.id, c]));
    return {
      held: r.held,
      notes: r.problems.map((x) => ({ cell: where(by.get(x.id)!), detail: x.detail })),
      // Nobody was there before either: a batch would only be stopped.
      empty: new Set(r.problems.filter((x) => by.get(x.id)!.ready === 0).map((x) => x.id)),
    };
  }

  /** One batch per quota, each through ExecutionService and all its checks. */
  private async send(
    ctx: RequestContext,
    id: string,
    plan: SendingPlanView['cells'],
    before: { held: number; notes: SendingResult['notes']; empty: Set<string> },
  ): Promise<SendingResult> {
    const out: SendingResult = { held: before.held, sent: 0, refused: 0, notes: [...before.notes] };
    const busy = await withTenant(this.db, ctx.tenantId, (tx) =>
      tx
        .select({ cellId: invitationBatches.cellId })
        .from(invitationBatches)
        .where(and(eq(invitationBatches.projectId, id), inArray(invitationBatches.status, OPEN))),
    );
    for (const c of plan.filter((c) => c.next > 0 && !before.empty.has(c.id))) {
      if (busy.some((b) => b.cellId === c.id)) {
        out.notes.push({ cell: where(c), detail: 'A batch is already on its way here, so no second one was made' });
        continue;
      }
      try {
        const b = batchView(
          await this.exec.createBatch(ctx, id, { cellId: c.id, size: c.next, reason: 'Sending plan' }),
        );
        out.sent += b.sent;
        out.refused += b.refused;
        if (b.blockedText)
          out.notes.push({
            cell: where(c),
            detail: `${b.status === 'blocked' ? 'Stopped' : 'Waiting, goes by itself later'}: ${b.blockedText}`,
          });
      } catch (e) {
        // The batches already sent stay sent, so the rest is reported, not thrown.
        if (!(e instanceof HttpException)) throw e;
        out.notes.push({ cell: where(c), detail: (e.getResponse() as { detail?: string }).detail ?? e.message });
      }
    }
    return out;
  }
}
