import { HttpException, Inject, Injectable } from '@nestjs/common';
import type { AudienceCriteria, PanelCode, QuickPlan, QuickResult, QuickSetupRequest } from '@s360/contracts';
import { PanelCode as Panels, SOURCE_NAMES } from '@s360/contracts';
import { projectMarkets, projects, quotaCells, sourceConnections, withTenant, type Db, type Tx } from '@s360/db';
import { and, eq, isNull } from 'drizzle-orm';
import { AudienceService, type AudienceConnection } from '../audience/audience.service.js';
import type { MdCounts } from '../audience/madp/types.js';
import { audienceChecks, cellStates, MARKET_CELL, type CellState } from '../audience/quotas.js';
import { actorOf, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { DB } from '../db/db.module.js';
import { checkEntryHost } from '../ingestion/entry-link.js';
import { launchChecks, launchReadiness } from '../ingestion/launch.js';
import { transition } from '../ingestion/lifecycle.js';
import { homePanels, suggest } from './suggest.js';

/** MADP takes at most this many people in one hold. */
const MAX_HOLD = 5000;
const MAX_CAP = 100_000;
const HOLD_DAYS = 7;
/** MADP allows a service client about 120 calls a minute: beyond this many different audiences, counts are skipped. */
const MAX_COUNTS = 24;

const label = (c: CellState) =>
  c.sourceCellId === MARKET_CELL ? `${c.countryCode} · whole market` : `${c.countryCode} · ${c.name}`;
const capOf = (c: CellState) => c.inviteCap || Math.min(MAX_CAP, Math.max(1, c.suggestedCap));

/** What a Marketplace order puts on a quota cell, worked out before it is applied. */
export interface OrderCell {
  code: string;
  criteria: AudienceCriteria;
  allocation: number;
  inviteCap: number;
}
export interface OrderPreview {
  codes: string[];
  blockers: string[];
  cells: Map<string, OrderCell>;
}

@Injectable()
export class QuickService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly audience: AudienceService,
  ) {}

  private async load(tx: Tx, id: string, lock = false) {
    const q = tx.select().from(projects).where(eq(projects.id, id));
    const [p] = lock ? await q.for('update') : await q;
    if (!p) throw problem.notFound('No such project');
    const ms = (await this.audience.marketsOf(tx, id)).filter((m) => m.sourceStatus !== 'REMOVED');
    const cells = await cellStates(tx, id, ms);
    const mine = new Set(ms.filter((m) => m.vendorLinkId).map((m) => m.countryCode));
    return {
      p,
      ms,
      cells,
      open: cells.filter((c) => !c.removed && c.isOpen && mine.has(c.countryCode)),
      conn: await this.audience.active(tx),
    };
  }

  private readiness(ctx: RequestContext, s: Awaited<ReturnType<QuickService['load']>>) {
    return launchReadiness(s.p, launchChecks(s.p, s.ms, audienceChecks(s.ms, s.cells)), {
      permissions: ctx.permissions,
      madpConnected: !!s.conn,
      missingLinks: s.ms.filter((m) => m.vendorLinkId && !m.entryUrl).map((m) => m.countryCode),
    });
  }

  /** Audience for each cell nobody has chosen one for yet. Only reads from MADP. */
  private async suggestions(conn: AudienceConnection, s: Awaited<ReturnType<QuickService['load']>>) {
    const src = this.audience.sourceFor(conn);
    const seen = new Map<string, MdCounts | null>();
    const count = async (c: AudienceCriteria) => {
      const key = JSON.stringify(c);
      if (!seen.has(key)) seen.set(key, seen.size < MAX_COUNTS ? await this.audience.call(() => src.counts(c)) : null);
      return seen.get(key)!;
    };
    const { attributes } = s.open.some((c) => !c.criteria) ? await this.audience.catalogue(conn) : { attributes: [] };
    const out = [];
    for (const c of s.open) {
      const countries = [c.countryCode];
      if (c.criteria) {
        const criteria = c.criteria as AudienceCriteria;
        out.push({
          cell: c,
          chosen: true,
          criteria,
          basis: null,
          notes: [],
          counts: await count({ ...criteria, countries }),
        });
        continue;
      }
      const m = s.ms.find((x) => x.countryCode === c.countryCode);
      const g = suggest(
        {
          projectName: s.p.sourceName ?? s.p.name,
          category: s.p.category,
          targetGroup: m?.targetGroup ?? null,
          source: SOURCE_NAMES[s.p.source],
        },
        { group: c.groupName, name: c.name, isMarketCell: c.sourceCellId === MARKET_CELL },
        attributes,
      );
      // The panels that really have such people in this country; a small panel is counted as "suppressed", not zero.
      const cats = g.criteria.categories;
      const all = await count({ ...(cats ? { categories: cats } : {}), countries });
      const found = Panels.options.filter((p) => all?.byPanel.some((x) => x.key === p && (x.suppressed || !!x.value)));
      const panels: PanelCode[] = found.length ? found : homePanels(cats);
      const criteria: AudienceCriteria = { panels, ...g.criteria };
      out.push({
        cell: c,
        chosen: false,
        criteria,
        basis: g.basis,
        notes: g.notes,
        counts: await count({ ...criteria, countries }),
      });
    }
    return out;
  }

  async plan(ctx: RequestContext, id: string, order?: OrderPreview): Promise<QuickPlan> {
    const s = await withTenant(this.db, ctx.tenantId, (tx) => this.load(tx, id));
    // The Marketplace order goes on the project first, so what it chooses is what is shown.
    s.open = s.open.map((c) => {
      const o = order?.cells.get(c.id);
      return o ? { ...c, criteria: o.criteria, allocation: o.allocation, inviteCap: o.inviteCap } : c;
    });
    if (!s.conn) throw problem.conflict('no_audience_source', 'Connect MADP first (Integrations, MADP)');
    const all = await this.suggestions(s.conn, s);
    return {
      source: { name: s.conn.name, mode: s.conn.mode },
      marketplace: order?.codes ?? [],
      blockers: order?.blockers ?? [],
      cells: all.map(({ cell: c, chosen, criteria, basis, notes, counts }) => ({
        id: c.id,
        countryCode: c.countryCode,
        group: c.groupName,
        name: c.name,
        isMarketCell: c.sourceCellId === MARKET_CELL,
        needed: c.allocation,
        chosen: chosen && !order?.cells.has(c.id),
        criteria,
        basis: order?.cells.has(c.id) ? `Marketplace order ${order.cells.get(c.id)!.code}` : basis,
        notes,
        available: counts?.uniquePeople ?? null,
        held: c.held,
        cap: capOf(c),
        toHold: c.held ? 0 : Math.min(capOf(c), MAX_HOLD, counts?.uniquePeople ?? MAX_HOLD),
      })),
    };
  }

  /** Everything that could stop the set-up or launch, checked first, so a refusal changes nothing. */
  async precheck(ctx: RequestContext, id: string, body: QuickSetupRequest) {
    const before = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const s = await this.load(tx, id);
      const [source] = await tx.select().from(sourceConnections).where(eq(sourceConnections.id, s.p.connectionId));
      return { ...s, source };
    });
    if (!before.conn) throw problem.conflict('no_audience_source', 'Connect MADP first (Integrations, MADP)');
    if (['closed', 'source_hold'].includes(before.p.lifecycle))
      throw problem.conflict('project_stopped', 'This project is stopped; nothing can be set up');
    if (body.launch) {
      const r = this.readiness(ctx, before);
      if (!r) throw problem.conflict('invalid_transition', `This project is already ${before.p.lifecycle}`);
      if (!r.possible) throw problem.conflict('launch_checks', r.blockers.join(' '));
      const failing = r.skippable.filter((c) => !body.ignore.includes(c.key));
      if (failing.length) throw problem.conflict('launch_checks', failing.map((c) => c.text).join(' '));
      const missing = body.ignore.includes('entry_link') ? [] : r.missingLinks.filter((cc) => !body.entryLinks[cc]);
      if (missing.length) throw problem.conflict('entry_link', `Paste the entry link for ${missing.join(', ')}`);
    }
    const links = Object.entries(body.entryLinks);
    if (links.length && !ctx.permissions.includes('projects.manage'))
      throw problem.forbidden('permission_denied', 'Needs projects.manage');
    for (const [cc, url] of links) {
      if (!before.ms.some((m) => m.countryCode === cc && m.vendorLinkId))
        throw problem.badRequest(
          'not_a_vendor',
          `Samp360 DIY is not a vendor in ${cc} at ${SOURCE_NAMES[before.p.source]}`,
        );
      checkEntryHost(before.source, url);
    }
    return { before, conn: before.conn, links };
  }

  /**
   * Fills in what is missing, then launches when asked. Anything a person already set (audience, limit, held
   * people) stays as it is. Every step is audited under the person who pressed the button. No invitation is sent.
   */
  async run(ctx: RequestContext, id: string, body: QuickSetupRequest): Promise<QuickResult> {
    const { before, conn, links } = await this.precheck(ctx, id, body);
    const chosen = (await this.suggestions(conn, before)).filter((x) => !x.chosen);

    const count = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const now = await this.load(tx, id, true);
      const actor = actorOf(ctx);
      for (const [countryCode, entryUrl] of links) {
        const m = now.ms.find((x) => x.countryCode === countryCode)!;
        await tx
          .update(projectMarkets)
          .set({ entryUrl, entryApprovedBy: ctx.userId, entryApprovedAt: new Date(), updatedAt: new Date() })
          .where(eq(projectMarkets.id, m.id));
        await this.audit.write(tx, actor, {
          action: 'project.entry_link_approved',
          targetType: 'project',
          targetId: id,
          details: { countryCode, entryUrl, previous: m.entryUrl, via: 'quick_setup' },
        });
      }
      let n = 0;
      for (const x of chosen) {
        // Someone may have chosen an audience, or SampTrek changed the cell, while MADP was answering.
        const done = await tx
          .update(quotaCells)
          .set({ criteria: x.criteria, mappedBy: ctx.userId, mappedAt: new Date(), updatedAt: new Date() })
          .where(
            and(
              eq(quotaCells.id, x.cell.id),
              isNull(quotaCells.criteria),
              eq(quotaCells.conditionsHash, x.cell.conditionsHash),
            ),
          )
          .returning({ id: quotaCells.id });
        if (!done.length) continue;
        n++;
        await this.audit.write(tx, actor, {
          action: 'quota.mapped',
          targetType: 'quota_cell',
          targetId: x.cell.id,
          details: { projectId: id, cell: label(x.cell), criteria: x.criteria, basis: x.basis, via: 'quick_setup' },
        });
      }
      const caps: Record<string, number> = {};
      for (const c of now.open.filter((c) => !c.inviteCap)) {
        caps[c.id] = capOf(c);
        await tx
          .update(quotaCells)
          .set({ inviteCap: caps[c.id]!, updatedAt: new Date() })
          .where(eq(quotaCells.id, c.id));
      }
      if (Object.keys(caps).length)
        await this.audit.write(tx, actor, {
          action: 'allocation.updated',
          targetType: 'project',
          targetId: id,
          details: { caps, via: 'quick_setup' },
        });
      return n;
    });

    const problems: QuickResult['problems'] = [];
    let held = 0;
    const { open } = await withTenant(this.db, ctx.tenantId, (tx) => this.load(tx, id));
    for (const c of open.filter((c) => !c.held)) {
      try {
        const r = await this.audience.reserve(ctx, id, c.id, {
          count: Math.min(capOf(c), MAX_HOLD),
          expiresInDays: HOLD_DAYS,
        });
        held += r.held;
        if (!r.held) problems.push({ cell: label(c), detail: 'MADP would not hold anyone' });
      } catch (e) {
        if (!(e instanceof HttpException)) throw e;
        const res = e.getResponse() as { detail?: string };
        problems.push({ cell: label(c), detail: res.detail ?? e.message });
      }
    }
    const canSkip = problems.length > 0 && (held > 0 || open.some((c) => c.held > 0));
    if (!body.launch || (problems.length && !(canSkip && body.ignore.includes('audience'))))
      return { launched: false, chosen: count, held, problems, canSkip };
    await this.launch(ctx, id, body.ignore);
    return { launched: true, chosen: count, held, problems };
  }

  /**
   * Holds more people up to each quota's limit, e.g. after SampTrek released another batch of a live project. Nobody
   * is contacted. What MADP would not hold is returned, not thrown.
   */
  async holdMore(ctx: RequestContext, id: string, want?: Map<string, number>) {
    const { open } = await withTenant(this.db, ctx.tenantId, (tx) => this.load(tx, id));
    const problems: (QuickResult['problems'][number] & { id: string })[] = [];
    let held = 0;
    for (const c of open) {
      const room = (c.inviteCap ?? 0) - c.held;
      const count = Math.min(MAX_HOLD, room, want ? (want.get(c.id) ?? 0) : room);
      if (!c.criteria || count <= 0) continue;
      try {
        held += (await this.audience.reserve(ctx, id, c.id, { count, expiresInDays: HOLD_DAYS })).held;
      } catch (e) {
        if (!(e instanceof HttpException)) throw e;
        problems.push({
          id: c.id,
          cell: label(c),
          detail: (e.getResponse() as { detail?: string }).detail ?? e.message,
        });
      }
    }
    return { held, problems };
  }

  /** The same two moves, rules and audit entries as the lifecycle route: ready, then live. */
  private launch(ctx: RequestContext, id: string, ignore: string[]) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const { p, ms, cells } = await this.load(tx, id, true);
      const checks = launchChecks({ ...p, ignoredChecks: ignore }, ms, audienceChecks(ms, cells));
      // Only what really fails is kept, so a check that passes today still counts if it fails later.
      const ignored = checks.filter((c) => c.ignored).map((c) => c.key);
      let from = p.lifecycle;
      for (const action of from === 'imported' ? (['mark_ready', 'launch'] as const) : (['launch'] as const)) {
        const t = transition({ lifecycle: from, sourceStatus: p.sourceStatus }, action, ctx.permissions, checks);
        if (!t.ok) throw problem.conflict(t.code, t.detail);
        await this.audit.write(tx, actorOf(ctx), {
          action: 'project.lifecycle_changed',
          targetType: 'project',
          targetId: id,
          reason: 'One-click launch',
          details: { from, to: t.to, by: 'person', action, sourceStatus: p.sourceStatus, via: 'quick_setup', ignored },
        });
        from = t.to;
      }
      await tx
        .update(projects)
        .set({ lifecycle: from, ignoredChecks: ignored, updatedAt: new Date() })
        .where(eq(projects.id, id));
    });
  }
}
