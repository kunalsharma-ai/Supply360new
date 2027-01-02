import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  supplyCode,
  COUNTRY_TIMEZONES,
  SURVEY_AUDIENCES,
  type BatchCreate,
  type BatchDecision,
  type ExecutionPolicyUpdate,
  type KillSwitch,
  type SurveyAudience,
} from '@s360/contracts';
import {
  audienceSelections,
  audienceConnections,
  autopilotActions,
  autopilotSettings,
  deliveryAttempts,
  executionControls,
  executionPolicies,
  invitationBatches,
  invitations,
  madpProjectStates,
  notifications,
  projectMarkets,
  projects,
  quotaCells,
  reminderJobs,
  reservations,
  reservedRefs,
  routerEvents,
  settings,
  tenants,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { createHash } from 'node:crypto';
import { type SQL, and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import { actorOf, AuditService, type Actor } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { ENV, type Env } from '../config.js';
import { DB } from '../db/db.module.js';
import { AudienceService, type AudienceConnection } from '../audience/audience.service.js';
import {
  FixtureDelivery,
  LiveMadpDelivery,
  MAX_SEND,
  type DeliveryChannel,
  type DeliveryRequest,
  type SurveyInfo,
} from '../audience/delivery.js';
import { projectRef } from '../audience/audience.service.js';
import type { LiveMadp } from '../audience/madp/live.js';
import { AudienceError, type AudienceSource } from '../audience/madp/source.js';
import { dispatchAllowed, marketDispatchAllowed, memberState } from '../ingestion/lifecycle.js';
import { fieldEnd } from '../ingestion/launch.js';
import { batchParts, inQuietHours, isScanner, localParts, quietEndsAt, timesFor } from './policy.js';
import { memberTitleOf, revealing } from '../ingestion/topic.js';
import { TokenSigner } from './token.js';
import { activeShare, behindSchedule, completionRate, planWave, type WavePlan } from '../autopilot/pacing.js';

export type AutopilotRow = typeof autopilotSettings.$inferSelect;
const BAD_OUTCOMES = sql.raw(`('quality_fail', 'security_reject', 'duplicate')`);

export type Policy = typeof executionPolicies.$inferSelect;
export type Batch = typeof invitationBatches.$inferSelect;
type Project = typeof projects.$inferSelect;
type Cell = typeof quotaCells.$inferSelect;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** MADP takes a limited number of calls a minute; sending needs most of them. */
const TELL_PER_TICK = 20;
const OPEN_BATCH = ['proposed', 'approved', 'sending'];
/** Reasons a batch waits and is tried again by the scheduler; anything else stops it as blocked. */
const TRANSIENT = new Set([
  'halted',
  'quiet_hours',
  'daily_cap',
  'project_not_live',
  'market_not_dispatchable',
  'madp_unavailable',
  'madp_paused',
  'madp_limit',
  'madp_teen_approval',
  'madp_panel_update',
]);

export const REASON_TEXT: Record<string, string> = {
  halted: 'The emergency stop is on',
  quiet_hours: 'Quiet hours',
  daily_cap: 'The daily maximum is reached',
  project_not_live: 'The project is not live',
  market_not_dispatchable: 'The market is not live, or its entry link is not approved',
  madp_unavailable: 'MADP could not be reached',
  madp_paused: 'Sending from MADP is switched off; the batch waits and goes once it is on',
  madp_limit:
    "MADP's mail limit for today is reached for this panel (or the panel's sending is off in MADP). The rest go by themselves as the limit frees up, 24 hours after the earlier mails",
  madp_teen_approval:
    'This survey is for teens and waits for an approval in MADP (Teens & surveys); it goes after that',
  madp_panel_update: 'A panel needs its new version before teens there can get surveys; the rest went out',
  madp_rejected: 'MADP refused the request',
  project_closed: 'The project is closed',
  qa_mode_synthetic_only: 'This project is set to authorized synthetic QA only, so no human invitations go out',
  cell_closed: 'The quota cell is closed',
  deadline_passed: 'The field end date has passed',
  cell_target_reached: 'The quota cell has all the completes it needs',
  market_target_reached: "Samp360 DIY's target in this market is reached",
  no_people_held: 'Nobody is left to invite for this quota',
  delivery_unavailable: 'MADP could not deliver (its sending is off or not set up); nothing more was sent',
  policy_missing: 'The project has no execution policy',
  high_refusal: 'Too many people were refused',
  all_refused: 'MADP refused everyone in the batch (consent or contact rules)',
};

/** Why a hand-off waits or stops, as a batch or reminder reason. */
export const waitReason = (r: { retryable?: boolean; paused?: boolean; limit?: boolean; waits?: string }) =>
  r.waits ??
  (r.limit ? 'madp_limit' : r.paused ? 'madp_paused' : r.retryable ? 'madp_unavailable' : 'delivery_unavailable');

export const consentKey = (i: { ref: string; audience: string }) => `${i.audience}|${i.ref}`;
/** MADP's word, right before a message, on whether each person may still get it: asked per audience. */
export async function consentOf(src: AudienceSource, people: { ref: string; audience: string }[]) {
  const out = new Map<string, boolean>();
  for (const audience of SURVEY_AUDIENCES) {
    const refs = [...new Set(people.filter((p) => p.audience === audience).map((p) => p.ref))];
    if (!refs.length) continue;
    for (const x of (await src.consent(refs, audience)).results)
      out.set(consentKey({ ref: x.ref, audience }), x.eligible);
  }
  return out;
}

const systemActor = (tenantId: string): Actor => ({ tenantId, userId: null, email: 'system', correlationId: null });
const short = (refs: string[]) => createHash('sha256').update(refs.join(',')).digest('hex').slice(0, 16);

export interface TickResult {
  planned: number;
  batchesTried: number;
  remindersDone: number;
  clicksReported: number;
}

/**
 * Invitations, reminders, the survey router and execution modes (spec §7 and §8).
 *
 * Safety rules, each covered by an integration test:
 * - Every send rechecks the kill switch, the project and market, the cell, quiet hours, the daily maximum and
 *   MADP consent, right before it happens. A failed check never sends; it waits or stops as blocked.
 * - One invitation per MADP reference per project (unique index), whatever mode, batch or retry led to it.
 * - Every hand-off to delivery has an idempotency key, so a retry never sends twice.
 * - A click locks the invitation row and cancels its pending reminders; a reminder locks the same row before it
 *   sends, so a click and a reminder can never both win.
 * - Semi-automatic batches wait for a person with execution.approve. Automatic mode stays within the limits and
 *   escalates to a person (and stops proposing) when a batch is blocked or too much of it is refused.
 */
@Injectable()
export class ExecutionService {
  private readonly log = new Logger('Execution');
  readonly signer: TokenSigner;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly audience: AudienceService,
    private readonly audit: AuditService,
  ) {
    this.signer = new TokenSigner(env.PARTICIPATION_TOKEN_SECRET ?? env.SESSION_SECRET);
  }

  // ───────────────────────────── helpers ─────────────────────────────

  delivery(c: AudienceConnection): DeliveryChannel {
    return c.mode === 'fixture'
      ? new FixtureDelivery(c.id)
      : new LiveMadpDelivery(this.audience.sourceFor(c) as LiveMadp);
  }

  /** What MADP shows the member: the name confirmed for members (else one made from the topic), length and closing date. Never the client. */
  async surveyInfo(tx: Tx, p: Project, countryCode: string): Promise<SurveyInfo> {
    const [m] = await tx
      .select({ loi: projectMarkets.loiMinutes })
      .from(projectMarkets)
      .where(and(eq(projectMarkets.projectId, p.id), eq(projectMarkets.countryCode, countryCode)));
    return {
      projectRef: projectRef(p.id),
      name: (await this.policyOf(tx, p.id))?.memberTitle ?? memberTitleOf(p.name),
      loiMinutes: m?.loi ?? null,
      closesAt: fieldEnd(p)?.toISOString() ?? null,
    };
  }

  linkFor(tenantSlug: string, invitationId: string) {
    const base = this.env.PUBLIC_BASE_URL ?? this.env.WEB_ORIGIN;
    return `${base}/api/v1/i/${tenantSlug}/${this.signer.sign(invitationId)}`;
  }

  private async notify(
    tx: Tx,
    tenantId: string,
    kind: string,
    severity: string,
    title: string,
    body: string,
    link: string,
  ) {
    await tx.insert(notifications).values({ tenantId, userId: null, kind, severity, title, body, link });
  }

  private async lockProject(tx: Tx, id: string): Promise<Project> {
    const [p] = await tx.select().from(projects).where(eq(projects.id, id)).for('update');
    if (!p) throw problem.notFound('No such project');
    return p;
  }

  async halted(tx: Tx): Promise<{ halted: boolean; reason: string | null }> {
    const [c] = await tx.select().from(executionControls).limit(1);
    return { halted: !!c?.halted, reason: c?.reason ?? null };
  }

  async policyOf(tx: Tx, projectId: string) {
    const [p] = await tx.select().from(executionPolicies).where(eq(executionPolicies.projectId, projectId));
    return p ?? null;
  }

  async sentToday(tx: Tx, projectId: string, policy: Policy, now: Date) {
    const { midnight } = localParts(policy.timezone, now);
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(invitations)
      .where(and(eq(invitations.projectId, projectId), gte(invitations.createdAt, midnight)));
    return n;
  }

  /** People held for a cell who can still be invited, oldest hold first. */
  /**
   * People held for a cell who can still be invited, oldest hold first. With Autopilot (`rankExcludePercent` set),
   * the most responsive first instead: completes count double, clicks once, quality failures in other projects
   * cost points, and people whose past surveys failed quality at least that often (twice or more) are skipped.
   */
  private candidates(
    tx: Tx,
    cellId: string,
    projectId: string,
    panels: string[],
    now: Date,
    limit: number,
    rankExcludePercent: number | null = null,
  ) {
    const history = sql`from ${invitations} o where o.tenant_id = ${reservedRefs.tenantId} and o.ref = ${reservedRefs.ref} and o.project_id <> ${projectId}`;
    const score = sql`(select (2.0 * count(*) filter (where o.outcome = 'complete') + count(*) filter (where o.clicked_at is not null) + 1.0)
        / (count(*) filter (where o.sent_at is not null) + 2.0)
        - 3.0 * count(*) filter (where o.outcome in ${BAD_OUTCOMES}) / (count(*) filter (where o.outcome is not null) + 1.0) ${history})`;
    const excluded = sql`(select count(*) filter (where o.outcome in ${BAD_OUTCOMES}) >= 2
        and count(*) filter (where o.outcome in ${BAD_OUTCOMES}) * 100 >= ${rankExcludePercent ?? 100} * greatest(1, count(*) filter (where o.outcome is not null)) ${history})`;
    return tx
      .select({
        ref: reservedRefs.ref,
        panel: reservedRefs.panel,
        reservationId: reservedRefs.reservationId,
        externalId: reservations.externalId,
        connectionId: reservations.connectionId,
        audience: sql<SurveyAudience>`coalesce(${audienceSelections.criteria}->>'audience', 'adults')`,
      })
      .from(reservedRefs)
      .innerJoin(reservations, eq(reservations.id, reservedRefs.reservationId))
      .innerJoin(audienceSelections, eq(audienceSelections.id, reservations.selectionId))
      .where(
        and(
          eq(reservedRefs.cellId, cellId),
          gt(reservedRefs.expiresAt, now),
          inArray(reservedRefs.panel, panels.length ? panels : ['-']),
          sql`not exists (select 1 from ${invitations} where ${invitations.projectId} = ${projectId} and ${invitations.ref} = ${reservedRefs.ref})`,
          rankExcludePercent === null ? undefined : sql`not ${excluded}`,
        ),
      )
      .orderBy(...(rankExcludePercent === null ? [asc(reservedRefs.ref)] : [sql`${score} desc`, asc(reservedRefs.ref)]))
      .limit(limit);
  }

  /** The planner looks at the project at its next pass, not after the old review interval. */
  async touchReview(tx: Tx, projectId: string) {
    await tx.update(executionPolicies).set({ lastReviewAt: null }).where(eq(executionPolicies.projectId, projectId));
  }

  async autopilotOf(tx: Tx, projectId: string): Promise<AutopilotRow | null> {
    const [a] = await tx.select().from(autopilotSettings).where(eq(autopilotSettings.projectId, projectId));
    return a ?? null;
  }

  /** Cold-start completion per invitation from the tenant's forecast assumptions (Delivery forecast settings). */
  private async priorRate(tx: Tx) {
    const [row] = await tx.select().from(settings).where(eq(settings.key, 'forecast.assumptions')).limit(1);
    const v = row?.value as
      { startRatePercent: number; qualificationRatePercent: number; qualifiedToCompletePercent: number } | undefined;
    if (!v) return 0.1 * 0.5 * 0.9;
    return (v.startRatePercent / 100) * (v.qualificationRatePercent / 100) * (v.qualifiedToCompletePercent / 100);
  }

  /**
   * What each cell still needs and how it converts, read for all cells at once. A cell without a target of its own
   * goes by its whole country; `own` is always the cell's completes alone.
   */
  async progressOf(tx: Tx, projectId: string, cells: Cell[], now: Date) {
    const rows = cells.length
      ? await tx
          .select({
            cellId: invitations.cellId,
            sent: sql<number>`count(*) filter (where ${invitations.sentAt} is not null)::int`,
            completes: sql<number>`count(*) filter (where ${invitations.outcome} = 'complete')::int`,
            outstanding: sql<number>`count(*) filter (where ${invitations.sentAt} is not null and ${invitations.outcome} is null and ${invitations.expiresAt} > ${now} and ${invitations.bouncedAt} is null)::int`,
          })
          .from(invitations)
          .where(
            inArray(
              invitations.cellId,
              cells.map((c) => c.id),
            ),
          )
          .groupBy(invitations.cellId)
      : [];
    const byCell = new Map(rows.map((r) => [r.cellId, r]));
    const whole = cells.some((c) => !c.allocationTarget);
    const markets = whole ? await tx.select().from(projectMarkets).where(eq(projectMarkets.projectId, projectId)) : [];
    const perCountry = whole
      ? await tx
          .select({ cc: invitations.countryCode, n: count() })
          .from(invitations)
          .where(and(eq(invitations.projectId, projectId), eq(invitations.outcome, 'complete')))
          .groupBy(invitations.countryCode)
      : [];
    return new Map(
      cells.map((cell) => {
        const c = byCell.get(cell.id);
        const own = c?.completes ?? 0;
        let target = cell.allocationTarget ?? 0;
        let completes = own;
        if (!cell.allocationTarget) {
          // No cell cap: the market's Samp360 DIY target is what counts.
          const m = markets.find((x) => x.countryCode === cell.countryCode);
          target = m?.vendorTarget ?? m?.targetCompletes ?? 0;
          completes = perCountry.find((x) => x.cc === cell.countryCode)?.n ?? 0;
        }
        return [cell.id, { target, completes, own, sent: c?.sent ?? 0, outstanding: c?.outstanding ?? 0 }] as const;
      }),
    );
  }

  /** Autopilot's wave for one cell, inside the policy's limits. */
  async autopilotWave(
    tx: Tx,
    p: Project,
    cell: Cell,
    policy: Policy,
    ap: AutopilotRow,
    now: Date,
    available: number,
    room: number,
  ): Promise<WavePlan & { rate: number; target: number; completes: number }> {
    const prog = (await this.progressOf(tx, p.id, [cell], now)).get(cell.id)!;
    const rate = completionRate({ completes: prog.completes, sent: prog.sent, prior: await this.priorRate(tx) });
    const end = fieldEnd(p);
    const sched = behindSchedule({
      target: prog.target,
      completes: prog.completes,
      fieldStart: p.fieldStartAt,
      fieldEnd: fieldEnd(p),
      now,
    });
    const plan = planWave(
      {
        remaining: prog.target - prog.completes,
        outstanding: prog.outstanding,
        rate,
        hoursLeft: end ? (end.getTime() - now.getTime()) / HOUR : null,
        intervalMinutes: policy.reviewIntervalMinutes,
        activeShare: activeShare(policy.quietStartHour, policy.quietEndHour),
        pace: ap.pace as 'even' | 'front_loaded',
        elapsedShare: sched.elapsedShare,
      },
      { batchSize: policy.batchSize, available, room, maxWave: ap.maxWaveSize },
    );
    return { ...plan, rate, target: prog.target, completes: prog.completes };
  }

  /** People held who can be invited now, for each of a project's cells. */
  async availableIn(
    tx: Tx,
    projectId: string,
    cells: Pick<Cell, 'id'>[],
    policy: { allowedPanels: unknown },
    now: Date,
  ): Promise<Map<string, number>> {
    const panels = policy.allowedPanels as string[];
    if (!cells.length || !panels.length) return new Map();
    const rows = await tx
      .select({ cellId: reservedRefs.cellId, n: count() })
      .from(reservedRefs)
      .where(
        and(
          inArray(
            reservedRefs.cellId,
            cells.map((c) => c.id),
          ),
          gt(reservedRefs.expiresAt, now),
          inArray(reservedRefs.panel, panels),
          sql`not exists (select 1 from ${invitations} where ${invitations.projectId} = ${projectId} and ${invitations.ref} = ${reservedRefs.ref})`,
        ),
      )
      .groupBy(reservedRefs.cellId);
    return new Map(rows.map((r) => [r.cellId, r.n]));
  }

  async available(tx: Tx, cell: Cell, policy: { allowedPanels: unknown }, now: Date) {
    return (await this.availableIn(tx, cell.projectId, [cell], policy, now)).get(cell.id) ?? 0;
  }

  /** Samp360 DIY completes (one per invitation, from verified outcomes) matching a condition. */
  private async completes(tx: Tx, where: SQL): Promise<number> {
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(invitations)
      .where(and(where, eq(invitations.outcome, 'complete')));
    return n;
  }

  /**
   * The checks run right before anything is sent for a project and cell. Returns null when sending may go ahead,
   * or the reason it may not.
   */
  async gate(
    tx: Tx,
    p: Project,
    cell: Cell,
    policy: Policy | null,
    now: Date,
    anyHour = false,
  ): Promise<string | null> {
    if ((await this.halted(tx)).halted) return 'halted';
    if (!policy) return 'policy_missing';
    if (p.lifecycle === 'closed') return 'project_closed';
    // Module 26: a project set to synthetic QA only gets no human invitations at all.
    if (p.qaMode === 'synthetic_qa_only') return 'qa_mode_synthetic_only';
    if (!dispatchAllowed(p)) return 'project_not_live';
    if (cell.removed || !cell.isOpen) return 'cell_closed';
    const end = fieldEnd(p);
    if (end && end <= now) return 'deadline_passed';
    if (cell.allocationTarget && (await this.completes(tx, eq(invitations.cellId, cell.id))) >= cell.allocationTarget)
      return 'cell_target_reached';
    const [m] = await tx
      .select()
      .from(projectMarkets)
      .where(and(eq(projectMarkets.projectId, p.id), eq(projectMarkets.countryCode, cell.countryCode)));
    if (!m || !marketDispatchAllowed(p, m)) return 'market_not_dispatchable';
    const marketTarget = m.vendorTarget ?? 0;
    if (
      marketTarget > 0 &&
      (await this.completes(
        tx,
        and(eq(invitations.projectId, p.id), eq(invitations.countryCode, cell.countryCode))!,
      )) >= marketTarget
    )
      return 'market_target_reached';
    if (!anyHour && inQuietHours(timesFor(policy, cell.countryCode, COUNTRY_TIMEZONES), now)) return 'quiet_hours';
    return null;
  }

  private async connection(tx: Tx, id: string) {
    const [c] = await tx.select().from(audienceConnections).where(eq(audienceConnections.id, id));
    if (!c) throw new AudienceError('The MADP connection of this reservation is gone', false);
    return c;
  }

  // ───────────────────────────── policy and kill switch ─────────────────────────────

  async setPolicy(ctx: RequestContext, projectId: string, body: ExecutionPolicyUpdate) {
    return withTenant(this.db, ctx.tenantId, (tx) => this.writePolicy(tx, ctx, projectId, body));
  }

  /** Saves a policy inside the caller's transaction, so project setup copies can apply it with everything else. */
  async writePolicy(tx: Tx, ctx: RequestContext, projectId: string, body: ExecutionPolicyUpdate) {
    if (body.mode === 'auto' && !ctx.permissions.includes('execution.approve'))
      throw problem.forbidden('approval_required', 'Turning on automatic mode needs the execution.approve permission');
    {
      const p = await this.lockProject(tx, projectId);
      const why = body.memberTitle ? revealing(body.memberTitle, p) : null;
      if (why) throw problem.badRequest('revealing_name', why);
      const prev = await this.policyOf(tx, projectId);
      const values = {
        mode: body.mode,
        batchSize: body.batchSize,
        dailyMax: body.dailyMax,
        reviewIntervalMinutes: body.reviewIntervalMinutes,
        quietStartHour: body.quietStartHour,
        quietEndHour: body.quietEndHour,
        timezone: body.timezone,
        reminderOffsetsHours: body.reminderOffsetsHours,
        allowedPanels: body.allowedPanels,
        linkValidDays: body.linkValidDays,
        escalateRefusalPercent: body.escalateRefusalPercent,
        dripSize: body.dripSize ?? null,
        dripEveryMinutes: body.dripEveryMinutes ?? null,
        quietHoursBy: body.quietHoursBy ?? 'project',
        marketTimezones: body.marketTimezones ?? {},
        speederPercent: body.speederPercent ?? null,
        deliveryChannel: body.deliveryChannel ?? 'email',
        memberTitle: body.memberTitle === undefined ? (prev?.memberTitle ?? null) : body.memberTitle,
        memberPoints: body.memberPoints === undefined ? (prev?.memberPoints ?? null) : body.memberPoints,
        escalatedAt: null,
        escalationReason: null,
        // A saved policy is reviewed at the next scheduler pass, not after the old interval.
        lastReviewAt: null,
        version: (prev?.version ?? 0) + 1,
        updatedBy: ctx.userId,
        updatedAt: new Date(),
      };
      const [policy] = await tx
        .insert(executionPolicies)
        .values({ projectId, tenantId: ctx.tenantId, ...values })
        .onConflictDoUpdate({ target: executionPolicies.projectId, set: values })
        .returning();
      let cancelled = 0;
      if (prev && prev.mode !== body.mode) {
        // Batches the system proposed under the old mode no longer apply. Everything sent stays as it is.
        const gone = await tx
          .update(invitationBatches)
          .set({ status: 'cancelled', reason: `Mode changed to ${body.mode}`, finishedAt: new Date() })
          .where(
            and(
              eq(invitationBatches.projectId, projectId),
              eq(invitationBatches.origin, 'system'),
              inArray(invitationBatches.status, ['proposed', 'approved']),
            ),
          )
          .returning({ id: invitationBatches.id });
        cancelled = gone.length;
      }
      await this.audit.write(tx, actorOf(ctx), {
        action: prev && prev.mode !== body.mode ? 'execution.mode_changed' : 'execution.policy_updated',
        targetType: 'project',
        targetId: projectId,
        reason: body.reason,
        details: {
          from: prev ? { mode: prev.mode, version: prev.version } : null,
          to: { ...values, updatedAt: undefined },
          cancelledSystemBatches: cancelled,
          clearedEscalation: prev?.escalationReason ?? null,
        },
      });
      return { policy: policy!, cancelledSystemBatches: cancelled };
    }
  }

  async setKillSwitch(ctx: RequestContext, body: KillSwitch) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const values = { halted: body.halted, reason: body.reason, updatedBy: ctx.userId, updatedAt: new Date() };
      await tx
        .insert(executionControls)
        .values({ tenantId: ctx.tenantId, ...values })
        .onConflictDoUpdate({ target: executionControls.tenantId, set: values });
      await this.audit.write(tx, actorOf(ctx), {
        action: body.halted ? 'execution.emergency_stop' : 'execution.resumed',
        targetType: 'tenant',
        targetId: ctx.tenantId,
        reason: body.reason,
      });
      await this.notify(
        tx,
        ctx.tenantId,
        'execution.kill_switch',
        body.halted ? 'critical' : 'info',
        body.halted ? 'Emergency stop: all sending halted' : 'Sending resumed',
        `${ctx.name}: ${body.reason}`,
        '/automation',
      );
      return { halted: body.halted, reason: body.reason };
    });
  }

  // ───────────────────────────── batches ─────────────────────────────

  async createBatch(ctx: RequestContext, projectId: string, body: BatchCreate) {
    const b = await withTenant(this.db, ctx.tenantId, async (tx) => {
      await this.lockProject(tx, projectId);
      const policy = await this.policyOf(tx, projectId);
      if (!policy) throw problem.conflict('no_policy', 'Set the execution policy for this project first');
      const [cell] = await tx
        .select()
        .from(quotaCells)
        .where(and(eq(quotaCells.id, body.cellId), eq(quotaCells.projectId, projectId)));
      if (!cell) throw problem.notFound('No such quota cell');
      if (cell.removed || !cell.isOpen) throw problem.conflict('cell_closed', 'This cell is closed at the source');
      if (body.size > policy.batchSize)
        throw problem.badRequest('batch_too_large', `The policy allows at most ${policy.batchSize} in one batch`);
      const approves = ctx.permissions.includes('execution.approve');
      const status = policy.mode === 'semi_auto' && !approves ? 'proposed' : 'approved';
      const [b] = await tx
        .insert(invitationBatches)
        .values({
          tenantId: ctx.tenantId,
          projectId,
          cellId: cell.id,
          size: body.size,
          status,
          mode: policy.mode,
          policyVersion: policy.version,
          origin: 'person',
          scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
          approvedBy: status === 'approved' ? ctx.userId : null,
          approvedAt: status === 'approved' ? new Date() : null,
          reason: body.reason,
          createdBy: ctx.userId,
        })
        .returning();
      await this.audit.write(tx, actorOf(ctx), {
        action: 'invitations.batch_created',
        targetType: 'invitation_batch',
        targetId: b!.id,
        reason: body.reason,
        details: {
          projectId,
          cellId: cell.id,
          size: body.size,
          status,
          mode: policy.mode,
          scheduledAt: body.scheduledAt ?? null,
        },
      });
      return b!;
    });
    if (b.status === 'approved' && (!b.scheduledAt || b.scheduledAt <= new Date()))
      return this.sendBatch(ctx.tenantId, b.id, actorOf(ctx));
    return b;
  }

  async decide(ctx: RequestContext, projectId: string, batchId: string, body: BatchDecision) {
    if (body.decision !== 'cancel' && !ctx.permissions.includes('execution.approve'))
      throw problem.forbidden(
        'approval_required',
        'Approving or rejecting a batch needs the execution.approve permission',
      );
    const b = await withTenant(this.db, ctx.tenantId, async (tx) => {
      await this.lockProject(tx, projectId);
      const [b] = await tx
        .select()
        .from(invitationBatches)
        .where(and(eq(invitationBatches.id, batchId), eq(invitationBatches.projectId, projectId)))
        .for('update');
      if (!b) throw problem.notFound('No such batch');
      const allowed = body.decision === 'cancel' ? ['proposed', 'approved'] : ['proposed'];
      if (!allowed.includes(b.status)) throw problem.conflict('batch_state', `This batch is ${b.status}`);
      const now = new Date();
      const set =
        body.decision === 'approve'
          ? { status: 'approved', approvedBy: ctx.userId, approvedAt: now }
          : { status: body.decision === 'reject' ? 'rejected' : 'cancelled', finishedAt: now, reason: body.reason };
      const [u] = await tx.update(invitationBatches).set(set).where(eq(invitationBatches.id, b.id)).returning();
      await this.audit.write(tx, actorOf(ctx), {
        action: `invitations.batch_${body.decision === 'approve' ? 'approved' : body.decision === 'reject' ? 'rejected' : 'cancelled'}`,
        targetType: 'invitation_batch',
        targetId: b.id,
        reason: body.reason,
        details: { projectId, size: b.size, origin: b.origin },
      });
      return u!;
    });
    if (b.status === 'approved' && (!b.scheduledAt || b.scheduledAt <= new Date()))
      return this.sendBatch(ctx.tenantId, b.id, actorOf(ctx));
    return b;
  }

  /** A person presses Send on an approved batch: it goes now, scheduled or not, if every check passes. */
  async sendNow(ctx: RequestContext, projectId: string, batchId: string) {
    const [b] = await withTenant(this.db, ctx.tenantId, (tx) =>
      tx
        .select()
        .from(invitationBatches)
        .where(and(eq(invitationBatches.id, batchId), eq(invitationBatches.projectId, projectId))),
    );
    if (!b) throw problem.notFound('No such batch');
    if (b.status !== 'approved' && b.status !== 'sending')
      throw problem.conflict('batch_state', `This batch is ${b.status}`);
    return this.sendBatch(ctx.tenantId, b.id, actorOf(ctx), true);
  }

  /**
   * Sends one batch in two steps, each under the project row lock:
   *   1. checks, consent, MADP authorisation, and the invitations recorded as `authorized`;
   *   2. hand-off to delivery for every `authorized` invitation, with an idempotency key per invitation.
   * A crash between the steps leaves the batch `sending`; the scheduler finishes step 2 without re-authorising.
   */
  async sendBatch(tenantId: string, batchId: string, actor: Actor, ignoreSchedule = false): Promise<Batch> {
    try {
      await this.authorizeStep(tenantId, batchId, actor, ignoreSchedule);
    } catch (e) {
      if (!(e instanceof AudienceError)) throw e;
      const reason = e.retryable || (e.status ?? 0) >= 500 ? 'madp_unavailable' : 'madp_rejected';
      this.log.warn(`batch ${batchId}: ${e.message}`);
      await this.stop(tenantId, batchId, reason, e.message);
    }
    await this.deliverStep(tenantId, batchId);
    const [b] = await withTenant(this.db, tenantId, (tx) =>
      tx.select().from(invitationBatches).where(eq(invitationBatches.id, batchId)),
    );
    return b!;
  }

  /** Records why a batch did not go: it waits (transient) or stops as blocked, and a person hears about a stop. */
  private async stop(tenantId: string, batchId: string, reason: string, detail?: string, tx?: Tx) {
    const run = async (t: Tx) => {
      const transient = TRANSIENT.has(reason);
      const [b] = await t
        .update(invitationBatches)
        .set(
          transient ? { blockedReason: reason } : { status: 'blocked', blockedReason: reason, finishedAt: new Date() },
        )
        .where(and(eq(invitationBatches.id, batchId), inArray(invitationBatches.status, ['approved', 'sending'])))
        .returning();
      if (!b || transient) return;
      await this.notify(
        t,
        tenantId,
        'execution.batch_blocked',
        'warning',
        'An invitation batch was stopped',
        `${REASON_TEXT[reason] ?? reason}${detail ? ` (${detail})` : ''}. Nothing more is sent from it.`,
        `/projects/${b.projectId}`,
      );
      if (b.origin === 'system') await this.escalate(t, b.projectId, reason);
    };
    return tx ? run(tx) : withTenant(this.db, tenantId, run);
  }

  /** Automatic and semi-automatic modes stop proposing for the project until a person saves its policy again. */
  private async escalate(tx: Tx, projectId: string, reason: string) {
    const [p] = await tx
      .update(executionPolicies)
      .set({ escalatedAt: new Date(), escalationReason: reason })
      .where(and(eq(executionPolicies.projectId, projectId), isNull(executionPolicies.escalatedAt)))
      .returning();
    if (!p) return;
    await this.notify(
      tx,
      p.tenantId,
      'execution.escalated',
      'critical',
      'Automation needs a person',
      `${REASON_TEXT[reason] ?? reason}. ${p.mode === 'auto' ? 'Automatic' : 'Semi-automatic'} mode proposes nothing more for this project until someone reviews and saves its policy.`,
      `/automation?project=${projectId}`,
    );
  }

  private async authorizeStep(tenantId: string, batchId: string, actor: Actor, ignoreSchedule: boolean) {
    await withTenant(this.db, tenantId, async (tx) => {
      const [peek] = await tx.select().from(invitationBatches).where(eq(invitationBatches.id, batchId));
      if (!peek) throw problem.notFound('No such batch');
      const p = await this.lockProject(tx, peek.projectId);
      const [b] = await tx.select().from(invitationBatches).where(eq(invitationBatches.id, batchId)).for('update');
      if (b!.status !== 'approved') return;
      const now = new Date();
      if (!ignoreSchedule && b!.scheduledAt && b!.scheduledAt > now) return;
      const [cell] = await tx.select().from(quotaCells).where(eq(quotaCells.id, b!.cellId));
      const policy = await this.policyOf(tx, p.id);
      const blocked = await this.gate(tx, p, cell!, policy, now, b!.anyHour);
      if (blocked) return this.stop(tenantId, b!.id, blocked, undefined, tx);
      // A person typed the exact number for a send, so the sizes set for automation don't cut it.
      const typed = !!b!.sendId;
      const room = typed ? b!.size : policy!.dailyMax - (await this.sentToday(tx, p.id, policy!, now));
      if (room <= 0) return this.stop(tenantId, b!.id, 'daily_cap', undefined, tx);
      // Pacing: the batch goes in parts. This part sends now; the rest wait as their own batches, minutes apart.
      const parts = typed ? [] : batchParts(b!.size, policy!, now);
      if (parts.length > 1) {
        const rest = await tx
          .insert(invitationBatches)
          .values(
            parts.slice(1).map((x, i) => ({
              tenantId,
              projectId: b!.projectId,
              cellId: b!.cellId,
              size: x.size,
              status: 'approved',
              mode: b!.mode,
              policyVersion: b!.policyVersion,
              origin: b!.origin,
              scheduledAt: x.at,
              approvedBy: b!.approvedBy,
              approvedAt: b!.approvedAt,
              reason: `${b!.reason ?? 'Batch'} (part ${i + 2} of ${parts.length})`,
              createdBy: b!.createdBy,
            })),
          )
          .returning({ id: invitationBatches.id });
        await tx
          .update(invitationBatches)
          .set({ size: parts[0]!.size, reason: `${b!.reason ?? 'Batch'} (part 1 of ${parts.length})` })
          .where(eq(invitationBatches.id, b!.id));
        b!.size = parts[0]!.size;
        await this.audit.write(tx, actor, {
          action: 'invitations.batch_paced',
          targetType: 'invitation_batch',
          targetId: b!.id,
          details: {
            projectId: b!.projectId,
            parts: parts.map((x) => ({ size: x.size, at: x.at.toISOString() })),
            batchIds: [b!.id, ...rest.map((r) => r.id)],
          },
        });
      }
      const want = typed ? b!.size : Math.min(b!.size, policy!.batchSize, room);
      const pilot = b!.origin === 'system' ? await this.autopilotOf(tx, p.id) : null;
      const cands = await this.candidates(
        tx,
        cell!.id,
        p.id,
        policy!.allowedPanels as string[],
        now,
        want,
        pilot?.enabled ? pilot.excludeQualityFailPercent : null,
      );
      if (!cands.length) return this.stop(tenantId, b!.id, 'no_people_held', undefined, tx);

      // Consent is checked at MADP right before authorising, per connection.
      let refused = 0;
      const sources = new Map<string, AudienceSource>();
      const sourceOf = async (id: string) => {
        let s = sources.get(id);
        if (!s) sources.set(id, (s = this.audience.sourceFor(await this.connection(tx, id))));
        return s;
      };
      const ok = new Set<string>();
      for (const connId of new Set(cands.map((c) => c.connectionId)))
        for (const audience of SURVEY_AUDIENCES) {
          const refs = cands.filter((c) => c.connectionId === connId && c.audience === audience).map((c) => c.ref);
          if (!refs.length) continue;
          const r = await (await sourceOf(connId)).consent(refs, audience);
          for (const x of r.results) if (x.eligible) ok.add(x.ref);
        }
      refused += cands.length - ok.size;
      const dropped = cands.filter((c) => !ok.has(c.ref)).map((c) => c.ref);

      const byRes = new Map<string, typeof cands>();
      for (const c of cands.filter((c) => ok.has(c.ref)))
        byRes.set(c.reservationId, [...(byRes.get(c.reservationId) ?? []), c]);
      const expiresAt = new Date(now.getTime() + policy!.linkValidDays * DAY);
      let authorized = 0;
      for (const [resId, group] of byRes) {
        const refs = group.map((c) => c.ref);
        const a = await (
          await sourceOf(group[0]!.connectionId)
        ).authorize({ reservationId: group[0]!.externalId, refs }, `s360-auth-${b!.id}-${short([resId, ...refs])}`);
        refused += a.refused.length;
        dropped.push(...a.refused.map((x) => x.ref));
        const panelOf = new Map(group.map((c) => [c.ref, c.panel]));
        const rows = a.authorized
          .filter((x) => panelOf.has(x.ref))
          .map((x) => ({
            tenantId,
            projectId: p.id,
            cellId: cell!.id,
            batchId: b!.id,
            ref: x.ref,
            panel: panelOf.get(x.ref)!,
            audience: group[0]!.audience,
            countryCode: cell!.countryCode,
            madpInvitationId: x.invitationId,
            memberPoints: policy!.memberPoints,
            status: 'authorized',
            expiresAt,
          }));
        if (rows.length) {
          const ins = await tx.insert(invitations).values(rows).onConflictDoNothing().returning({ id: invitations.id });
          authorized += ins.length;
        }
      }
      // People MADP turns away leave the hold, so they never block the queue or count against the cell cap.
      for (let i = 0; i < dropped.length; i += 1000)
        await tx
          .delete(reservedRefs)
          .where(and(eq(reservedRefs.projectId, p.id), inArray(reservedRefs.ref, dropped.slice(i, i + 1000))));
      await tx
        .update(invitationBatches)
        .set({ status: 'sending', authorized, refused, blockedReason: null, policyVersion: policy!.version })
        .where(eq(invitationBatches.id, b!.id));
      await this.audit.write(tx, actor, {
        action: 'invitations.authorized',
        targetType: 'invitation_batch',
        targetId: b!.id,
        details: {
          projectId: p.id,
          cellId: cell!.id,
          candidates: cands.length,
          authorized,
          refused,
          droppedFromHold: dropped.length,
          mode: policy!.mode,
        },
      });
      if (!authorized) return this.stop(tenantId, b!.id, 'all_refused', undefined, tx);
      const total = authorized + refused;
      if (b!.origin === 'system' && total > 0 && (refused * 100) / total > policy!.escalateRefusalPercent)
        await this.escalate(tx, p.id, 'high_refusal');
    });
  }

  private async deliverStep(tenantId: string, batchId: string) {
    await withTenant(this.db, tenantId, async (tx) => {
      const [peek] = await tx.select().from(invitationBatches).where(eq(invitationBatches.id, batchId));
      if (peek?.status !== 'sending') return;
      const p = await this.lockProject(tx, peek.projectId);
      const [b] = await tx.select().from(invitationBatches).where(eq(invitationBatches.id, batchId)).for('update');
      if (b!.status !== 'sending') return;
      const now = new Date();
      const [cell] = await tx.select().from(quotaCells).where(eq(quotaCells.id, b!.cellId));
      const policy = await this.policyOf(tx, p.id);
      // Rechecked right before the hand-off: the kill switch or a source hold may have arrived since step 1.
      const blocked = await this.gate(tx, p, cell!, policy, now, b!.anyHour);
      if (blocked) return this.stop(tenantId, b!.id, blocked, undefined, tx);
      const conn = await this.audience.active(tx);
      if (!conn) return this.stop(tenantId, b!.id, 'madp_unavailable', 'no MADP connection', tx);
      const channel = this.delivery(conn);
      const [t] = await this.db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId));
      const todo = await tx
        .select()
        .from(invitations)
        .where(and(eq(invitations.batchId, b!.id), eq(invitations.status, 'authorized')));
      const done = new Set(
        (
          await tx
            .select({ key: deliveryAttempts.idempotencyKey })
            .from(deliveryAttempts)
            .where(inArray(deliveryAttempts.idempotencyKey, todo.length ? todo.map((i) => `inv-${i.id}`) : ['-']))
        ).map((x) => x.key),
      );
      const sent: string[] = [];
      const attempts: (typeof deliveryAttempts.$inferInsert)[] = [];
      let unavailable: { detail: string; why: string } | null = null;
      let stopNow = false;
      let refusedNow = 0;
      const survey = await this.surveyInfo(tx, p, cell!.countryCode);
      const fresh = todo.filter((inv) => {
        if (!done.has(`inv-${inv.id}`)) return true;
        sent.push(inv.id); // handed off before a crash; never hand it off twice
        return false;
      });
      for (let i = 0; i < fresh.length && !stopNow; i += MAX_SEND) {
        const chunk = fresh.slice(i, i + MAX_SEND);
        const reqs: DeliveryRequest[] = chunk.map((inv) => ({
          idempotencyKey: `inv-${inv.id}`,
          kind: 'invitation',
          madpInvitationId: inv.madpInvitationId,
          link: this.linkFor(t!.slug, inv.id),
          channel: (policy!.deliveryChannel as 'email' | 'sms') ?? 'email',
          points: inv.memberPoints ?? policy!.memberPoints,
          survey,
        }));
        const results = await channel.sendMany(reqs);
        for (const [n, inv] of chunk.entries()) {
          const r = results[n]!;
          if (r.status === 'unavailable') {
            // A missing or switched-off channel stops the batch safely; the rest stay authorized and unsent.
            unavailable = { detail: r.detail, why: waitReason(r) };
            // Only this person waits (a teen, until the survey is approved); the others still go.
            if (r.waits) continue;
            stopNow = true;
            break;
          }
          attempts.push({
            tenantId,
            invitationId: inv.id,
            kind: 'invitation',
            idempotencyKey: `inv-${inv.id}`,
            status: r.status,
            detail: r.status === 'refused' ? r.reason : (r.messageId ?? null),
          });
          if (r.status === 'refused') {
            refusedNow++;
            await tx
              .update(invitations)
              .set({ status: 'delivery_refused', deliveryStatus: 'dropped' })
              .where(eq(invitations.id, inv.id));
            continue;
          }
          sent.push(inv.id);
        }
      }
      if (attempts.length) await tx.insert(deliveryAttempts).values(attempts).onConflictDoNothing();
      for (let i = 0; i < sent.length; i += 1000) {
        const ids = sent.slice(i, i + 1000);
        await tx
          .update(invitations)
          .set({
            status: 'sent',
            sentAt: now,
            memberPoints: sql`coalesce(${invitations.memberPoints}, ${policy!.memberPoints}::int)`,
          })
          .where(inArray(invitations.id, ids));
        const offsets = policy!.reminderOffsetsHours as number[];
        if (offsets.length)
          await tx
            .insert(reminderJobs)
            .values(
              ids.flatMap((invitationId) =>
                offsets.map((h, n) => ({
                  tenantId,
                  projectId: p.id,
                  invitationId,
                  attempt: n + 1,
                  dueAt: new Date(now.getTime() + h * HOUR),
                })),
              ),
            )
            .onConflictDoNothing();
      }
      await tx
        .update(invitationBatches)
        .set({
          sent: sql`${invitationBatches.sent} + ${sent.length}`,
          refused: sql`${invitationBatches.refused} + ${refusedNow}`,
        })
        .where(eq(invitationBatches.id, b!.id));
      if (unavailable) {
        const u = unavailable as { detail: string; why: string };
        return this.stop(tenantId, b!.id, u.why, u.detail, tx);
      }
      await tx
        .update(invitationBatches)
        .set({ status: 'sent', finishedAt: now, blockedReason: null })
        .where(eq(invitationBatches.id, b!.id));
    });
  }

  // ───────────────────────────── reminders ─────────────────────────────

  /**
   * Sends due reminders. Each one locks its invitation row first, so a click that arrives at the same moment
   * either cancels it before it goes or happens after it went; never both.
   */
  async processReminders(tenantId: string, now = new Date(), limit = 200): Promise<number> {
    const due = await withTenant(this.db, tenantId, async (tx) => {
      if ((await this.halted(tx)).halted) return null;
      const conn = await this.audience.active(tx);
      if (!conn) return null;
      const jobs = await tx
        .select({ id: reminderJobs.id, ref: invitations.ref, audience: invitations.audience })
        .from(reminderJobs)
        .innerJoin(invitations, eq(invitations.id, reminderJobs.invitationId))
        .where(and(eq(reminderJobs.status, 'pending'), lte(reminderJobs.dueAt, now)))
        .orderBy(asc(reminderJobs.dueAt))
        .limit(limit);
      return { conn, jobs };
    });
    if (!due?.jobs.length) return 0;
    const [t] = await this.db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId));
    let consent: Map<string, boolean>;
    try {
      consent = await consentOf(this.audience.sourceFor(due.conn), due.jobs);
    } catch (e) {
      this.log.warn(`reminders wait: MADP consent check failed: ${(e as Error).message}`);
      return 0;
    }
    const channel = this.delivery(due.conn);
    let done = 0;
    for (const j of due.jobs) {
      await withTenant(this.db, tenantId, async (tx) => {
        const [job] = await tx.select().from(reminderJobs).where(eq(reminderJobs.id, j.id));
        if (!job) return;
        const [inv] = await tx.select().from(invitations).where(eq(invitations.id, job.invitationId)).for('update');
        const [fresh] = await tx.select().from(reminderJobs).where(eq(reminderJobs.id, j.id)).for('update');
        if (!inv || fresh?.status !== 'pending') return;
        const finish = (status: string, reason: string | null) =>
          tx.update(reminderJobs).set({ status, reason, doneAt: new Date() }).where(eq(reminderJobs.id, j.id));
        const wait = (reason: string, until: Date) =>
          tx.update(reminderJobs).set({ reason, dueAt: until }).where(eq(reminderJobs.id, j.id));
        if (inv.clickedAt) return finish('cancelled', 'clicked');
        if (inv.expiresAt <= now) return finish('skipped', 'link_expired');
        const [p] = await tx.select().from(projects).where(eq(projects.id, inv.projectId));
        const [cell] = await tx.select().from(quotaCells).where(eq(quotaCells.id, inv.cellId));
        const policy = await this.policyOf(tx, inv.projectId);
        const blocked = await this.gate(tx, p!, cell!, policy, now);
        if (blocked === 'quiet_hours')
          return wait(blocked, quietEndsAt(timesFor(policy!, cell!.countryCode, COUNTRY_TIMEZONES), now));
        if (blocked && TRANSIENT.has(blocked)) return wait(blocked, new Date(now.getTime() + 15 * 60_000));
        if (blocked) return finish('skipped', blocked);
        if (!consent.get(consentKey(inv))) return finish('skipped', 'no_consent');
        if (inv.bouncedAt) return finish('skipped', 'bounced');
        const key = `rem-${inv.id}-${job.attempt}`;
        const r = await channel.send({
          idempotencyKey: key,
          kind: 'reminder',
          madpInvitationId: inv.madpInvitationId,
          link: this.linkFor(t!.slug, inv.id),
          channel: (policy!.deliveryChannel as 'email' | 'sms') ?? 'email',
          points: inv.memberPoints ?? policy!.memberPoints,
          survey: await this.surveyInfo(tx, p!, inv.countryCode),
        });
        if (r.status === 'unavailable' && r.retryable)
          return wait(waitReason(r), new Date(now.getTime() + 15 * 60_000));
        await tx
          .insert(deliveryAttempts)
          .values({
            tenantId,
            invitationId: inv.id,
            kind: 'reminder',
            idempotencyKey: key,
            status: r.status,
            detail: r.status === 'unavailable' ? r.detail : r.status === 'refused' ? r.reason : (r.messageId ?? null),
          })
          .onConflictDoNothing();
        await finish(
          r.status === 'accepted' ? 'sent' : r.status === 'refused' ? 'skipped' : 'blocked',
          r.status === 'accepted' ? null : r.status === 'refused' ? r.reason : 'delivery_unavailable',
        );
        done++;
      });
    }
    return done;
  }

  // ───────────────────────────── survey router ─────────────────────────────

  /**
   * One participation link visit. Returns where to send the browser. Link scanners are recorded as prefetch and
   * never count as clicks. A click is recorded before any routing decision, so reminders stop even when the
   * project has closed since.
   */
  async route(tenantSlug: string, token: string, method: string, userAgent: string | undefined) {
    const done = (slug: string) => `${this.env.WEB_ORIGIN}/done/${slug}`;
    if (!/^[a-z0-9-]{2,63}$/.test(tenantSlug)) return { location: done('invalid'), kind: 'invalid' };
    const [t] = await this.db.select().from(tenants).where(eq(tenants.slug, tenantSlug)).limit(1);
    if (t?.status !== 'active') return { location: done('invalid'), kind: 'invalid' };
    const id = this.signer.verify(token);
    return withTenant(this.db, t.id, async (tx) => {
      const event = (kind: string, reason: string | null, inv?: { id: string; projectId: string }) =>
        tx.insert(routerEvents).values({
          tenantId: t.id,
          projectId: inv?.projectId ?? null,
          invitationId: inv?.id ?? null,
          kind,
          reason,
        });
      const [inv] = id ? await tx.select().from(invitations).where(eq(invitations.id, id)).for('update') : [];
      if (!inv) {
        await event('invalid', id ? 'unknown_invitation' : 'bad_token');
        return { location: done('invalid'), kind: 'invalid' };
      }
      if (isScanner(method, userAgent)) {
        await event('prefetch', method === 'HEAD' ? 'head' : userAgent ? 'scanner' : 'no_user_agent', inv);
        return { location: done('link-check'), kind: 'prefetch' };
      }
      const now = new Date();
      const first = !inv.clickedAt;
      if (first) {
        await tx.update(invitations).set({ clickedAt: now, status: 'clicked' }).where(eq(invitations.id, inv.id));
        await tx
          .update(reminderJobs)
          .set({ status: 'cancelled', reason: 'clicked', doneAt: now })
          .where(and(eq(reminderJobs.invitationId, inv.id), eq(reminderJobs.status, 'pending')));
      }
      if (inv.expiresAt <= now) {
        await event('refused', 'link_expired', inv);
        return { location: done('link-expired'), kind: 'refused' };
      }
      const [p] = await tx.select().from(projects).where(eq(projects.id, inv.projectId));
      const [cell] = await tx.select().from(quotaCells).where(eq(quotaCells.id, inv.cellId));
      const [m] = await tx
        .select()
        .from(projectMarkets)
        .where(and(eq(projectMarkets.projectId, inv.projectId), eq(projectMarkets.countryCode, inv.countryCode)));
      if (!p || !cell || !m || cell.removed || !cell.isOpen || !marketDispatchAllowed(p, m)) {
        await event('refused', 'closed', inv);
        return { location: done('closed'), kind: 'refused' };
      }
      await event('click', first ? null : 'repeat', inv);
      return { location: m.entryUrl!.replaceAll('[UID]', token), kind: 'click' };
    });
  }

  /** Reports clicks to MADP (outbox): each click is sent until MADP acknowledges it; its event id makes a resend harmless. */
  async flushClicks(tenantId: string, limit = 1000): Promise<number> {
    const work = await withTenant(this.db, tenantId, async (tx) => {
      const conn = await this.audience.active(tx);
      if (!conn) return null;
      const rows = await tx
        .select({ id: invitations.id, madp: invitations.madpInvitationId, at: invitations.clickedAt })
        .from(invitations)
        .where(and(isNotNull(invitations.clickedAt), isNull(invitations.clickReportedAt)))
        .limit(limit);
      return { conn, rows };
    });
    if (!work?.rows.length) return 0;
    try {
      await this.audience.sourceFor(work.conn).participation(
        work.rows.map((r) => ({
          eventId: `s360-click-${r.id}`,
          invitationId: r.madp,
          event: 'click',
          occurredAt: r.at!.toISOString(),
        })),
      );
    } catch (e) {
      this.log.warn(`click report waits: ${(e as Error).message}`);
      return 0;
    }
    await withTenant(this.db, tenantId, (tx) =>
      tx
        .update(invitations)
        .set({ clickReportedAt: new Date() })
        .where(
          inArray(
            invitations.id,
            work.rows.map((r) => r.id),
          ),
        ),
    );
    return work.rows.length;
  }

  /**
   * Tells MADP what changed on projects members were invited to: a new survey name, or that the project is open, on hold
   * or closed. It compares what holds here with what MADP last confirmed, so it catches every cause (a person, SampTrek)
   * and nothing is lost while MADP is away.
   */
  async tellMadp(tenantId: string, now = new Date()): Promise<number> {
    const work = await withTenant(this.db, tenantId, async (tx) => {
      const conn = await this.audience.active(tx);
      if (conn?.mode !== 'live') return null;
      const rows = await tx
        .select({
          id: projects.id,
          lifecycle: projects.lifecycle,
          sourceStatus: projects.sourceStatus,
          name: executionPolicies.memberTitle,
          told: madpProjectStates,
        })
        .from(projects)
        .leftJoin(executionPolicies, eq(executionPolicies.projectId, projects.id))
        .leftJoin(madpProjectStates, eq(madpProjectStates.projectId, projects.id))
        .where(
          and(
            or(isNull(madpProjectStates.nextAttemptAt), lte(madpProjectStates.nextAttemptAt, now)),
            sql`${madpProjectStates.state} is distinct from 'closed'`,
            // MADP holds people for 14 days at most: an older project never told about has nothing left to change.
            or(
              isNotNull(madpProjectStates.projectId),
              sql`exists (select 1 from ${invitations} i where i.project_id = ${projects.id}
                and i.sent_at > ${new Date(now.getTime() - 30 * DAY)})`,
            ),
          ),
        );
      const due = rows
        .map((r) => ({ ...r, state: memberState(r) }))
        .filter((r) => r.state !== r.told?.state || (r.name && r.name !== r.told.name))
        .slice(0, TELL_PER_TICK);
      const out: { id: string; state: 'open' | 'hold' | 'closed'; name: string | null; version: number }[] = [];
      for (const r of due) {
        // Counted before the call: if the answer is lost, the next try is still newer than this one.
        const [row] = await tx
          .insert(madpProjectStates)
          .values({ projectId: r.id, tenantId, version: 1 })
          .onConflictDoUpdate({
            target: madpProjectStates.projectId,
            set: { version: sql`${madpProjectStates.version} + 1` },
          })
          .returning({ version: madpProjectStates.version });
        out.push({ id: r.id, state: r.state, name: r.name, version: row!.version });
      }
      return { conn, due: out };
    });
    if (!work?.due.length) return 0;
    const madp = this.audience.sourceFor(work.conn) as LiveMadp;
    let done = 0;
    for (const d of work.due) {
      let set: Partial<typeof madpProjectStates.$inferInsert>;
      let away = false;
      try {
        const r = await madp.projectState({
          projectRef: projectRef(d.id),
          state: d.state,
          ...(d.name ? { name: d.name } : {}),
          version: d.version,
        });
        if (r.applied || r.state === 'closed') {
          set = { state: r.state, name: d.name, confirmedAt: now, error: null, nextAttemptAt: null };
          done++;
        } else
          // MADP has seen a higher number (a restored database here): go on from there.
          set = { version: Math.max(r.version, d.version), error: 'MADP had a newer change', nextAttemptAt: null };
      } catch (e) {
        const err = e as AudienceError;
        away = err instanceof AudienceError && err.retryable;
        const old = err instanceof AudienceError && err.status === 404;
        set = {
          error: old ? 'MADP does not know this project, or needs its new version first' : err.message.slice(0, 300),
          nextAttemptAt: new Date(now.getTime() + (away ? 1 : 10) * 60_000),
        };
        this.log.warn(`project ${d.id} at MADP waits: ${err.message}`);
      }
      await withTenant(this.db, tenantId, (tx) =>
        tx.update(madpProjectStates).set(set).where(eq(madpProjectStates.projectId, d.id)),
      );
      // Unreachable or over its rate limit: the others wait for the next pass too.
      if (away) break;
    }
    return done;
  }

  // ───────────────────────────── modes: the scheduler's planner ─────────────────────────────

  /**
   * Semi-automatic and automatic modes, once per review interval per project: for each open, mapped cell with
   * people held and not yet invited, and no batch already open, propose one batch (semi-automatic, waits for a
   * person) or approve one (automatic, sent by the scheduler within the limits).
   */
  async plan(tenantId: string, now = new Date()): Promise<number> {
    const due = await withTenant(this.db, tenantId, async (tx) => {
      if ((await this.halted(tx)).halted) return [];
      return tx
        .select()
        .from(executionPolicies)
        .where(
          and(
            inArray(executionPolicies.mode, ['semi_auto', 'auto']),
            isNull(executionPolicies.escalatedAt),
            or(
              isNull(executionPolicies.lastReviewAt),
              lte(
                executionPolicies.lastReviewAt,
                sql`${now.toISOString()}::timestamptz - make_interval(mins => ${executionPolicies.reviewIntervalMinutes})`,
              ),
            ),
          ),
        );
    });
    let planned = 0;
    for (const pol of due) {
      planned += await withTenant(this.db, tenantId, async (tx) => {
        const p = await this.lockProject(tx, pol.projectId);
        const [policy] = await tx
          .update(executionPolicies)
          .set({ lastReviewAt: now })
          .where(eq(executionPolicies.projectId, p.id))
          .returning();
        if (!policy || policy.escalatedAt || policy.mode === 'manual' || !dispatchAllowed(p)) return 0;
        let room = policy.dailyMax - (await this.sentToday(tx, p.id, policy, now));
        const open = new Set(
          (
            await tx
              .select({ cellId: invitationBatches.cellId })
              .from(invitationBatches)
              .where(and(eq(invitationBatches.projectId, p.id), inArray(invitationBatches.status, OPEN_BATCH)))
          ).map((x) => x.cellId),
        );
        const cells = await tx
          .select()
          .from(quotaCells)
          .where(
            and(
              eq(quotaCells.projectId, p.id),
              eq(quotaCells.removed, false),
              eq(quotaCells.isOpen, true),
              isNotNull(quotaCells.criteria),
            ),
          );
        let n = 0;
        const ap = await this.autopilotOf(tx, p.id);
        // Autopilot paused itself (quality): no system waves at all until a person saves it again.
        if (ap?.enabled && ap.pausedAt) return 0;
        const pilot = !!ap?.enabled && policy.mode === 'auto';
        const cellPlans: Record<string, unknown>[] = [];
        for (const cell of cells) {
          if (open.has(cell.id) || room <= 0) continue;
          const avail = await this.available(tx, cell, policy, now);
          let size = Math.min(policy.batchSize, avail, room);
          let wave: Awaited<ReturnType<ExecutionService['autopilotWave']>> | null = null;
          if (pilot) {
            wave = await this.autopilotWave(tx, p, cell, policy, ap!, now, avail, room);
            size = wave.size;
            cellPlans.push({
              cellId: cell.id,
              cell: `${cell.countryCode} ${cell.name}`,
              target: wave.target,
              completes: wave.completes,
              ratePercent: Math.round(wave.rate * 1000) / 10,
              need: wave.need,
              wavesLeft: wave.wavesLeft,
              size: wave.size,
              available: avail,
              limitedBy: wave.limitedBy,
            });
          }
          if (size <= 0) continue;
          const auto = policy.mode === 'auto';
          const [b] = await tx
            .insert(invitationBatches)
            .values({
              tenantId,
              projectId: p.id,
              cellId: cell.id,
              size,
              status: auto ? 'approved' : 'proposed',
              mode: policy.mode,
              policyVersion: policy.version,
              origin: 'system',
              approvedAt: auto ? now : null,
              reason: wave
                ? `Autopilot wave: ${wave.need} more invitations needed at ${(wave.rate * 100).toFixed(1)} % completion, over ${wave.wavesLeft} waves`
                : auto
                  ? 'Automatic mode, within the policy limits'
                  : 'Proposed by semi-automatic mode',
            })
            .returning();
          if (wave)
            await tx.insert(autopilotActions).values({
              tenantId,
              projectId: p.id,
              kind: 'wave',
              summary: `${cell.countryCode} ${cell.name}: ${size} invitations (${wave.completes} of ${wave.target} completes)`,
              details: {
                batchId: b!.id,
                cellId: cell.id,
                size,
                need: wave.need,
                rate: wave.rate,
                limitedBy: wave.limitedBy,
              },
            });
          await this.audit.write(tx, systemActor(tenantId), {
            action: 'invitations.batch_created',
            targetType: 'invitation_batch',
            targetId: b!.id,
            details: { projectId: p.id, cellId: cell.id, size, status: b!.status, mode: policy.mode, origin: 'system' },
          });
          if (!auto)
            await this.notify(
              tx,
              tenantId,
              'execution.approval_needed',
              'info',
              'An invitation batch waits for approval',
              `${supplyCode(p.projectCode)} ${cell.countryCode} ${cell.name}: ${size} invitations proposed.`,
              `/automation?project=${p.id}`,
            );
          room -= size;
          n++;
        }
        if (pilot)
          await tx
            .update(autopilotSettings)
            .set({ lastRunAt: now, lastPlan: { at: now.toISOString(), cells: cellPlans } })
            .where(eq(autopilotSettings.projectId, p.id));
        return n;
      });
    }
    return planned;
  }

  /** One scheduler pass for a tenant: plan, send what is due, send due reminders, report clicks. */
  async tick(tenantId: string, now = new Date()): Promise<TickResult> {
    // First, so MADP takes the batches of a project that was just resumed.
    await this.tellMadp(tenantId, now);
    const planned = await this.plan(tenantId, now);
    const due = await withTenant(this.db, tenantId, (tx) =>
      tx
        .select({ id: invitationBatches.id })
        .from(invitationBatches)
        .where(
          or(
            eq(invitationBatches.status, 'sending'),
            and(
              eq(invitationBatches.status, 'approved'),
              or(isNull(invitationBatches.scheduledAt), lte(invitationBatches.scheduledAt, now)),
            ),
          ),
        )
        .orderBy(asc(invitationBatches.createdAt))
        .limit(50),
    );
    for (const b of due) await this.sendBatch(tenantId, b.id, systemActor(tenantId));
    const remindersDone = await this.processReminders(tenantId, now);
    const clicksReported = await this.flushClicks(tenantId);
    return { planned, batchesTried: due.length, remindersDone, clicksReported };
  }

  // ───────────────────────────── reads ─────────────────────────────

  async projectView(ctx: RequestContext, projectId: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [p] = await tx.select().from(projects).where(eq(projects.id, projectId));
      if (!p) throw problem.notFound('No such project');
      const policy = await this.policyOf(tx, projectId);
      const now = new Date();
      const batches = await tx
        .select()
        .from(invitationBatches)
        .where(eq(invitationBatches.projectId, projectId))
        .orderBy(desc(invitationBatches.createdAt))
        .limit(50);
      const inv = await tx
        .select({ status: invitations.status, n: count() })
        .from(invitations)
        .where(eq(invitations.projectId, projectId))
        .groupBy(invitations.status);
      const rem = await tx
        .select({ status: reminderJobs.status, n: count() })
        .from(reminderJobs)
        .where(eq(reminderJobs.projectId, projectId))
        .groupBy(reminderJobs.status);
      const cells = await tx
        .select()
        .from(quotaCells)
        .where(and(eq(quotaCells.projectId, projectId), eq(quotaCells.removed, false)))
        .orderBy(asc(quotaCells.countryCode), asc(quotaCells.name));
      const free = policy ? await this.availableIn(tx, projectId, cells, policy, now) : new Map<string, number>();
      const cellRows = cells.map((c) => ({
        id: c.id,
        countryCode: c.countryCode,
        name: c.name,
        isOpen: c.isOpen,
        mapped: !!c.criteria,
        available: free.get(c.id) ?? 0,
      }));
      const control = await this.halted(tx);
      return {
        projectId,
        projectCode: p.projectCode,
        name: p.name,
        lifecycle: p.lifecycle,
        dispatchAllowed: dispatchAllowed(p),
        halted: control.halted,
        haltReason: control.reason,
        policy: policy ? policyView(policy) : null,
        today: policy ? { sent: await this.sentToday(tx, projectId, policy, now), max: policy.dailyMax } : null,
        quietNow: policy ? inQuietHours(policy, now) : false,
        invitations: Object.fromEntries(inv.map((x) => [x.status, x.n])),
        reminders: Object.fromEntries(rem.map((x) => [x.status, x.n])),
        cells: cellRows,
        batches: batches.map(batchView),
      };
    });
  }

  async overview(ctx: RequestContext) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const control = await this.halted(tx);
      const rows = await tx
        .select({
          policy: executionPolicies,
          code: projects.projectCode,
          name: projects.name,
          lifecycle: projects.lifecycle,
        })
        .from(executionPolicies)
        .innerJoin(projects, eq(projects.id, executionPolicies.projectId))
        .orderBy(asc(projects.projectCode));
      const queue = await tx
        .select({ b: invitationBatches, code: projects.projectCode, cell: quotaCells.name, cc: quotaCells.countryCode })
        .from(invitationBatches)
        .innerJoin(projects, eq(projects.id, invitationBatches.projectId))
        .innerJoin(quotaCells, eq(quotaCells.id, invitationBatches.cellId))
        .where(eq(invitationBatches.status, 'proposed'))
        .orderBy(asc(invitationBatches.createdAt))
        .limit(100);
      return {
        halted: control.halted,
        haltReason: control.reason,
        projects: rows.map((r) => ({
          projectId: r.policy.projectId,
          projectCode: r.code,
          name: r.name,
          lifecycle: r.lifecycle,
          ...policyView(r.policy),
        })),
        approvals: queue.map((q) => ({ ...batchView(q.b), projectCode: q.code, cellName: q.cell, countryCode: q.cc })),
      };
    });
  }

  async batches(ctx: RequestContext) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx
        .select({ b: invitationBatches, code: projects.projectCode, cell: quotaCells.name, cc: quotaCells.countryCode })
        .from(invitationBatches)
        .innerJoin(projects, eq(projects.id, invitationBatches.projectId))
        .innerJoin(quotaCells, eq(quotaCells.id, invitationBatches.cellId))
        .orderBy(desc(invitationBatches.createdAt))
        .limit(100);
      return {
        items: rows.map((q) => ({ ...batchView(q.b), projectCode: q.code, cellName: q.cell, countryCode: q.cc })),
      };
    });
  }

  async reminders(ctx: RequestContext) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const totals = await tx
        .select({ status: reminderJobs.status, n: count() })
        .from(reminderJobs)
        .groupBy(reminderJobs.status);
      const rows = await tx
        .select({ r: reminderJobs, code: projects.projectCode, cc: invitations.countryCode })
        .from(reminderJobs)
        .innerJoin(invitations, eq(invitations.id, reminderJobs.invitationId))
        .innerJoin(projects, eq(projects.id, reminderJobs.projectId))
        .orderBy(desc(reminderJobs.dueAt))
        .limit(100);
      return {
        totals: Object.fromEntries(totals.map((x) => [x.status, x.n])),
        items: rows.map(({ r, code, cc }) => ({
          id: r.id,
          projectId: r.projectId,
          projectCode: code,
          countryCode: cc,
          attempt: r.attempt,
          dueAt: r.dueAt.toISOString(),
          status: r.status,
          reason: r.reason,
          doneAt: r.doneAt?.toISOString() ?? null,
        })),
      };
    });
  }

  async routerEvents(ctx: RequestContext) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const since = new Date(Date.now() - 7 * DAY);
      const totals = await tx
        .select({ kind: routerEvents.kind, n: count() })
        .from(routerEvents)
        .where(gte(routerEvents.at, since))
        .groupBy(routerEvents.kind);
      const rows = await tx
        .select({ e: routerEvents, code: projects.projectCode })
        .from(routerEvents)
        .leftJoin(projects, eq(projects.id, routerEvents.projectId))
        .orderBy(desc(routerEvents.at))
        .limit(100);
      return {
        since: since.toISOString(),
        totals: Object.fromEntries(totals.map((x) => [x.kind, x.n])),
        items: rows.map(({ e, code }) => ({
          id: e.id,
          projectCode: code,
          kind: e.kind,
          reason: e.reason,
          at: e.at.toISOString(),
        })),
      };
    });
  }
}

export const policyView = (p: Policy) => ({
  mode: p.mode,
  batchSize: p.batchSize,
  dailyMax: p.dailyMax,
  reviewIntervalMinutes: p.reviewIntervalMinutes,
  quietStartHour: p.quietStartHour,
  quietEndHour: p.quietEndHour,
  timezone: p.timezone,
  reminderOffsetsHours: p.reminderOffsetsHours as number[],
  allowedPanels: p.allowedPanels as string[],
  linkValidDays: p.linkValidDays,
  escalateRefusalPercent: p.escalateRefusalPercent,
  dripSize: p.dripSize,
  dripEveryMinutes: p.dripEveryMinutes,
  quietHoursBy: p.quietHoursBy as 'project' | 'country',
  marketTimezones: p.marketTimezones as Record<string, string>,
  speederPercent: p.speederPercent,
  deliveryChannel: p.deliveryChannel,
  memberTitle: p.memberTitle,
  memberPoints: p.memberPoints,
  escalatedAt: p.escalatedAt?.toISOString() ?? null,
  escalationReason: p.escalationReason,
  version: p.version,
  lastReviewAt: p.lastReviewAt?.toISOString() ?? null,
  updatedAt: p.updatedAt.toISOString(),
});

export const batchView = (b: Batch) => ({
  id: b.id,
  projectId: b.projectId,
  cellId: b.cellId,
  size: b.size,
  status: b.status,
  mode: b.mode,
  origin: b.origin,
  policyVersion: b.policyVersion,
  scheduledAt: b.scheduledAt?.toISOString() ?? null,
  approvedAt: b.approvedAt?.toISOString() ?? null,
  reason: b.reason,
  blockedReason: b.blockedReason,
  blockedText: b.blockedReason ? (REASON_TEXT[b.blockedReason] ?? b.blockedReason) : null,
  authorized: b.authorized,
  refused: b.refused,
  sent: b.sent,
  createdAt: b.createdAt.toISOString(),
  finishedAt: b.finishedAt?.toISOString() ?? null,
});
