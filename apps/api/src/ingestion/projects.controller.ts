import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  samptrekCode,
  SOURCE_NAMES,
  EntryLinkApproval,
  Lifecycle,
  LifecycleRequest,
  OutcomeStatus,
  outcomeSlug,
  type LaunchCheck,
  type LifecycleAction,
  type ProjectUpdate,
} from '@s360/contracts';
import {
  auditLogs,
  madpProjectStates,
  projectMarkets,
  projects,
  projectVersions,
  redirectHits,
  sourceConnections,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { actorOf, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ENV, type Env } from '../config.js';
import { DB } from '../db/db.module.js';
import { audienceChecks, cellStates } from '../audience/quotas.js';
import { AudienceService } from '../audience/audience.service.js';
import { launchChecks, launchReadiness } from './launch.js';
import { checkEntryHost } from './entry-link.js';
import { dispatchAllowed, marketDispatchAllowed, memberState, RULES, transition } from './lifecycle.js';
import { redirectPath } from './redirect.controller.js';

const ListQuery = z.object({
  /** One state or several, separated by commas. */
  lifecycle: z
    .string()
    .transform((s) => s.split(','))
    .pipe(z.array(Lifecycle).min(1).max(6))
    .optional(),
  q: z.string().trim().max(80).optional(),
});
const CC = /^[A-Z]{2}$/;

/** Lowest and highest of a market figure; null when no market has it. */
const range = (xs: (number | null)[]): [number, number] | null => {
  const n = xs.filter((x) => x != null);
  return n.length ? [Math.min(...n), Math.max(...n)] : null;
};

/** Projects per state. */
const tally = (rows: { lifecycle: Lifecycle; n: number }[]) => {
  const t: Partial<Record<Lifecycle, number>> = {};
  for (const r of rows) t[r.lifecycle] = (t[r.lifecycle] ?? 0) + r.n;
  return t;
};

type ProjectRow = typeof projects.$inferSelect;
type MarketRow = typeof projectMarkets.$inferSelect;

/**
 * The audit actions worth showing as news about a project, and what each one is called there. The index
 * audit_project_news holds the same actions: a new one here needs it there too, or the list turns slow.
 */
const KINDS: Record<string, ProjectUpdate['kind']> = {
  'project.imported': 'imported',
  'project.version_created': 'changed',
  'project.lifecycle_changed': 'state',
  'project.entry_link_approved': 'link',
  'invitations.batch_created': 'batch',
};

@Controller('projects')
export class ProjectsController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
    private readonly audience: AudienceService,
  ) {}

  @Get()
  @RequirePermissions('projects.read')
  async list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const filters = [eq(projects.tenantId, ctx.tenantId)];
      if (q.q)
        filters.push(
          or(
            ilike(projects.name, `%${q.q}%`),
            ilike(projects.projectCode, `%${samptrekCode(q.q)}%`),
            // Finds a project by the name it has at SampTrek, without showing that name.
            ilike(projects.sourceName, `%${q.q}%`),
          )!,
        );
      // Counted before the state filter, so every state shows how many it holds for this search.
      const perState = await tx
        .select({ lifecycle: projects.lifecycle, n: count() })
        .from(projects)
        .where(and(...filters))
        .groupBy(projects.lifecycle);
      const [totals] = await tx
        .select({
          vendorTarget: sql<number>`coalesce(sum(${projectMarkets.vendorTarget}), 0)::int`,
          vendorCompletes: sql<number>`coalesce(sum(${projectMarkets.vendorCompletes}), 0)::int`,
          /** The nearest end date still ahead, over projects that are not closed. */
          nextEndAt: sql<
            string | null
          >`to_char(min(${projects.fieldEndAt}) filter (where ${projects.fieldEndAt} >= now() and ${projects.lifecycle} <> 'closed') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
        })
        .from(projects)
        .leftJoin(
          projectMarkets,
          and(
            eq(projectMarkets.projectId, projects.id),
            isNotNull(projectMarkets.vendorLinkId),
            ne(projectMarkets.sourceStatus, 'REMOVED'),
          ),
        )
        .where(and(...filters));
      if (q.lifecycle) filters.push(inArray(projects.lifecycle, q.lifecycle));
      const rows = await tx
        .select()
        .from(projects)
        .where(and(...filters))
        .orderBy(desc(projects.updatedAt))
        .limit(200);
      const markets = rows.length
        ? await tx
            .select()
            .from(projectMarkets)
            .where(
              inArray(
                projectMarkets.projectId,
                rows.map((r) => r.id),
              ),
            )
        : [];
      return {
        counts: tally(perState),
        // Counted in the database, not from the items below, which stop at 200.
        totals: totals!,
        items: rows.map((p) => {
          const ms = markets.filter((m) => m.projectId === p.id && m.sourceStatus !== 'REMOVED');
          const mine = ms.filter((m) => m.vendorLinkId);
          return {
            ...this.summary(p),
            markets: ms.map((m) => m.countryCode),
            // What the client asked for, so the list answers it without opening the project.
            targetGroups: [
              ...new Set((mine.length ? mine : ms).flatMap((m) => (m.targetGroup ? [m.targetGroup] : []))),
            ],
            loiMinutes: range((mine.length ? mine : ms).map((m) => m.loiMinutes)),
            irPercent: range((mine.length ? mine : ms).map((m) => m.irPercent)),
            vendorTarget: mine.reduce((a, m) => a + (m.vendorTarget ?? 0), 0),
            vendorCompletes: mine.reduce((a, m) => a + (m.vendorCompletes ?? 0), 0),
          };
        }),
      };
    });
  }

  /** The latest news on all projects. It says a person did it, never who: that stays in the audit log. */
  @Get('updates')
  @RequirePermissions('projects.read')
  updates(@Ctx() ctx: RequestContext): Promise<{ items: ProjectUpdate[] }> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx
        .select({
          id: auditLogs.id,
          at: auditLogs.at,
          action: auditLogs.action,
          to: sql<string | null>`${auditLogs.details}->>'to'`,
          actorId: auditLogs.actorId,
          projectId: projects.id,
          projectCode: projects.projectCode,
          source: projects.source,
          projectName: projects.name,
        })
        .from(auditLogs)
        // By the project's own key, so the newest rows of the log are looked up one by one until there are enough.
        .innerJoin(
          projects,
          eq(
            projects.id,
            sql`(case ${auditLogs.targetType} when 'project' then ${auditLogs.targetId}
              when 'invitation_batch' then ${auditLogs.details}->>'projectId' end)::uuid`,
          ),
        )
        .where(
          and(
            inArray(auditLogs.action, Object.keys(KINDS)),
            // Launching passes through "ready" on its way to live; one line is enough.
            sql`${auditLogs.details}->>'to' is distinct from 'ready'`,
          ),
        )
        .orderBy(desc(auditLogs.at), desc(auditLogs.id))
        .limit(12);
      return {
        items: rows.map((r) => ({
          id: r.id,
          at: r.at.toISOString(),
          kind: KINDS[r.action]!,
          projectId: r.projectId,
          projectCode: r.projectCode,
          source: r.source,
          projectName: r.projectName,
          to: Lifecycle.safeParse(r.to).data ?? null,
          byPerson: !!r.actorId,
        })),
      };
    });
  }

  private summary(p: ProjectRow) {
    return {
      id: p.id,
      source: p.source,
      sourceProjectId: p.sourceProjectId,
      projectCode: p.projectCode,
      qaMode: p.qaMode,
      name: p.name,
      projectManagerName: p.projectManagerName,
      projectType: p.projectType,
      category: p.category,
      sourceStatus: p.sourceStatus,
      lifecycle: p.lifecycle,
      dispatchAllowed: dispatchAllowed(p),
      fieldStartAt: p.fieldStartAt?.toISOString() ?? null,
      fieldEndAt: p.fieldEndAt?.toISOString() ?? null,
      version: p.version,
      sourceUpdatedAt: p.sourceUpdatedAt?.toISOString() ?? null,
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  private async load(tx: Tx, id: string, lock = false) {
    const q = tx.select().from(projects).where(eq(projects.id, id)).limit(1);
    const [p] = lock ? await q.for('update') : await q;
    if (!p) throw problem.notFound('No such project');
    const ms = await tx
      .select()
      .from(projectMarkets)
      .where(eq(projectMarkets.projectId, id))
      .orderBy(asc(projectMarkets.countryCode));
    const live = ms.filter((m) => m.sourceStatus !== 'REMOVED');
    return { p, ms: live, audience: audienceChecks(live, await cellStates(tx, id, live)) };
  }

  private detail(
    ctx: RequestContext,
    p: ProjectRow,
    ms: MarketRow[],
    hits: { outcome: string; n: number }[],
    mode: string,
    audience: LaunchCheck[],
    madpConnected: boolean,
  ) {
    const checks = launchChecks(p, ms, audience);
    const base = this.env.PUBLIC_BASE_URL ?? this.env.WEB_ORIGIN;
    return {
      ...this.summary(p),
      sourceMode: mode,
      markets: ms.map((m) => ({
        countryCode: m.countryCode,
        language: m.language,
        targetGroup: m.targetGroup,
        sourceStatus: m.sourceStatus,
        loiMinutes: m.loiMinutes,
        irPercent: m.irPercent,
        targetCompletes: m.targetCompletes,
        completes: m.completes,
        isSupply360Vendor: !!m.vendorLinkId,
        vendorLinkStatus: m.vendorLinkStatus,
        vendorTarget: m.vendorTarget,
        vendorCompletes: m.vendorCompletes,
        entryUrl: m.entryUrl,
        entryApprovedAt: m.entryApprovedAt?.toISOString() ?? null,
        entryFrom: m.entryUrl ? (m.entryApprovedBy ? 'person' : p.source) : null,
        dispatchAllowed: marketDispatchAllowed(p, m),
      })),
      checks,
      launch: launchReadiness(p, checks, {
        permissions: ctx.permissions,
        madpConnected,
        missingLinks: ms.filter((m) => m.vendorLinkId && !m.entryUrl).map((m) => m.countryCode),
      }),
      actions: (Object.keys(RULES) as LifecycleAction[]).map((a) => {
        const t = transition(p, a, ctx.permissions, checks);
        return { action: a, allowed: t.ok, reason: t.ok ? null : t.detail };
      }),
      redirects: OutcomeStatus.options.map((s) => ({
        status: s,
        url: `${base}${redirectPath(ctx.tenantSlug, p.id, outcomeSlug(s))}`,
        hits: hits.find((h) => h.outcome === s)?.n ?? 0,
      })),
    };
  }

  @Get(':id')
  @RequirePermissions('projects.read')
  get(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const { p, ms, audience } = await this.load(tx, id);
      const hits = await tx
        .select({ outcome: redirectHits.outcome, n: count() })
        .from(redirectHits)
        .where(eq(redirectHits.projectId, id))
        .groupBy(redirectHits.outcome);
      const [c] = await tx
        .select({ mode: sourceConnections.mode })
        .from(sourceConnections)
        .where(eq(sourceConnections.id, p.connectionId));
      const [m] = await tx.select().from(madpProjectStates).where(eq(madpProjectStates.projectId, id));
      return {
        ...this.detail(ctx, p, ms, hits, c?.mode ?? 'fixture', audience, !!(await this.audience.active(tx))),
        // Null until members were invited through a LIVE MADP.
        members: m
          ? {
              wanted: memberState(p),
              state: m.state,
              name: m.name,
              confirmedAt: m.confirmedAt?.toISOString() ?? null,
              error: m.error,
            }
          : null,
      };
    });
  }

  @Get(':id/versions')
  @RequirePermissions('projects.read')
  versions(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      await this.load(tx, id);
      const rows = await tx
        .select()
        .from(projectVersions)
        .where(eq(projectVersions.projectId, id))
        .orderBy(desc(projectVersions.version))
        .limit(50);
      return {
        items: rows.map((v) => ({
          version: v.version,
          via: v.via,
          receivedAt: v.receivedAt.toISOString(),
          contentHash: v.contentHash,
        })),
      };
    });
  }

  /** People move a project through its lifecycle; every move needs a reason and lands in the audit log. */
  @Post(':id/lifecycle')
  @HttpCode(200)
  @RequirePermissions('projects.read')
  lifecycle(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(LifecycleRequest)) body: z.infer<typeof LifecycleRequest>,
  ) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const { p, ms, audience } = await this.load(tx, id, true);
      const t = transition(p, body.action, ctx.permissions, launchChecks(p, ms, audience));
      if (!t.ok) {
        if (t.code === 'permission_denied') throw problem.forbidden('permission_denied', t.detail);
        throw problem.conflict(t.code, t.detail);
      }
      const [row] = await tx
        .update(projects)
        .set({ lifecycle: t.to, updatedAt: new Date() })
        .where(eq(projects.id, id))
        .returning();
      await this.audit.write(tx, actorOf(ctx), {
        action: 'project.lifecycle_changed',
        targetType: 'project',
        targetId: id,
        reason: body.reason,
        details: { from: p.lifecycle, to: t.to, by: 'person', action: body.action, sourceStatus: p.sourceStatus },
      });
      return this.summary(row!);
    });
  }

  /** SampTrek's API does not send vendor entry links yet, so a person can paste Samp360 DIY's own. */
  @Put(':id/markets/:cc/entry-link')
  @RequirePermissions('projects.manage')
  entryLink(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('cc') cc: string,
    @Body(new ZodPipe(EntryLinkApproval)) body: z.infer<typeof EntryLinkApproval>,
  ) {
    if (!CC.test(cc)) throw problem.notFound('No such market');
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const { p, ms } = await this.load(tx, id, true);
      const m = ms.find((x) => x.countryCode === cc);
      if (!m) throw problem.notFound('No such market');
      if (!m.vendorLinkId)
        throw problem.conflict(
          'not_a_vendor',
          `Samp360 DIY is not a vendor in this market at ${SOURCE_NAMES[p.source]}`,
        );
      const [c] = await tx.select().from(sourceConnections).where(eq(sourceConnections.id, p.connectionId));
      checkEntryHost(c, body.entryUrl);
      await tx
        .update(projectMarkets)
        .set({
          entryUrl: body.entryUrl,
          entryApprovedBy: ctx.userId,
          entryApprovedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(projectMarkets.id, m.id));
      await this.audit.write(tx, actorOf(ctx), {
        action: 'project.entry_link_approved',
        targetType: 'project',
        targetId: id,
        details: { countryCode: cc, entryUrl: body.entryUrl, previous: m.entryUrl },
      });
      return { countryCode: cc, entryUrl: body.entryUrl };
    });
  }
}
