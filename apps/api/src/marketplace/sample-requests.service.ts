import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import {
  MARKETPLACE_DEFAULTS,
  MarketplaceSettings,
  SAMPLE_REQUEST_STATES,
  type AttributeMatchPut,
  type AudienceCriteria,
  type QuickResult,
  type QuickSetupRequest,
  type SampleRequestState,
} from '@s360/contracts';
import {
  attributeMatches,
  projectMarkets,
  projects,
  quotaCells,
  reservedRefs,
  sampleRequests,
  settings,
  sourceConnections,
  tenants,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { and, asc, desc, eq, gt, isNull } from 'drizzle-orm';
import { actorOf, AuditService, type Actor } from '../audit/audit.service.js';
import { AudienceService } from '../audience/audience.service.js';
import type { MdAttributes } from '../audience/madp/types.js';
import { allocate, suggestedCap } from '../audience/quotas.js';
import { problem } from '../common/problem.js';
import type { RequestContext } from '../common/context.js';
import { QUICK_LAUNCH_PERMISSIONS } from '../ingestion/launch.js';
import { QuickService, type OrderPreview } from '../quick/quick.service.js';
import { DB } from '../db/db.module.js';
import { SourceError, type ProjectSource } from '../ingestion/adapter.js';
import { createHash } from 'node:crypto';
import { stableJson } from '../ingestion/normalize.js';
import type { StSampleRequest } from '../ingestion/samptrek/types.js';
import { criteriaOf, exactMatch, type Match, type RequestAttribute } from './matching.js';

type Row = typeof sampleRequests.$inferSelect;
type Connection = { id: string; tenantId: string };
interface Wave {
  wave: number;
  released: boolean;
  releasedAt: string | null;
  markets: { countryCode: string; completes: number }[];
}
interface MarketRow {
  countryCode: string;
  completes: number;
  released: number;
  loi?: number | null;
  ir?: number | null;
  cpi?: number | null;
  currency?: string | null;
}

/**
 * The Marketplace answers a SampTrek quota cell stands for (exact quotas of a launch): one condition for a single
 * attribute, several for a nested cell (e.g. Male × 18-34). Null for other cells.
 */
export function marketplaceConditions(conditions: unknown): { panel: string; key: string; values: string[] }[] | null {
  if (!Array.isArray(conditions) || !conditions.length) return null;
  const out: { panel: string; key: string; values: string[] }[] = [];
  for (const raw of conditions) {
    const c = raw as Record<string, unknown> | null;
    if (
      !c ||
      c.source !== 'marketplace' ||
      typeof c.key !== 'string' ||
      typeof c.panel !== 'string' ||
      !Array.isArray(c.values)
    )
      return null;
    out.push({ panel: c.panel, key: c.key, values: c.values.filter((v): v is string => typeof v === 'string') });
  }
  return out;
}

/** The first Marketplace answer of a cell (kept for callers that need one). */
export function marketplaceCondition(conditions: unknown): { panel: string; key: string; values: string[] } | null {
  return marketplaceConditions(conditions)?.[0] ?? null;
}

const SETTINGS_KEY = 'marketplace.sample_requests';
const system = (tenantId: string): Actor => ({
  tenantId,
  userId: null,
  email: 'system:marketplace',
  correlationId: null,
});
/** Postgres returns jsonb keys in its own order, so plain JSON.stringify would call an unchanged audience different. */
const same = (a: unknown, b: unknown) => stableJson(a ?? null) === stableJson(b ?? null);

/**
 * SampTrek Marketplace sample requests: read on every SampTrek sync, matched to MADP attributes, and applied to the
 * project's quota cells (audience criteria, Samp360 DIY target per batch, a cap on people held). Every step runs
 * automatically or waits for a person, per the tenant's settings. Invitations then go out through the project's own
 * execution mode; nothing here sends anything.
 */
/** Why a sync read no sample requests although it worked. Shown on the SampTrek Integration and Sample Requests pages. */
export const NO_SCOPE_NOTE =
  'The SampTrek key has no marketplace:read permission, so sample requests are not read. Create a new key in SampTrek with marketplace:read and paste it with Replace key.';
export const NO_ENDPOINT_NOTE =
  'This SampTrek has no sample requests endpoint yet (it runs a version from before the Marketplace), so sample requests are not read. Update SampTrek.';

@Injectable()
export class SampleRequestsService {
  private readonly log = new Logger('SampleRequests');

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audience: AudienceService,
    private readonly audit: AuditService,
    private readonly quick: QuickService,
  ) {}

  // ─── Settings ───

  async settingsOf(tx: Tx): Promise<MarketplaceSettings> {
    const [s] = await tx.select().from(settings).where(eq(settings.key, SETTINGS_KEY));
    const parsed = MarketplaceSettings.safeParse(s?.value);
    return parsed.success ? parsed.data : MARKETPLACE_DEFAULTS;
  }

  async saveSettings(tenantId: string, actor: Actor, value: MarketplaceSettings) {
    await withTenant(this.db, tenantId, async (tx) => {
      const before = await this.settingsOf(tx);
      await tx
        .insert(settings)
        .values({ tenantId, key: SETTINGS_KEY, value, updatedBy: actor.userId })
        .onConflictDoUpdate({
          target: [settings.tenantId, settings.key],
          set: { value, updatedBy: actor.userId, updatedAt: new Date() },
        });
      await this.audit.write(tx, actor, {
        action: 'marketplace.settings_updated',
        targetType: 'settings',
        targetId: SETTINGS_KEY,
        details: { before, after: value },
      });
    });
    await this.runAutomatic(tenantId);
    return value;
  }

  // ─── Reading from SampTrek ───

  /**
   * Called after each SampTrek sync. A SampTrek without the Marketplace (404) or a key without marketplace:read
   * (403) is not an error for the project sync: it is reported in `note`.
   */
  async syncFrom(conn: Connection, src: ProjectSource): Promise<{ seen: number; note: string | null }> {
    if (!src.listSampleRequests) return { seen: 0, note: null };
    let list: StSampleRequest[] | null;
    try {
      const since = await withTenant(this.db, conn.tenantId, async (tx) => {
        const [r] = await tx
          .select({ at: sampleRequests.sourceUpdatedAt })
          .from(sampleRequests)
          .where(eq(sampleRequests.connectionId, conn.id))
          .orderBy(desc(sampleRequests.sourceUpdatedAt))
          .limit(1);
        return r?.at;
      });
      list = await src.listSampleRequests({ updatedSince: since });
    } catch (e) {
      if (e instanceof SourceError && e.status === 403)
        return {
          seen: 0,
          note: NO_SCOPE_NOTE,
        };
      throw e;
    }
    if (!list) return { seen: 0, note: NO_ENDPOINT_NOTE };
    for (const r of list) await withTenant(this.db, conn.tenantId, (tx) => this.upsert(tx, conn, r));
    await this.link(conn.tenantId);
    await this.runAutomatic(conn.tenantId);
    return { seen: list.length, note: null };
  }

  private async upsert(tx: Tx, conn: Connection, r: StSampleRequest) {
    const plan: Wave[] = (r.plan ?? []).map((w) => ({
      wave: w.wave,
      released: w.released,
      releasedAt: w.releasedAt ?? null,
      markets: w.markets.map((m) => ({ countryCode: m.countryCode, completes: m.completes })),
    }));
    const value = {
      sourceProjectCode: r.project?.projectCode ?? '',
      sourceStatus: r.status,
      launchType: r.type,
      audience: { key: r.audience.key, segment: r.audience.segment, name: r.audience.name },
      attributes: r.attributes.map((a) => ({
        panel: a.panel,
        key: a.key,
        name: a.name,
        values: a.values,
        quota: a.quota ?? 'target',
        targets: a.targets ?? null,
        min: a.min ?? null,
        max: a.max ?? null,
      })),
      markets: r.markets.map((m) => ({
        countryCode: m.countryCode,
        completes: m.completes,
        released: m.released,
        loi: m.loi ?? null,
        ir: m.ir ?? null,
        cpi: m.cpi ?? null,
        currency: m.currency ?? null,
      })),
      plan,
      released: r.released,
      sourceUpdatedAt: new Date(r.updatedAt),
    };
    const hash = createHash('sha256').update(stableJson(value)).digest('hex');
    const [prev] = await tx
      .select()
      .from(sampleRequests)
      .where(and(eq(sampleRequests.connectionId, conn.id), eq(sampleRequests.code, r.code)));
    if (prev?.contentHash === hash) return;
    if (prev && !same(prev.attributes, value.attributes) && prev.applied > 0)
      this.log.warn(`${r.code}: attributes changed at SampTrek after it was applied`);
    await tx
      .insert(sampleRequests)
      .values({ tenantId: conn.tenantId, connectionId: conn.id, code: r.code, ...value, contentHash: hash })
      .onConflictDoUpdate({
        target: [sampleRequests.tenantId, sampleRequests.connectionId, sampleRequests.code],
        set: { ...value, contentHash: hash, updatedAt: new Date() },
      });
    await this.audit.write(
      tx,
      { tenantId: conn.tenantId, userId: null, email: 'system:samptrek' },
      {
        action: prev ? 'sample_request.updated' : 'sample_request.received',
        targetType: 'sample_request',
        targetId: r.code,
        details: { status: r.status, released: r.released, waves: plan.length },
      },
    );
    // Stopped at SampTrek after Samp360 DIY applied it: pause the project so no more invitations go out.
    if (prev && prev.sourceStatus === 'OPEN' && r.status === 'CANCELLED' && prev.projectId && prev.applied > 0) {
      const [p] = await tx.select().from(projects).where(eq(projects.id, prev.projectId));
      if (p?.lifecycle === 'live') {
        await tx.update(projects).set({ lifecycle: 'paused', updatedAt: new Date() }).where(eq(projects.id, p.id));
        await this.audit.write(tx, system(conn.tenantId), {
          action: 'project.paused',
          targetType: 'project',
          targetId: p.id,
          reason: `Sample request ${r.code} was stopped at SampTrek`,
        });
      }
    }
  }

  /** Links requests to the Samp360 DIY project once SampTrek's project has been imported. */
  private async link(tenantId: string) {
    await withTenant(this.db, tenantId, async (tx) => {
      const open = await tx.select().from(sampleRequests).where(isNull(sampleRequests.projectId));
      for (const r of open) {
        const [p] = await tx
          .select({ id: projects.id })
          .from(projects)
          .where(and(eq(projects.connectionId, r.connectionId), eq(projects.projectCode, r.sourceProjectCode)));
        if (p) await tx.update(sampleRequests).set({ projectId: p.id }).where(eq(sampleRequests.id, r.id));
      }
    });
  }

  // ─── Matching ───

  private async matchesOf(tx: Tx): Promise<Map<string, Match & { matchedBy: string }>> {
    const rows = await tx.select().from(attributeMatches);
    return new Map(
      rows.map((m) => [
        `${m.panel}/${m.sourceKey}`,
        { madpKey: m.madpKey, values: m.values as Record<string, string[]>, matchedBy: m.matchedBy },
      ]),
    );
  }

  private async catalogue(tx: Tx): Promise<MdAttributes | null> {
    const conn = await this.audience.active(tx);
    if (!conn) return null;
    return this.audience.call(() => this.audience.sourceFor(conn).attributes());
  }

  /** A match covers the attribute when every chosen panel value has MADP values. */
  private covers(a: RequestAttribute, m: Match | undefined) {
    return !!m && a.values.every((v) => (m.values[v]?.length ?? 0) > 0);
  }

  /** Every panel attribute in open requests, with its match (or Samp360 DIY's same-name suggestion). */
  async attributes(tenantId: string) {
    return withTenant(this.db, tenantId, async (tx) => {
      const rows = await tx.select().from(sampleRequests).where(eq(sampleRequests.sourceStatus, 'OPEN'));
      const matches = await this.matchesOf(tx);
      let madp: MdAttributes | null = null;
      try {
        madp = await this.catalogue(tx);
      } catch {
        madp = null;
      }
      const all = new Map<string, RequestAttribute & { requests: string[] }>();
      for (const r of rows)
        for (const a of r.attributes as RequestAttribute[]) {
          const k = `${a.panel}/${a.key}`;
          const cur = all.get(k) ?? { panel: a.panel, key: a.key, name: a.name, values: [], requests: [] };
          cur.values = [...new Set([...cur.values, ...a.values])];
          cur.requests.push(r.code);
          all.set(k, cur);
        }
      return {
        madpConnected: !!madp,
        madp: (madp?.attributes ?? [])
          .filter((m) => m.sensitivity !== 'special_category')
          .map((m) => ({
            key: m.key,
            label: m.label,
            values: m.values ?? [],
            options: m.options ?? [],
            approvedMappings: m.approvedMappings ?? null,
          })),
        attributes: [...all.values()].map((a) => {
          const m = matches.get(`${a.panel}/${a.key}`);
          return {
            ...a,
            match: m ?? null,
            complete: this.covers(a, m),
            suggestion: madp && !this.covers(a, m) ? exactMatch(a, madp) : null,
          };
        }),
      };
    });
  }

  async putMatch(tenantId: string, actor: Actor, panel: string, sourceKey: string, body: AttributeMatchPut) {
    await withTenant(this.db, tenantId, async (tx) => {
      const conn = await this.audience.activeOrThrow(tx);
      const madpValues = [...new Set(Object.values(body.values).flat())];
      await this.audience.validateForSave(conn, { attributes: [{ key: body.madpKey, values: madpValues }] });
      await this.saveMatch(tx, actor, panel, sourceKey, body, 'person');
    });
    await this.runAutomatic(tenantId);
    return { panel, key: sourceKey, ...body };
  }

  async deleteMatch(tenantId: string, actor: Actor, panel: string, sourceKey: string) {
    return withTenant(this.db, tenantId, async (tx) => {
      const del = await tx
        .delete(attributeMatches)
        .where(and(eq(attributeMatches.panel, panel), eq(attributeMatches.sourceKey, sourceKey)))
        .returning();
      if (!del.length) throw problem.notFound('No such match');
      await this.audit.write(tx, actor, {
        action: 'marketplace.match_removed',
        targetType: 'attribute_match',
        targetId: `${panel}/${sourceKey}`,
        details: { previous: del[0]!.madpKey },
      });
      return { removed: true };
    });
  }

  private async saveMatch(tx: Tx, actor: Actor, panel: string, sourceKey: string, m: Match, by: 'auto' | 'person') {
    const [prev] = await tx
      .select()
      .from(attributeMatches)
      .where(and(eq(attributeMatches.panel, panel), eq(attributeMatches.sourceKey, sourceKey)));
    await tx
      .insert(attributeMatches)
      .values({
        tenantId: actor.tenantId,
        panel,
        sourceKey,
        madpKey: m.madpKey,
        values: m.values,
        matchedBy: by,
        updatedBy: actor.userId,
      })
      .onConflictDoUpdate({
        target: [attributeMatches.tenantId, attributeMatches.panel, attributeMatches.sourceKey],
        set: { madpKey: m.madpKey, values: m.values, matchedBy: by, updatedBy: actor.userId, updatedAt: new Date() },
      });
    await this.audit.write(tx, actor, {
      action: 'marketplace.matched',
      targetType: 'attribute_match',
      targetId: `${panel}/${sourceKey}`,
      details: {
        by,
        madpKey: m.madpKey,
        values: m.values,
        previous: prev ? { madpKey: prev.madpKey, values: prev.values } : null,
      },
    });
  }

  // ─── State, list, detail ───

  private async markets(tx: Tx, projectId: string) {
    return tx.select().from(projectMarkets).where(eq(projectMarkets.projectId, projectId));
  }

  private async stateOf(
    tx: Tx,
    r: Row,
    matches: Map<string, Match>,
  ): Promise<{ state: SampleRequestState; blockers: string[] }> {
    if (r.sourceStatus === 'CANCELLED') return { state: 'stopped', blockers: [] };
    if (r.sourceStatus === 'COMPLETED') return { state: 'completed', blockers: [] };
    if (!r.projectId)
      return {
        state: 'waiting_project',
        blockers: [`Project ${r.sourceProjectCode} has not been imported from SampTrek yet.`],
      };
    const ms = await this.markets(tx, r.projectId);
    const noVendor = (r.markets as MarketRow[]).filter(
      (m) => !ms.find((x) => x.countryCode === m.countryCode)?.vendorLinkId,
    );
    if (noVendor.length)
      return {
        state: 'needs_vendor',
        blockers: [`Ask SampTrek to add Samp360 DIY as a vendor in ${noVendor.map((m) => m.countryCode).join(', ')}.`],
      };
    const open = (r.attributes as RequestAttribute[]).filter(
      (a) => !this.covers(a, matches.get(`${a.panel}/${a.key}`)),
    );
    if (open.length)
      return { state: 'needs_matching', blockers: open.map((a) => `Match “${a.name}” with a MADP attribute.`) };
    if (r.applied === 0) return { state: 'ready', blockers: [] };
    // New quota cells arrived from SampTrek (e.g. the launch's exact quotas): they need the audience too.
    const bare = await tx
      .select({ id: quotaCells.id })
      .from(quotaCells)
      .where(
        and(
          eq(quotaCells.projectId, r.projectId),
          isNull(quotaCells.criteria),
          eq(quotaCells.removed, false),
          eq(quotaCells.isOpen, true),
        ),
      );
    if (bare.length) return { state: 'ready', blockers: [] };
    if (r.applied < r.released) return { state: 'new_batch', blockers: [] };
    // Applied; an Automatic launch that could not go yet says why here.
    return { state: 'applied', blockers: r.blocked ? [r.blocked] : [] };
  }

  private async view(tx: Tx, r: Row, matches: Map<string, Match>) {
    const { state, blockers } = await this.stateOf(tx, r, matches);
    const [p] = r.projectId ? await tx.select().from(projects).where(eq(projects.id, r.projectId)) : [];
    const plan = r.plan as Wave[];
    return {
      id: r.id,
      code: r.code,
      sourceStatus: r.sourceStatus,
      state,
      stateLabel: SAMPLE_REQUEST_STATES[state],
      blockers,
      blocked: r.blocked,
      launchType: r.launchType,
      audience: r.audience,
      attributes: (r.attributes as RequestAttribute[]).map((a) => ({
        ...a,
        match: matches.get(`${a.panel}/${a.key}`) ?? null,
        matched: this.covers(a, matches.get(`${a.panel}/${a.key}`)),
      })),
      markets: r.markets,
      plan: plan.map((w) => ({ ...w, applied: w.wave <= r.applied })),
      released: r.released,
      applied: r.applied,
      appliedCompletes: r.appliedCompletes,
      appliedBy: r.appliedBy,
      appliedAt: r.appliedAt?.toISOString() ?? null,
      project: p ? { id: p.id, projectCode: p.projectCode, name: p.name, lifecycle: p.lifecycle } : null,
      sourceProjectCode: r.sourceProjectCode,
      sourceUpdatedAt: r.sourceUpdatedAt.toISOString(),
      receivedAt: r.receivedAt.toISOString(),
    };
  }

  /** Every request, or only those of one project. */
  async list(tenantId: string, projectId?: string) {
    return withTenant(this.db, tenantId, async (tx) => {
      const rows = await tx
        .select()
        .from(sampleRequests)
        .where(projectId ? eq(sampleRequests.projectId, projectId) : undefined)
        .orderBy(desc(sampleRequests.sourceUpdatedAt));
      const matches = await this.matchesOf(tx);
      return {
        settings: await this.settingsOf(tx),
        data: await Promise.all(rows.map((r) => this.view(tx, r, matches))),
        sources: await this.sourcesOf(tx),
      };
    });
  }

  /**
   * What the last sync of each SampTrek connection that is on said about sample requests, so an empty page says why:
   * not synced yet, sync failed (sample requests are read only after a clean sync), a note (no marketplace:read, an
   * old SampTrek), or read fine and SampTrek simply has no launch yet.
   */
  private async sourcesOf(tx: Tx) {
    const rows = await tx
      .select()
      .from(sourceConnections)
      .where(and(eq(sourceConnections.enabled, true), eq(sourceConnections.kind, 'samptrek')))
      .orderBy(desc(sourceConnections.createdAt));
    return rows.map((c) => {
      const r = (c.lastSyncResult ?? null) as {
        ok?: boolean;
        sampleRequests?: number;
        notes?: string[];
        errors?: string[];
      } | null;
      return {
        id: c.id,
        name: c.name,
        mode: c.mode,
        lastSyncAt: c.lastSyncAt?.toISOString() ?? null,
        ok: r ? r.ok === true : null,
        sampleRequests: r?.sampleRequests ?? null,
        notes: r?.notes ?? [],
        errors: r?.errors?.length ?? 0,
      };
    });
  }

  async get(tenantId: string, id: string) {
    return withTenant(this.db, tenantId, async (tx) => {
      const [r] = await tx.select().from(sampleRequests).where(eq(sampleRequests.id, id));
      if (!r) throw problem.notFound('No such sample request');
      return this.view(tx, r, await this.matchesOf(tx));
    });
  }

  // ─── Applying to the project ───

  /** A person presses Apply (or Apply batch N). Applies every released wave not applied yet. */
  async apply(ctx: RequestContext, id: string) {
    const { tenantId } = ctx;
    const actor = actorOf(ctx);
    const out = await withTenant(this.db, tenantId, async (tx) => {
      const [r] = await tx.select().from(sampleRequests).where(eq(sampleRequests.id, id)).for('update');
      if (!r) throw problem.notFound('No such sample request');
      const { state, blockers } = await this.stateOf(tx, r, await this.matchesOf(tx));
      if (state !== 'ready' && state !== 'new_batch')
        throw problem.conflict('not_ready', blockers[0] ?? SAMPLE_REQUEST_STATES[state]);
      const err = await this.applyRow(tx, actor, r);
      if (err) throw problem.conflict('cannot_apply', err);
      return r;
    });
    await this.holdForLive(ctx, out.projectId!);
    return this.get(tenantId, out.id);
  }

  /**
   * Puts the request on the project's open quota cells in its markets: the audience criteria (on a SampTrek quota
   * cell a person mapped, the request's filters are added to the cell's own), and a Samp360 DIY target of the
   * completes released so far, split across the cells. Raises each cell's cap on people held to at least the
   * suggested one. Returns a reason when it cannot go ahead. Reads only; applyRow writes it.
   */
  private async workOut(tx: Tx, r: Row, userId: string | null) {
    const matches = await this.matchesOf(tx);
    const base = criteriaOf(
      r.audience as { key: string; segment: string },
      r.attributes as RequestAttribute[],
      matches,
    );
    if ((base.attributes?.length ?? 0) > 10)
      return { err: 'MADP takes at most 10 attribute filters; remove some at SampTrek.' };
    const conn = await this.audience.activeOrThrow(tx);
    await this.audience.validate(conn, { ...base, countries: [] } as AudienceCriteria);
    const plan = r.plan as Wave[];
    const markets = r.markets as MarketRow[];
    const target: Record<string, number> = {};
    for (const m of markets) target[m.countryCode] = m.released;
    // Older SampTrek without a plan: the market's released completes are the target.
    if (plan.length)
      for (const m of markets)
        target[m.countryCode] = plan
          .filter((w) => w.released)
          .reduce((a, w) => a + (w.markets.find((x) => x.countryCode === m.countryCode)?.completes ?? 0), 0);
    const ms = await this.markets(tx, r.projectId!);
    const updates: {
      id: string;
      criteria: unknown;
      allocationTarget: number;
      inviteCap: number;
      mappedBy: string | null;
    }[] = [];
    for (const m of markets) {
      const pm = ms.find((x) => x.countryCode === m.countryCode);
      const cells = (
        await tx
          .select()
          .from(quotaCells)
          .where(and(eq(quotaCells.projectId, r.projectId!), eq(quotaCells.countryCode, m.countryCode)))
      ).filter((c) => !c.removed && c.isOpen);
      if (!cells.length) return { err: `No open quota cells in ${m.countryCode} yet: run a SampTrek sync.` };
      const parts = allocate('proportional', cells, () => target[m.countryCode] ?? 0);
      for (const c of cells) {
        const own = c.criteria as (AudienceCriteria & { panels: string[] }) | null;
        const ownKeys = new Set((own?.attributes ?? []).map((a) => a.key));
        const mks = marketplaceConditions(c.conditions);
        let criteria: unknown = base;
        if (mks) {
          // A Marketplace quota cell: the request's audience, with each of the cell's attributes narrowed to its answer
          // (one for an exact quota, two or three for a nested one such as Male × 18-34).
          let attributes = [...(base.attributes ?? [])];
          for (const mk of mks) {
            const m = matches.get(`${mk.panel}/${mk.key}`);
            const vals = [...new Set(mk.values.flatMap((v) => m?.values[v] ?? []))];
            if (!m || !vals.length) return { err: `Match “${mk.key}” with a MADP attribute first.` };
            attributes = [...attributes.filter((a) => a.key !== m.madpKey), { key: m.madpKey, values: vals }];
          }
          criteria = { ...base, attributes };
        } else if (own && c.sourceCellId !== '_market' && c.mappedBy)
          criteria = {
            ...base,
            ...own,
            attributes: [...(own.attributes ?? []), ...(base.attributes ?? []).filter((a) => !ownKeys.has(a.key))],
          };
        if (c.criteria && !same(c.criteria, criteria)) {
          const [held] = await tx
            .select({ ref: reservedRefs.ref })
            .from(reservedRefs)
            .where(and(eq(reservedRefs.cellId, c.id), gt(reservedRefs.expiresAt, new Date())))
            .limit(1);
          if (held)
            return {
              err: `People are held in ${m.countryCode} ${c.name} under another audience. Release them on the Quotas page first.`,
            };
        }
        const allocationTarget = parts.get(c.id) ?? 0;
        const cap = suggestedCap(allocationTarget, pm?.irPercent ?? m.ir ?? null);
        updates.push({
          id: c.id,
          criteria,
          allocationTarget,
          inviteCap: Math.max(c.inviteCap ?? 0, cap),
          mappedBy: c.mappedBy ?? userId,
        });
      }
    }
    return { err: null, updates, target, base };
  }

  /** Puts a request on the project. Returns a reason when it cannot go ahead; changes nothing then. */
  private async applyRow(tx: Tx, actor: Actor, r: Row): Promise<string | null> {
    const w = await this.workOut(tx, r, actor.userId);
    if (w.err !== null) return w.err;
    const { updates, target, base } = w;
    const now = new Date();
    for (const u of updates)
      await tx
        .update(quotaCells)
        .set({
          criteria: u.criteria,
          mappedBy: u.mappedBy,
          mappedAt: now,
          allocationTarget: u.allocationTarget,
          inviteCap: u.inviteCap,
          updatedAt: now,
        })
        .where(eq(quotaCells.id, u.id));
    const appliedBy = actor.userId ? (actor.email ?? 'a person') : 'Automatic';
    await tx
      .update(sampleRequests)
      .set({ applied: r.released, appliedCompletes: target, appliedBy, appliedAt: now, blocked: null, updatedAt: now })
      .where(eq(sampleRequests.id, r.id));
    await this.audit.write(tx, actor, {
      action: 'sample_request.applied',
      targetType: 'sample_request',
      targetId: r.code,
      details: { projectId: r.projectId, waves: r.released, completes: target, criteria: base, cells: updates.length },
    });
    return null;
  }

  // ─── Launching from the project ───

  /**
   * The open requests of a project that still have to go on it, oldest first. One that waits for matching or a vendor
   * link stops the launch, because the project would go live with the wrong people; not when a person has already
   * chosen the audience of every quota.
   */
  private async waiting(tx: Tx, projectId: string) {
    const rows = await tx
      .select()
      .from(sampleRequests)
      .where(and(eq(sampleRequests.projectId, projectId), eq(sampleRequests.sourceStatus, 'OPEN')))
      .orderBy(asc(sampleRequests.receivedAt));
    if (!rows.length) return { apply: [], blockers: [] };
    const matches = await this.matchesOf(tx);
    const mine = (await this.markets(tx, projectId)).filter((m) => m.vendorLinkId).map((m) => m.countryCode);
    const bare = (await tx.select().from(quotaCells).where(eq(quotaCells.projectId, projectId))).some(
      (c) => !c.criteria && !c.removed && c.isOpen && mine.includes(c.countryCode),
    );
    const apply: Row[] = [];
    const blockers: string[] = [];
    for (const r of rows) {
      const s = await this.stateOf(tx, r, matches);
      if (s.state === 'ready' || s.state === 'new_batch') apply.push(r);
      else if (bare && (s.state === 'needs_matching' || s.state === 'needs_vendor')) blockers.push(...s.blockers);
    }
    return { apply, blockers };
  }

  /** What the requests would put on the project, for the Launch window. Changes nothing. */
  async preview(tenantId: string, projectId: string): Promise<OrderPreview> {
    return withTenant(this.db, tenantId, async (tx) => {
      const out: OrderPreview = { codes: [], blockers: [], cells: new Map() };
      // Without MADP the launch window says so itself.
      if (!(await this.audience.active(tx))) return out;
      const { apply, blockers } = await this.waiting(tx, projectId);
      out.blockers.push(...blockers);
      for (const r of apply) {
        const w = await this.workOut(tx, r, null);
        if (w.err !== null) {
          out.blockers.push(w.err);
          continue;
        }
        out.codes.push(r.code);
        for (const u of w.updates)
          out.cells.set(u.id, {
            code: r.code,
            criteria: u.criteria as AudienceCriteria,
            allocation: u.allocationTarget,
            inviteCap: u.inviteCap,
          });
      }
      return out;
    });
  }

  /** One-click set-up or launch: the project's Marketplace requests go on it first, then QuickService does the rest. */
  async setUp(ctx: RequestContext, projectId: string, body: QuickSetupRequest): Promise<QuickResult> {
    await this.quick.precheck(ctx, projectId, body);
    await withTenant(this.db, ctx.tenantId, async (tx) => {
      const { apply, blockers } = await this.waiting(tx, projectId);
      if (blockers.length) throw problem.conflict('sample_request', blockers.join(' '));
      for (const r of apply) {
        const err = await this.applyRow(tx, actorOf(ctx), r);
        if (err) throw problem.conflict('cannot_apply', err);
      }
    });
    return this.quick.run(ctx, projectId, body);
  }

  /** A batch applied to a project that is already live needs more people held; launching held only the first ones. */
  private async holdForLive(ctx: RequestContext, projectId: string) {
    const [p] = await withTenant(this.db, ctx.tenantId, (tx) =>
      tx.select().from(projects).where(eq(projects.id, projectId)),
    );
    if (p?.lifecycle !== 'live') return;
    const { problems } = await this.quick.holdMore(ctx, projectId);
    for (const x of problems) this.log.warn(`${p.projectCode} ${x.cell}: ${x.detail}`);
  }

  // ─── Automatic steps ───

  /** The person behind an Automatic step: nobody. It has only the rights a launch needs. */
  private async automatic(tenantId: string): Promise<RequestContext> {
    const [t] = await this.db.select().from(tenants).where(eq(tenants.id, tenantId));
    return {
      tenantId,
      tenantSlug: t?.slug ?? '',
      tenantName: t?.name ?? '',
      userId: null as unknown as string,
      email: 'system:marketplace',
      name: 'Automatic',
      roles: [],
      permissions: [...QUICK_LAUNCH_PERMISSIONS],
      sessionId: 'automatic',
      correlationId: `marketplace-${Date.now()}`,
    };
  }

  /**
   * Launch set to Automatic: every applied request whose project is not launched yet goes through the same one-click
   * launch a person uses (hold people, ready, live), as "Automatic". It needs SampTrek's own entry link for each
   * market; whatever still stands in the way is written on the request instead.
   */
  private async launchAutomatic(tenantId: string) {
    const todo = await withTenant(this.db, tenantId, async (tx) => {
      if ((await this.settingsOf(tx)).launch !== 'auto') return [];
      const rows = await tx.select().from(sampleRequests).where(eq(sampleRequests.sourceStatus, 'OPEN'));
      const out: { id: string; projectId: string }[] = [];
      for (const r of rows) {
        if (!r.projectId || r.applied === 0) continue;
        const [p] = await tx.select().from(projects).where(eq(projects.id, r.projectId));
        if (p && (p.lifecycle === 'imported' || p.lifecycle === 'ready')) out.push({ id: r.id, projectId: p.id });
      }
      return out;
    });
    if (!todo.length) return;
    const ctx = await this.automatic(tenantId);
    for (const x of todo) {
      let why: string | null = null;
      try {
        const r = await this.quick.run(ctx, x.projectId, { launch: true, entryLinks: {}, ignore: [] });
        if (!r.launched) why = `Automatic launch waits: ${r.problems.map((p) => `${p.cell}: ${p.detail}`).join('; ')}`;
      } catch (e) {
        const detail = e instanceof HttpException ? (e.getResponse() as { detail?: string }).detail : undefined;
        why = `Automatic launch waits: ${detail ?? (e as Error).message}`;
      }
      await withTenant(this.db, tenantId, (tx) =>
        tx.update(sampleRequests).set({ blocked: why }).where(eq(sampleRequests.id, x.id)),
      );
    }
  }

  /** Runs the steps set to Automatic: same-name matches, then applying ready requests and released batches. */
  async runAutomatic(tenantId: string) {
    try {
      const applied: string[] = [];
      await withTenant(this.db, tenantId, async (tx) => {
        const s = await this.settingsOf(tx);
        const rows = await tx.select().from(sampleRequests).where(eq(sampleRequests.sourceStatus, 'OPEN'));
        if (!rows.length) return;
        if (s.matching === 'auto') {
          let madp: MdAttributes | null = null;
          try {
            madp = await this.catalogue(tx);
          } catch (e) {
            this.log.warn(`MADP attributes not read: ${(e as Error).message}`);
          }
          if (madp) {
            const matches = await this.matchesOf(tx);
            for (const r of rows)
              for (const a of r.attributes as RequestAttribute[]) {
                const k = `${a.panel}/${a.key}`;
                if (this.covers(a, matches.get(k))) continue;
                const m = exactMatch(a, madp);
                if (!m) continue;
                // Keep a person's values for other panel values; add the same-name ones.
                const prev = matches.get(k);
                const merged = {
                  madpKey: m.madpKey,
                  values: { ...(prev?.madpKey === m.madpKey ? prev.values : {}), ...m.values },
                };
                await this.saveMatch(tx, system(tenantId), a.panel, a.key, merged, 'auto');
                matches.set(k, { ...merged, matchedBy: 'auto' });
              }
          }
        }
        if (s.apply !== 'auto') return;
        const matches = await this.matchesOf(tx);
        for (const r of rows) {
          const { state, blockers } = await this.stateOf(tx, r, matches);
          if (state !== 'ready' && state !== 'new_batch') {
            const why = blockers[0] ?? null;
            if (r.blocked !== why)
              await tx.update(sampleRequests).set({ blocked: why }).where(eq(sampleRequests.id, r.id));
            continue;
          }
          let err: string | null;
          try {
            err = await this.applyRow(tx, system(tenantId), r);
          } catch (e) {
            err = (e as Error).message;
          }
          if (err) await tx.update(sampleRequests).set({ blocked: err }).where(eq(sampleRequests.id, r.id));
          else applied.push(r.projectId!);
        }
      });
      if (applied.length) {
        const ctx = await this.automatic(tenantId);
        for (const p of new Set(applied)) await this.holdForLive(ctx, p);
      }
      await this.launchAutomatic(tenantId);
    } catch (e) {
      this.log.warn(`Automatic sample request steps failed: ${(e as Error).message}`);
    }
  }
}
