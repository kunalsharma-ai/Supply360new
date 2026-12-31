import { Inject, Injectable, Logger } from '@nestjs/common';
import { supplyCode, type AutopilotUpdate } from '@s360/contracts';
import {
  autopilotActions,
  autopilotSettings,
  invitations,
  notifications,
  projectMarkets,
  projects,
  qualityFlags,
  quotaCells,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { and, asc, desc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm';
import { actorOf, AuditService, type Actor } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { DB } from '../db/db.module.js';
import { ExecutionService } from '../execution/execution.service.js';
import { DROPOUT, RecontactService } from '../fieldwork/recontact.service.js';
import { fieldEnd } from '../ingestion/launch.js';
import { behindSchedule, completionRate, qualityTrips } from './pacing.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BAD = ['quality_fail', 'security_reject', 'duplicate'];
/** Reinvites per project per Autopilot pass, so one pass never floods MADP. */
const REINVITES_PER_PASS = 200;

export const AUTOPILOT_DEFAULTS = {
  enabled: false,
  pace: 'even' as const,
  maxWaveSize: 500,
  excludeQualityFailPercent: 50,
  autoReinvite: true,
  reinviteAfterHours: 48,
  behindAlertPercent: 15,
  pauseQualityPercent: 20,
};

/** What Autopilot does not do, said on screen so nobody assumes it. */
export const AUTOPILOT_LIMITS = [
  'Invites only real panel members held through MADP; it never creates respondents or answers.',
  'Works on top of automatic mode and inside the execution policy: batch size, daily maximum, quiet hours, kill switch.',
  'Reinvites at most 3 times per person, a day apart, never after a final outcome.',
  'Straightlining needs the answers, which only the survey platform has; Autopilot checks speeders, quality fails, duplicates and security rejects.',
  'Nothing reaches members until MADP sending is switched on by the owner.',
];

const systemActor = (tenantId: string): Actor => ({ tenantId, userId: null, email: 'autopilot', correlationId: null });

/**
 * Autopilot: grows real completes on a project without a person sizing every batch. Settings, the per-project
 * view, and the scheduler pass (quality pause, behind-schedule alert, automatic reinvites). Wave sizing and the
 * best-responders-first order live in ExecutionService.plan, so every wave goes through the same checks as a
 * person's batch.
 */
@Injectable()
export class AutopilotService {
  private readonly log = new Logger('Autopilot');

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly exec: ExecutionService,
    private readonly recontact: RecontactService,
    private readonly audit: AuditService,
  ) {}

  private async project(tx: Tx, id: string) {
    const [p] = await tx.select().from(projects).where(eq(projects.id, id));
    if (!p) throw problem.notFound('No such project');
    return p;
  }

  private action(tx: Tx, tenantId: string, projectId: string, kind: string, summary: string, details: object = {}) {
    return tx.insert(autopilotActions).values({ tenantId, projectId, kind, summary, details });
  }

  private notify(tx: Tx, tenantId: string, kind: string, severity: string, title: string, body: string, link: string) {
    return tx.insert(notifications).values({ tenantId, userId: null, kind, severity, title, body, link });
  }

  // ───────────────────────────── settings ─────────────────────────────

  async update(ctx: RequestContext, projectId: string, body: AutopilotUpdate) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const p = await this.project(tx, projectId);
      const policy = await this.exec.policyOf(tx, projectId);
      const prev = await this.exec.autopilotOf(tx, projectId);
      if (body.enabled) {
        if (!ctx.permissions.includes('execution.approve'))
          throw problem.forbidden('approval_required', 'Turning Autopilot on needs the execution.approve permission');
        if (!policy || policy.mode !== 'auto')
          throw problem.conflict(
            'needs_auto_mode',
            'Autopilot runs on top of automatic mode: set the execution policy to Automatic first',
          );
        if (p.qaMode === 'synthetic_qa_only')
          throw problem.conflict(
            'qa_mode_synthetic_only',
            'This project is synthetic QA only, so it has no human invitations',
          );
      }
      const values = {
        enabled: body.enabled,
        pace: body.pace,
        maxWaveSize: body.maxWaveSize,
        excludeQualityFailPercent: body.excludeQualityFailPercent,
        autoReinvite: body.autoReinvite,
        reinviteAfterHours: body.reinviteAfterHours,
        behindAlertPercent: body.behindAlertPercent,
        pauseQualityPercent: body.pauseQualityPercent,
        // Saving again is how a person resumes Autopilot after it paused itself.
        pausedAt: null,
        pausedReason: null,
        version: (prev?.version ?? 0) + 1,
        updatedBy: ctx.userId,
        updatedAt: new Date(),
      };
      const [row] = await tx
        .insert(autopilotSettings)
        .values({ projectId, tenantId: ctx.tenantId, ...values })
        .onConflictDoUpdate({ target: autopilotSettings.projectId, set: values })
        .returning();
      // A saved Autopilot looks at the project at the next scheduler pass.
      if (body.enabled && policy) await this.exec.touchReview(tx, projectId);
      const action =
        !prev?.enabled && body.enabled
          ? 'autopilot.enabled'
          : prev?.enabled && !body.enabled
            ? 'autopilot.disabled'
            : 'autopilot.updated';
      await this.audit.write(tx, actorOf(ctx), {
        action,
        targetType: 'project',
        targetId: projectId,
        reason: body.reason,
        details: {
          from: prev ? settingsView(prev) : null,
          to: { ...values, updatedAt: undefined },
          resumedFrom: prev?.pausedReason ?? null,
        },
      });
      await this.action(
        tx,
        ctx.tenantId,
        projectId,
        'settings',
        `${ctx.name} ${action === 'autopilot.enabled' ? 'turned Autopilot on' : action === 'autopilot.disabled' ? 'turned Autopilot off' : 'changed Autopilot'}: ${body.reason}`,
        { version: values.version },
      );
      return settingsView(row!);
    });
  }

  // ───────────────────────────── reads ─────────────────────────────

  async view(ctx: RequestContext, projectId: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const p = await this.project(tx, projectId);
      const policy = await this.exec.policyOf(tx, projectId);
      const ap = await this.exec.autopilotOf(tx, projectId);
      const now = new Date();
      const cells = await tx
        .select()
        .from(quotaCells)
        .where(and(eq(quotaCells.projectId, projectId), eq(quotaCells.removed, false)))
        .orderBy(asc(quotaCells.countryCode), asc(quotaCells.name));
      const progress = await this.exec.progressOf(tx, projectId, cells, now);
      const cellRows = [];
      let target = 0;
      let completes = 0;
      for (const c of cells) {
        const prog = progress.get(c.id)!;
        cellRows.push({
          id: c.id,
          countryCode: c.countryCode,
          name: c.name,
          isOpen: c.isOpen,
          mapped: !!c.criteria,
          target: prog.target,
          completes: prog.completes,
          sent: prog.sent,
          outstanding: prog.outstanding,
          ratePercent:
            Math.round(completionRate({ completes: prog.completes, sent: prog.sent, prior: 0.045 }) * 1000) / 10,
        });
        if (c.allocationTarget) {
          target += prog.target;
          completes += prog.completes;
        }
      }
      const totals = await this.projectTotals(tx, projectId);
      if (!target) ({ target, completes } = totals);
      const sched = behindSchedule({ target, completes, fieldStart: p.fieldStartAt, fieldEnd: fieldEnd(p), now });
      const delivery = await tx
        .select({ status: invitations.deliveryStatus, n: sql<number>`count(*)::int` })
        .from(invitations)
        .where(and(eq(invitations.projectId, projectId), sql`${invitations.sentAt} is not null`))
        .groupBy(invitations.deliveryStatus);
      const quality = await this.quality(tx, projectId, now);
      const actions = await tx
        .select()
        .from(autopilotActions)
        .where(eq(autopilotActions.projectId, projectId))
        .orderBy(desc(autopilotActions.at))
        .limit(50);
      return {
        projectId,
        projectCode: p.projectCode,
        name: p.name,
        lifecycle: p.lifecycle,
        mode: policy?.mode ?? null,
        deliveryChannel: policy?.deliveryChannel ?? 'email',
        canRun: policy?.mode === 'auto' && p.qaMode !== 'synthetic_qa_only',
        settings: ap
          ? settingsView(ap)
          : { ...AUTOPILOT_DEFAULTS, pausedAt: null, pausedReason: null, lastRunAt: null, version: 0, updatedAt: null },
        status: !ap?.enabled
          ? 'off'
          : ap.pausedAt
            ? 'paused'
            : policy?.mode !== 'auto'
              ? 'waiting_for_auto_mode'
              : 'running',
        progress: {
          target,
          completes,
          expectedByNow: Math.round(sched.expected),
          behindPercent: sched.behindPercent,
          elapsedPercent: Math.round(sched.elapsedShare * 100),
          fieldEndAt: p.fieldEndAt?.toISOString() ?? null,
        },
        cells: cellRows,
        lastPlan: ap?.lastPlan ?? null,
        delivery: Object.fromEntries(delivery.map((d) => [d.status ?? 'awaiting_report', d.n])),
        quality,
        actions: actions.map((a) => ({ id: a.id, kind: a.kind, summary: a.summary, at: a.at.toISOString() })),
        limits: AUTOPILOT_LIMITS,
      };
    });
  }

  /** Every project with Autopilot settings, for the Automation overview. */
  async overview(ctx: RequestContext) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx
        .select({ a: autopilotSettings, code: projects.projectCode, name: projects.name })
        .from(autopilotSettings)
        .innerJoin(projects, eq(projects.id, autopilotSettings.projectId))
        .orderBy(asc(projects.projectCode));
      return {
        items: rows.map((r) => ({
          projectId: r.a.projectId,
          projectCode: r.code,
          name: r.name,
          enabled: r.a.enabled,
          paused: !!r.a.pausedAt,
          pausedReason: r.a.pausedReason,
          lastRunAt: r.a.lastRunAt?.toISOString() ?? null,
        })),
      };
    });
  }

  private async projectTotals(tx: Tx, projectId: string) {
    const [m] = await tx
      .select({
        target: sql<number>`coalesce(sum(coalesce(${projectMarkets.vendorTarget}, ${projectMarkets.targetCompletes})), 0)::int`,
      })
      .from(projectMarkets)
      .where(eq(projectMarkets.projectId, projectId));
    const [c] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(invitations)
      .where(and(eq(invitations.projectId, projectId), eq(invitations.outcome, 'complete')));
    return { target: m?.target ?? 0, completes: c?.n ?? 0 };
  }

  /** Outcomes of the last day and how many failed or were flagged (speeders, duplicates, security). */
  private async quality(tx: Tx, projectId: string, now: Date) {
    const since = new Date(now.getTime() - DAY);
    const [r] = await tx
      .select({
        total: sql<number>`count(*)::int`,
        bad: sql<number>`count(*) filter (where ${invitations.outcome} in ('quality_fail', 'security_reject', 'duplicate')
          or exists (select 1 from ${qualityFlags} f where f.invitation_id = ${invitations.id} and f.kind = 'speeder'))::int`,
        speeders: sql<number>`count(*) filter (where exists (select 1 from ${qualityFlags} f where f.invitation_id = ${invitations.id} and f.kind = 'speeder'))::int`,
      })
      .from(invitations)
      .where(and(eq(invitations.projectId, projectId), gte(invitations.outcomeAt, since)));
    const total = r?.total ?? 0;
    const bad = r?.bad ?? 0;
    return {
      since: since.toISOString(),
      outcomes: total,
      failedOrFlagged: bad,
      speeders: r?.speeders ?? 0,
      badPercent: total ? Math.round((bad * 100) / total) : 0,
    };
  }

  // ───────────────────────────── the scheduler pass ─────────────────────────────

  async tick(tenantId: string, now = new Date()) {
    const pilots = await withTenant(this.db, tenantId, (tx) =>
      tx.select().from(autopilotSettings).where(eq(autopilotSettings.enabled, true)),
    );
    let reinvited = 0;
    for (const ap of pilots) {
      try {
        reinvited += await this.runOne(tenantId, ap.projectId, now);
      } catch (e) {
        this.log.warn(`project ${ap.projectId}: ${(e as Error).message}`);
      }
    }
    return { projects: pilots.length, reinvited };
  }

  private async runOne(tenantId: string, projectId: string, now: Date): Promise<number> {
    const todo = await withTenant(this.db, tenantId, async (tx) => {
      const ap = await this.exec.autopilotOf(tx, projectId);
      if (!ap?.enabled) return null;
      const p = await this.project(tx, projectId);
      const policy = await this.exec.policyOf(tx, projectId);
      const link = `/automation?project=${projectId}`;

      // 1. Quality: pause the waves when too much of the last day failed or was flagged.
      if (!ap.pausedAt) {
        const q = await this.quality(tx, projectId, now);
        if (qualityTrips(q.outcomes, q.failedOrFlagged, ap.pauseQualityPercent)) {
          const why = `${q.failedOrFlagged} of the last ${q.outcomes} outcomes failed quality or were flagged (${q.badPercent} %, limit ${ap.pauseQualityPercent} %)`;
          await tx
            .update(autopilotSettings)
            .set({ pausedAt: now, pausedReason: why })
            .where(eq(autopilotSettings.projectId, projectId));
          await this.action(tx, tenantId, projectId, 'quality_pause', `Paused: ${why}`, q);
          await this.notify(
            tx,
            tenantId,
            'autopilot.quality_pause',
            'critical',
            `Autopilot paused ${supplyCode(p.projectCode)}`,
            `${why}. No new waves or reinvites until someone reviews the flags and saves Autopilot again.`,
            link,
          );
          await this.audit.write(tx, systemActor(tenantId), {
            action: 'autopilot.paused',
            targetType: 'project',
            targetId: projectId,
            details: q,
          });
          ap.pausedAt = now;
        }
      }

      // 2. Behind schedule: at most one alert a day per project.
      const totals = await this.projectTotals(tx, projectId);
      const sched = behindSchedule({ ...totals, fieldStart: p.fieldStartAt, fieldEnd: fieldEnd(p), now });
      if (
        sched.elapsedShare >= 0.1 &&
        sched.behindPercent >= ap.behindAlertPercent &&
        (!ap.lastBehindAlertAt || now.getTime() - ap.lastBehindAlertAt.getTime() >= DAY)
      ) {
        const why = `${totals.completes} of ${totals.target} completes with ${Math.round(sched.elapsedShare * 100)} % of the field time gone; about ${Math.round(sched.expected)} were expected by now (${sched.behindPercent} % behind)`;
        await tx
          .update(autopilotSettings)
          .set({ lastBehindAlertAt: now })
          .where(eq(autopilotSettings.projectId, projectId));
        await this.action(tx, tenantId, projectId, 'behind_schedule', why, { ...totals, ...sched });
        await this.notify(
          tx,
          tenantId,
          'autopilot.behind_schedule',
          'warning',
          `${supplyCode(p.projectCode)} is behind schedule`,
          `${why}. Autopilot is sizing bigger waves; if the cells run out of people held, hold more in Audience.`,
          link,
        );
      }

      // 3. Reinvites of dropouts who started or clicked but did not finish, after the wait, within the limits.
      if (ap.pausedAt || !ap.autoReinvite || policy?.mode !== 'auto') return null;
      const wait = new Date(now.getTime() - ap.reinviteAfterHours * HOUR);
      const rows = await tx
        .select({ id: invitations.id })
        .from(invitations)
        .where(
          and(
            eq(invitations.projectId, projectId),
            or(DROPOUT.not_started, DROPOUT.not_finished, DROPOUT.partial, DROPOUT.technical_error),
            lte(invitations.sentAt, wait),
            isNull(invitations.bouncedAt),
            sql`${invitations.reinviteCount} < 3`,
            or(isNull(invitations.lastReinvitedAt), lte(invitations.lastReinvitedAt, wait)),
          ),
        )
        .orderBy(asc(invitations.sentAt))
        .limit(REINVITES_PER_PASS);
      return rows.map((r) => r.id);
    });
    if (!todo?.length) return 0;
    const r = await this.recontact.reinviteAs(tenantId, systemActor(tenantId), projectId, {
      invitationIds: todo,
      reason: 'Autopilot: dropouts who clicked or started but did not finish',
    });
    if (r.reinvited || r.stopped)
      await withTenant(this.db, tenantId, (tx) =>
        this.action(
          tx,
          tenantId,
          projectId,
          'reinvite',
          r.stopped
            ? `Reinvites stopped: ${r.stoppedText ?? r.stopped}`
            : `Reinvited ${r.reinvited} dropouts${r.refused ? `; MADP turned ${r.refused} away` : ''}`,
          { reinvited: r.reinvited, refused: r.refused, skipped: r.skipped },
        ),
      );
    return r.reinvited;
  }
}

export const settingsView = (a: typeof autopilotSettings.$inferSelect) => ({
  enabled: a.enabled,
  pace: a.pace,
  maxWaveSize: a.maxWaveSize,
  excludeQualityFailPercent: a.excludeQualityFailPercent,
  autoReinvite: a.autoReinvite,
  reinviteAfterHours: a.reinviteAfterHours,
  behindAlertPercent: a.behindAlertPercent,
  pauseQualityPercent: a.pauseQualityPercent,
  pausedAt: a.pausedAt?.toISOString() ?? null,
  pausedReason: a.pausedReason,
  lastRunAt: a.lastRunAt?.toISOString() ?? null,
  version: a.version,
  updatedAt: a.updatedAt.toISOString(),
});
