import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { SampleRequestsService } from '../marketplace/sample-requests.service.js';
import { SOURCE_NAMES, supplyCode, type Lifecycle, type SourceKind } from '@s360/contracts';
import {
  inboundEvents,
  projectMarkets,
  projects,
  projectVersions,
  sourceConnections,
  tenants,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { and, eq, inArray, isNull, lt, ne, notInArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Actor } from '../audit/audit.service.js';
import { AuditService } from '../audit/audit.service.js';
import { problem } from '../common/problem.js';
import { ENV, type Env } from '../config.js';
import { sealerFor, Sealer } from '../crypto/sealer.js';
import { DB } from '../db/db.module.js';
import { TokenSigner } from '../execution/token.js';
import { SourceError, type ProjectSource } from './adapter.js';
import { applySourceStatus } from './lifecycle.js';
import { contentHash, contentOf, normalize } from './normalize.js';
import { topicOf } from './topic.js';
import { FixtureSampCode } from './sampcode/fixture.js';
import { LiveSampCode } from './sampcode/live.js';
import { ScEnvelope, ScFinished, ScPublished, ScReviewed, ScStatusChanged, statusOf } from './sampcode/types.js';
import { FixtureSampTrek } from './samptrek/fixture.js';
import { LiveSampTrek } from './samptrek/live.js';
import {
  StCountryStatusChanged,
  StEnvelope,
  StStatusChanged,
  type StProject,
  type StQuotas,
} from './samptrek/types.js';
import { upsertCells } from '../audience/quotas.js';
import { verifySampCode, verifySampTrek } from './signature.js';

export type Connection = typeof sourceConnections.$inferSelect;
type Via = 'poll' | 'backfill' | 'webhook' | 'manual';

export const keyContext = (id: string) => `samptrek-key:${id}`;
export const secretContext = (id: string) => `samptrek-whsec:${id}`;
/** Seals the secret a source signs outcomes with: SampTrek's callbacks, and all of SampCode's webhooks. */
export const callbackContext = (id: string) => `samptrek-callback:${id}`;

const systemActor = (conn: Pick<Connection, 'tenantId' | 'kind'>, correlationId?: string): Actor => ({
  tenantId: conn.tenantId,
  userId: null,
  email: `system:${conn.kind}`,
  correlationId: correlationId ?? null,
});

/** A respondent's outcome or review from a SampCode webhook, as it waits in the inbox. */
export const SourceOutcome = z.object({
  project: z.object({ id: z.string() }),
  session: z.string(),
  /** The invitation, not the respondent's token: a token opens the survey, so it is never stored. */
  invitationId: z.uuid(),
  status: z.string(),
  at: z.string(),
});
export type SourceOutcome = z.infer<typeof SourceOutcome>;

export interface UpsertResult {
  projectId: string;
  created: boolean;
  newVersion: boolean;
  stale: boolean;
  lifecycle: { from: Lifecycle | null; to: Lifecycle };
}

export interface SyncResult {
  ok: boolean;
  via: Via;
  startedAt: string;
  seen: number;
  created: number;
  updated: number;
  unchanged: number;
  /** SampTrek Marketplace sample requests read in this sync. */
  sampleRequests?: number;
  /** Things to know that did not fail the sync. */
  notes?: string[];
  errors: string[];
}

const MAX_ATTEMPTS = 5;

@Injectable()
export class IngestionService {
  private readonly log = new Logger('Ingestion');
  readonly sealer: Sealer;
  private readonly signer: TokenSigner;
  /** Set by FieldworkService, which owns participation and already depends on this service. */
  onOutcome?: (conn: Connection, o: SourceOutcome) => Promise<string>;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
    @Optional() private readonly sampleRequests?: SampleRequestsService,
  ) {
    this.sealer = sealerFor(env);
    this.signer = new TokenSigner(env.PARTICIPATION_TOKEN_SECRET ?? env.SESSION_SECRET);
  }

  sourceFor(conn: Connection, timeoutMs?: number): ProjectSource {
    const sampCode = conn.kind === 'sampcode';
    if (conn.mode === 'fixture') return sampCode ? new FixtureSampCode(conn.vendorCode) : new FixtureSampTrek(conn.id);
    if (!conn.baseUrl || !conn.apiKeySealed) throw new SourceError('LIVE connection has no base URL or key', false);
    const key = this.sealer.open(conn.apiKeySealed, keyContext(conn.id));
    return sampCode
      ? new LiveSampCode(conn.baseUrl, key, conn.vendorCode, fetch, timeoutMs)
      : new LiveSampTrek(conn.baseUrl, key, fetch, timeoutMs, conn.vendorCode);
  }

  /**
   * Creates or updates one project from the source's full detail, inside the caller's transaction. Safe under
   * concurrency: the unique (tenant, source, source id) index decides who creates, and the row lock orders updates.
   */
  async upsert(
    tx: Tx,
    conn: Connection,
    raw: StProject,
    via: Via,
    correlationId?: string,
    quotas?: StQuotas | null,
  ): Promise<UpsertResult> {
    const n = normalize(raw, conn.vendorCode);
    const hash = contentHash(n);
    const actor = systemActor(conn, correlationId);
    const fields = {
      projectCode: n.projectCode,
      name: topicOf({
        name: n.name,
        clientName: n.clientName,
        category: n.category,
        targetGroups: n.markets.map((m) => m.targetGroup),
      }),
      sourceName: n.name,
      clientName: n.clientName,
      projectManagerName: n.projectManagerName,
      projectType: n.projectType,
      category: n.category,
      sourceStatus: n.sourceStatus,
      fieldStartAt: n.fieldStartAt,
      fieldEndAt: n.fieldEndAt,
      sourceUpdatedAt: n.sourceUpdatedAt,
    };

    const initial = applySourceStatus('imported', n.sourceStatus);
    const [inserted] = await tx
      .insert(projects)
      .values({
        tenantId: conn.tenantId,
        connectionId: conn.id,
        source: conn.kind,
        sourceProjectId: n.sourceProjectId,
        lifecycle: initial,
        contentHash: hash,
        ...fields,
      })
      .onConflictDoNothing({ target: [projects.tenantId, projects.source, projects.sourceProjectId] })
      .returning({ id: projects.id });

    if (inserted) {
      await tx.insert(projectVersions).values({
        tenantId: conn.tenantId,
        projectId: inserted.id,
        version: 1,
        contentHash: hash,
        snapshot: contentOf(n),
        via,
      });
      await this.upsertMarkets(tx, conn, inserted.id, n.markets);
      if (quotas) await upsertCells(tx, conn.tenantId, inserted.id, n.markets, quotas, conn.kind);
      await this.audit.write(tx, actor, {
        action: 'project.imported',
        targetType: 'project',
        targetId: inserted.id,
        details: { projectCode: n.projectCode, via, sourceStatus: n.sourceStatus, lifecycle: initial },
      });
      return {
        projectId: inserted.id,
        created: true,
        newVersion: true,
        stale: false,
        lifecycle: { from: null, to: initial },
      };
    }

    const [cur] = await tx
      .select()
      .from(projects)
      .where(
        and(
          eq(projects.tenantId, conn.tenantId),
          eq(projects.source, conn.kind),
          eq(projects.sourceProjectId, n.sourceProjectId),
        ),
      )
      .for('update')
      .limit(1);
    if (!cur) throw new Error('project vanished during upsert');

    // An older copy (a slow poll page racing a webhook-triggered fetch) never overwrites a newer one.
    if (cur.sourceUpdatedAt && cur.sourceUpdatedAt > n.sourceUpdatedAt) {
      return {
        projectId: cur.id,
        created: false,
        newVersion: false,
        stale: true,
        lifecycle: { from: cur.lifecycle, to: cur.lifecycle },
      };
    }

    const to = applySourceStatus(cur.lifecycle, n.sourceStatus);
    const changed = hash !== cur.contentHash;
    const version = changed ? cur.version + 1 : cur.version;
    await tx
      .update(projects)
      .set({
        ...fields,
        // Ignoring the end date was about the old date; a new one counts again.
        ...(cur.fieldEndAt?.getTime() !== n.fieldEndAt?.getTime()
          ? { ignoredChecks: cur.ignoredChecks.filter((k) => k !== 'field_dates') }
          : {}),
        lifecycle: to,
        contentHash: hash,
        version,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, cur.id));
    if (changed) {
      await tx.insert(projectVersions).values({
        tenantId: conn.tenantId,
        projectId: cur.id,
        version,
        contentHash: hash,
        snapshot: contentOf(n),
        via,
      });
      await this.audit.write(tx, actor, {
        action: 'project.version_created',
        targetType: 'project',
        targetId: cur.id,
        details: { projectCode: n.projectCode, version, via },
      });
    }
    await this.upsertMarkets(tx, conn, cur.id, n.markets);
    // Quotas that could not be fetched leave the cells as they were; the next sync tries again.
    if (quotas) await upsertCells(tx, conn.tenantId, cur.id, n.markets, quotas, conn.kind);
    if (to !== cur.lifecycle) {
      await this.audit.write(tx, actor, {
        action: 'project.lifecycle_changed',
        targetType: 'project',
        targetId: cur.id,
        reason: `${SOURCE_NAMES[conn.kind]} status ${n.sourceStatus}`,
        details: { from: cur.lifecycle, to, by: 'source', sourceStatus: n.sourceStatus, via },
      });
    }
    return {
      projectId: cur.id,
      created: false,
      newVersion: changed,
      stale: false,
      lifecycle: { from: cur.lifecycle, to },
    };
  }

  private async upsertMarkets(
    tx: Tx,
    { tenantId, kind }: Connection,
    projectId: string,
    markets: ReturnType<typeof normalize>['markets'],
  ) {
    // SampCode always sends the link when there is a usable one, so a link it stopped sending no longer works.
    const sameLink =
      kind === 'sampcode'
        ? sql`false`
        : sql`${projectMarkets.vendorLinkId} is not distinct from excluded.vendor_link_id`;
    for (const m of markets) {
      await tx
        .insert(projectMarkets)
        .values({ tenantId, projectId, ...m, entryApprovedAt: m.entryUrl ? new Date() : null })
        .onConflictDoUpdate({
          target: [projectMarkets.projectId, projectMarkets.countryCode],
          set: {
            language: m.language,
            targetGroup: m.targetGroup,
            sourceStatus: m.sourceStatus,
            loiMinutes: m.loiMinutes,
            irPercent: m.irPercent,
            targetCompletes: m.targetCompletes,
            completes: m.completes,
            vendorLinkId: m.vendorLinkId,
            vendorLinkStatus: m.vendorLinkStatus,
            vendorTarget: m.vendorTarget,
            vendorCompletes: m.vendorCompletes,
            // SampTrek's own link always wins and needs no person. Without one, a person's link stays until the
            // vendor link changes, because then it belongs to another link.
            entryUrl: sql`case when excluded.entry_url is not null then excluded.entry_url when ${sameLink} then ${projectMarkets.entryUrl} end`,
            entryApprovedBy: sql`case when excluded.entry_url is null and ${sameLink} then ${projectMarkets.entryApprovedBy} end`,
            entryApprovedAt: sql`case when excluded.entry_url is not null then case when excluded.entry_url is distinct from ${projectMarkets.entryUrl} then excluded.entry_approved_at else ${projectMarkets.entryApprovedAt} end when ${sameLink} then ${projectMarkets.entryApprovedAt} end`,
            updatedAt: new Date(),
          },
        });
    }
    const codes = markets.map((m) => m.countryCode);
    await tx
      .update(projectMarkets)
      .set({ sourceStatus: 'REMOVED', updatedAt: new Date() })
      .where(
        and(
          eq(projectMarkets.projectId, projectId),
          codes.length ? notInArray(projectMarkets.countryCode, codes) : sql`true`,
        ),
      );
  }

  async connection(tenantId: string, id: string): Promise<Connection | null> {
    return withTenant(this.db, tenantId, async (tx) => {
      const [c] = await tx.select().from(sourceConnections).where(eq(sourceConnections.id, id)).limit(1);
      return c ?? null;
    });
  }

  /** Poll (changed since the checkpoint) or backfill (everything). The checkpoint only moves after a clean run. */
  async sync(conn: Connection, full: boolean, correlationId?: string): Promise<SyncResult> {
    const via: Via = full ? 'backfill' : 'poll';
    const started = new Date();
    const r: SyncResult = {
      ok: true,
      via,
      startedAt: started.toISOString(),
      seen: 0,
      created: 0,
      updated: 0,
      unchanged: 0,
      errors: [],
    };
    let newest = conn.pollCheckpoint;
    const seen = new Set<string>();
    const twice: string[] = [];
    const notVendor: string[] = [];
    const unreadable: string[] = [];
    try {
      const src = this.sourceFor(conn);
      const take = async (id: string, label: string, name = '') => {
        const detail = await src.getProject(id);
        if (!detail) {
          unreadable.push(`${label} ${name}`.trim());
          return false;
        }
        let quotas: StQuotas | null = null;
        const wanted = await withTenant(this.db, conn.tenantId, (tx) => this.wanted(tx, conn, detail));
        if (!wanted) {
          notVendor.push(`${detail.projectCode} ${detail.name}`.trim());
          return true;
        }
        try {
          quotas = await src.getQuotas(id);
        } catch (e) {
          r.errors.push(`${label} quotas: ${(e as Error).message}`);
        }
        const u = await withTenant(this.db, conn.tenantId, (tx) =>
          this.upsert(tx, conn, detail, via, correlationId, quotas),
        );
        if (u.created) r.created++;
        else if (u.newVersion || u.lifecycle.from !== u.lifecycle.to) r.updated++;
        else r.unchanged++;
        if (detail.alsoAtSampTrek === true && detail.isVendor === true) twice.push(await this.twiceNote(conn, detail));
        return true;
      };
      const since = full ? undefined : (conn.pollCheckpoint ?? undefined);
      let cursor: string | null = null;
      let pages = 0;
      do {
        const page = await src.listProjects({ updatedSince: since, cursor });
        for (const item of page.data) {
          r.seen++;
          seen.add(item.id);
          try {
            if (!(await take(item.id, item.projectCode, item.name))) continue;
            const at = new Date(item.updatedAt);
            if (!newest || at > newest) newest = at;
          } catch (e) {
            r.errors.push(`${item.projectCode}: ${(e as Error).message}`);
          }
        }
        cursor = page.nextCursor;
      } while (cursor && ++pages < 1000);

      // A SampCode survey keeps its date when completes, quotas or a vendor's status change, and a deleted one is
      // simply gone from the list. So every open project is read again each time.
      if (conn.kind === 'sampcode')
        for (const p of await this.openProjects(conn)) {
          if (seen.has(p.sourceProjectId)) continue;
          r.seen++;
          try {
            if (!(await take(p.sourceProjectId, p.projectCode)) && (await this.holdMissing(conn, p.id, correlationId)))
              r.updated++;
          } catch (e) {
            r.errors.push(`${p.projectCode}: ${(e as Error).message}`);
          }
        }
    } catch (e) {
      r.errors.push((e as Error).message);
    }
    if (conn.kind === 'sampcode') {
      r.notes = [...twice];
      // Each note names the surveys, so a person knows which one to look at (Kunal, 2027-01-01).
      const named = (xs: string[]) =>
        xs.length > 5 ? `${xs.slice(0, 5).join(', ')} and ${xs.length - 5} more` : xs.join(', ');
      if (notVendor.length)
        r.notes.push(
          `${notVendor.length} SampCode ${notVendor.length === 1 ? 'survey was' : 'surveys were'} left out (${named(notVendor)}): ${conn.vendorCode} is not a vendor there. Add it on the survey's Vendors & redirects tab to bring a survey here.`,
        );
      if (unreadable.length)
        r.notes.push(
          `${unreadable.length} SampCode ${unreadable.length === 1 ? 'survey' : 'surveys'} could not be read (${named(unreadable)}): SampCode lists ${unreadable.length === 1 ? 'it' : 'them'} but answers "not found" for ${unreadable.length === 1 ? 'its' : 'their'} links or countries. Check that the key's member can open ${unreadable.length === 1 ? 'it' : 'them'} in SampCode.`,
        );
    }
    if (!r.errors.length && this.sampleRequests && conn.kind === 'samptrek')
      try {
        const s = await this.sampleRequests.syncFrom(conn, this.sourceFor(conn));
        r.sampleRequests = s.seen;
        if (s.note) r.notes = [s.note];
      } catch (e) {
        r.errors.push(`sample requests: ${(e as Error).message}`);
      }
    r.ok = r.errors.length === 0;
    await withTenant(this.db, conn.tenantId, (tx) =>
      tx
        .update(sourceConnections)
        .set({ lastSyncAt: started, lastSyncResult: r, ...(r.ok ? { pollCheckpoint: newest } : {}) })
        .where(eq(sourceConnections.id, conn.id)),
    );
    return r;
  }

  /**
   * SampCode lists every survey of the organization. One becomes a project only when Samp360 DIY itself is a vendor
   * there. A survey sold through SampTrek has SampTrek as its vendor, so it arrives from SampTrek alone and never
   * twice. A project that is already here stays, so a removed vendor shows on it.
   */
  private async wanted(tx: Tx, conn: Connection, p: StProject): Promise<boolean> {
    if (conn.kind !== 'sampcode' || p.isVendor === true) return true;
    const known = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.source, conn.kind), eq(projects.sourceProjectId, p.id)));
    return known.length > 0;
  }

  /** Both Samp360 DIY and SampTrek are vendors of one survey: a person has to make sure it is not run twice. */
  private async twiceNote(conn: Connection, p: StProject): Promise<string> {
    const [same] = await withTenant(this.db, conn.tenantId, (tx) =>
      tx
        .select({ code: projects.projectCode })
        .from(projects)
        .where(
          and(
            eq(projects.source, 'samptrek'),
            ne(projects.lifecycle, 'closed'),
            sql`lower(${projects.sourceName}) = lower(${p.name})`,
          ),
        )
        .limit(1),
    );
    return `${supplyCode(p.projectCode)} also has SampTrek as a vendor in SampCode${
      same ? `, and ${supplyCode(same.code)} from SampTrek has the same name` : ''
    }. Launch only one of the two, or members could be invited twice.`;
  }

  private openProjects(conn: Connection) {
    return withTenant(this.db, conn.tenantId, (tx) =>
      tx
        .select({ id: projects.id, sourceProjectId: projects.sourceProjectId, projectCode: projects.projectCode })
        .from(projects)
        .where(and(eq(projects.connectionId, conn.id), ne(projects.lifecycle, 'closed'))),
    );
  }

  /**
   * The survey was deleted, or the key may no longer see it. Sending stops, but the project is only put on hold:
   * when the survey is back, the next sync brings it back as paused.
   */
  private holdMissing(conn: Connection, id: string, correlationId?: string): Promise<boolean> {
    return withTenant(this.db, conn.tenantId, async (tx) => {
      const [cur] = await tx.select().from(projects).where(eq(projects.id, id)).for('update').limit(1);
      const to = cur && applySourceStatus(cur.lifecycle, 'HOLD');
      if (!cur || !to || (to === cur.lifecycle && cur.sourceStatus === 'HOLD')) return false;
      await tx
        .update(projects)
        .set({ sourceStatus: 'HOLD', lifecycle: to, updatedAt: new Date() })
        .where(eq(projects.id, id));
      await this.audit.write(tx, systemActor(conn, correlationId), {
        action: 'project.lifecycle_changed',
        targetType: 'project',
        targetId: id,
        reason: `${SOURCE_NAMES[conn.kind]} no longer shows this survey`,
        details: { from: cur.lifecycle, to, by: 'source', sourceStatus: 'HOLD', via: 'missing' },
      });
      return true;
    });
  }

  /**
   * A SampCode webhook as an inbox event. SampCode sends the whole organization's events to one address, so what
   * is not about Samp360 DIY's own respondents or a survey's status is dropped here and never stored.
   */
  private fromSampCode(e: ScEnvelope, conn: Connection): StEnvelope | null {
    const as = (event: string, data: Record<string, unknown>) => ({ id: e.id, event, createdAt: e.createdAt, data });
    const outcome = (d: { surveyId: string; responseId: string; uid: string }, status: string, at: string) => {
      const invitationId = this.signer.verify(d.uid);
      return invitationId
        ? as('session.outcome', {
            project: { id: d.surveyId },
            session: d.responseId,
            invitationId,
            status,
            at,
          } satisfies SourceOutcome)
        : null;
    };
    switch (e.type) {
      case 'survey.status_changed': {
        const d = ScStatusChanged.parse(e.data);
        return as('project.status_changed', {
          project: { id: d.surveyId },
          from: d.from ? statusOf(d.from) : null,
          to: statusOf(d.to),
        });
      }
      case 'survey.published': {
        // Publishing again changes no status; the next poll reads the new quotas.
        const d = ScPublished.parse(e.data);
        return d.firstPublish
          ? as('project.status_changed', { project: { id: d.surveyId }, from: 'DRAFT', to: 'LIVE' })
          : null;
      }
      case 'response.finished': {
        const d = ScFinished.parse(e.data);
        return d.vendor?.toUpperCase() === conn.vendorCode.toUpperCase() ? outcome(d, d.status, d.finishedAt) : null;
      }
      case 'response.review_decided': {
        const d = ScReviewed.parse(e.data);
        return outcome(d, d.decision === 'accepted' ? 'client_approved' : 'client_rejected', e.createdAt);
      }
      case 'webhook.test':
        return as('ping', {});
      default:
        return null;
    }
  }

  /**
   * Projects imported before topics existed still carry SampTrek's name. Each gets its topic once; closed projects
   * never sync again, so waiting for the next sync is not enough.
   */
  async nameByTopic(tenantId: string): Promise<number> {
    return withTenant(this.db, tenantId, async (tx) => {
      const old = await tx.select().from(projects).where(isNull(projects.sourceName)).for('update');
      for (const p of old) {
        const ms = await tx
          .select({ g: projectMarkets.targetGroup })
          .from(projectMarkets)
          .where(eq(projectMarkets.projectId, p.id));
        await tx
          .update(projects)
          .set({ name: topicOf({ ...p, targetGroups: ms.map((m) => m.g) }), sourceName: p.name })
          .where(and(eq(projects.id, p.id), isNull(projects.sourceName)));
      }
      return old.length;
    });
  }

  /** Signed webhook from SampTrek or SampCode: verify, record once in the inbox, then process. */
  async receive(
    tenantSlug: string,
    connectionId: string,
    h: { timestamp?: string; signature?: string; delivery?: string },
    raw: Buffer,
    correlationId?: string,
    kind: SourceKind = 'samptrek',
  ): Promise<{ status: 'processed' | 'ignored' | 'failed' | 'duplicate' }> {
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!UUID.test(connectionId)) throw problem.notFound();
    const [t] = await this.db.select().from(tenants).where(eq(tenants.slug, tenantSlug)).limit(1);
    if (!t || t.status !== 'active') throw problem.notFound();
    const conn = await this.connection(t.id, connectionId);
    if (!conn || !conn.enabled || conn.kind !== kind) throw problem.notFound();

    const sampCode = conn.kind === 'sampcode';
    // SampCode draws the secret itself, so there is none until a person pastes it here.
    const v = !sampCode
      ? verifySampTrek(this.sealer.open(conn.webhookSecretSealed, secretContext(conn.id)), h, raw)
      : conn.callbackSecretSealed
        ? verifySampCode(this.sealer.open(conn.callbackSecretSealed, callbackContext(conn.id)), h.signature, raw)
        : ({ ok: false, reason: 'the SampCode signing secret is not pasted here yet' } as const);
    if (!v.ok) {
      await withTenant(this.db, t.id, (tx) =>
        tx
          .update(sourceConnections)
          .set({
            rejectedCount: sql`${sourceConnections.rejectedCount} + 1`,
            lastRejectedAt: new Date(),
            lastRejectedReason: v.reason,
          })
          .where(eq(sourceConnections.id, conn.id)),
      );
      throw problem.unauthorized('signature_invalid', 'Webhook signature did not verify');
    }

    let env: StEnvelope | null;
    try {
      const body: unknown = JSON.parse(raw.toString('utf8'));
      env = sampCode ? this.fromSampCode(ScEnvelope.parse(body), conn) : StEnvelope.parse(body);
    } catch {
      throw problem.badRequest('invalid_envelope', `Body is not a ${SOURCE_NAMES[kind]} webhook envelope`);
    }
    if (!env) return { status: 'ignored' };
    const { id: eventId, event: eventType } = env;
    const payload = sampCode ? env : sanitize(env);

    const row = await withTenant(this.db, t.id, async (tx) => {
      const [ins] = await tx
        .insert(inboundEvents)
        .values({
          tenantId: t.id,
          connectionId: conn.id,
          source: conn.kind,
          eventId,
          eventType,
          deliveryId: h.delivery?.slice(0, 200) ?? null,
          signedAt: v.signedAt,
          payload,
        })
        .onConflictDoNothing({ target: [inboundEvents.tenantId, inboundEvents.source, inboundEvents.eventId] })
        .returning();
      if (!ins) {
        await tx
          .update(inboundEvents)
          .set({ duplicates: sql`${inboundEvents.duplicates} + 1` })
          .where(and(eq(inboundEvents.source, conn.kind), eq(inboundEvents.eventId, eventId)));
      }
      return ins ?? null;
    });
    if (!row) return { status: 'duplicate' };
    return { status: await this.process(conn, row, correlationId) };
  }

  /** Applies one inbox event. Never throws: a failure is recorded on the row and retried by the poller. */
  async process(
    conn: Connection,
    row: typeof inboundEvents.$inferSelect,
    correlationId?: string,
  ): Promise<'processed' | 'ignored' | 'failed'> {
    const mark = (status: 'processed' | 'ignored' | 'failed', error: string | null, tx?: Tx) => {
      const q = (x: Tx) =>
        x
          .update(inboundEvents)
          .set({
            status,
            error,
            attempts: sql`${inboundEvents.attempts} + 1`,
            processedAt: status === 'failed' ? null : new Date(),
          })
          .where(eq(inboundEvents.id, row.id));
      return tx ? q(tx) : withTenant(this.db, conn.tenantId, q);
    };
    try {
      const env = row.payload as StEnvelope;
      switch (row.eventType) {
        case 'project.status_changed': {
          const d = StStatusChanged.parse(env.data);
          let detail: StProject | null = null;
          let quotas: StQuotas | null = null;
          let fetchError: string | null = null;
          try {
            const src = this.sourceFor(conn, 4000);
            detail = await src.getProject(d.project.id);
            if (detail) quotas = await src.getQuotas(d.project.id).catch(() => null);
          } catch (e) {
            fetchError = (e as Error).message;
          }
          const taken = await withTenant(this.db, conn.tenantId, async (tx) => {
            if (detail) {
              if (!(await this.wanted(tx, conn, detail))) {
                await mark('ignored', 'Samp360 DIY is not a vendor of this survey', tx);
                return false;
              }
              await this.upsert(tx, conn, detail, 'webhook', correlationId, quotas);
            } else {
              // Source unreachable or project not visible: apply the signed status itself, newest event wins.
              const [cur] = await tx
                .select()
                .from(projects)
                .where(and(eq(projects.source, conn.kind), eq(projects.sourceProjectId, d.project.id)))
                .for('update')
                .limit(1);
              if (!cur) throw new Error(fetchError ?? 'project not found at source');
              const at = new Date(env.createdAt);
              if (!cur.sourceUpdatedAt || at >= cur.sourceUpdatedAt) {
                const to = applySourceStatus(cur.lifecycle, d.to);
                await tx
                  .update(projects)
                  .set({
                    sourceStatus: d.to,
                    lifecycle: to,
                    // SampCode dates the survey just before the event, so the event's time would make every later
                    // read of the survey look old.
                    ...(conn.kind === 'sampcode' ? {} : { sourceUpdatedAt: at }),
                    updatedAt: new Date(),
                  })
                  .where(eq(projects.id, cur.id));
                if (to !== cur.lifecycle) {
                  await this.audit.write(tx, systemActor(conn, correlationId), {
                    action: 'project.lifecycle_changed',
                    targetType: 'project',
                    targetId: cur.id,
                    reason: `${SOURCE_NAMES[conn.kind]} status ${d.to}`,
                    details: { from: cur.lifecycle, to, by: 'source', sourceStatus: d.to, via: 'webhook-status-only' },
                  });
                }
              }
            }
            await mark('processed', fetchError ? `Applied the signed status only: ${fetchError}` : null, tx);
            return true;
          });
          return taken ? 'processed' : 'ignored';
        }
        case 'country.status_changed': {
          // One country held, paused, closed or live again at SampTrek: read the project again so its markets (and
          // so sending there) follow at once. Without SampTrek, the signed status is applied to that market alone.
          const d = StCountryStatusChanged.parse(env.data);
          let detail: StProject | null = null;
          let quotas: StQuotas | null = null;
          let fetchError: string | null = null;
          try {
            const src = this.sourceFor(conn, 4000);
            detail = await src.getProject(d.project.id);
            if (detail) quotas = await src.getQuotas(d.project.id).catch(() => null);
          } catch (e) {
            fetchError = (e as Error).message;
          }
          await withTenant(this.db, conn.tenantId, async (tx) => {
            if (detail) await this.upsert(tx, conn, detail, 'webhook', correlationId, quotas);
            else {
              const [cur] = await tx
                .select()
                .from(projects)
                .where(and(eq(projects.source, conn.kind), eq(projects.sourceProjectId, d.project.id)))
                .limit(1);
              if (!cur) throw new Error(fetchError ?? 'project not found at source');
              const changed = await tx
                .update(projectMarkets)
                .set({ sourceStatus: d.to, updatedAt: new Date() })
                .where(and(eq(projectMarkets.projectId, cur.id), eq(projectMarkets.countryCode, d.country.countryCode)))
                .returning({ id: projectMarkets.id });
              if (changed.length)
                await this.audit.write(tx, systemActor(conn, correlationId), {
                  action: 'project.market_status_changed',
                  targetType: 'project',
                  targetId: cur.id,
                  reason: `SampTrek ${d.country.countryCode} status ${d.to}`,
                  details: {
                    countryCode: d.country.countryCode,
                    from: d.from ?? null,
                    to: d.to,
                    via: 'webhook-status-only',
                  },
                });
            }
            await mark('processed', fetchError ? `Applied the signed status only: ${fetchError}` : null, tx);
          });
          return 'processed';
        }
        case 'session.outcome': {
          if (!this.onOutcome) throw new Error('participation is not ready yet');
          const effect = await this.onOutcome(conn, SourceOutcome.parse(env.data));
          await mark('processed', effect === 'applied' ? null : effect);
          return 'processed';
        }
        case 'ping':
          await mark('ignored', 'Test delivery');
          return 'ignored';
        case 'session.completed':
        case 'alert.opened':
          await mark('ignored', 'Participation events are handled from Phase 5');
          return 'ignored';
        case 'invoice.status_changed':
        case 'bill.status_changed':
          await mark('ignored', 'Finance is out of scope for Samp360 DIY');
          return 'ignored';
        default:
          await mark('ignored', `Unknown event ${row.eventType}`);
          return 'ignored';
      }
    } catch (e) {
      this.log.warn(`event ${row.eventId} failed: ${(e as Error).message}`);
      await mark('failed', (e as Error).message.slice(0, 500));
      return 'failed';
    }
  }

  /** Retries failed inbox rows (bounded attempts), oldest first. */
  async retryFailed(tenantId: string): Promise<number> {
    const rows = await withTenant(this.db, tenantId, (tx) =>
      tx
        .select()
        .from(inboundEvents)
        .where(and(inArray(inboundEvents.status, ['failed', 'pending']), lt(inboundEvents.attempts, MAX_ATTEMPTS)))
        .orderBy(inboundEvents.receivedAt)
        .limit(50),
    );
    let n = 0;
    for (const row of rows) {
      const conn = await this.connection(tenantId, row.connectionId);
      if (conn?.enabled && (await this.process(conn, row)) === 'processed') n++;
    }
    return n;
  }
}

/** Drops what Samp360 DIY must not keep: the changer's e-mail, and any price fields. */
function sanitize(env: StEnvelope) {
  // Only project status events are used in Phase 2; others keep the envelope without data (no session details).
  if (env.event !== 'project.status_changed' && env.event !== 'country.status_changed')
    return { id: env.id, event: env.event, createdAt: env.createdAt, data: {} };
  const data = structuredClone(env.data) as Record<string, unknown>;
  const by = data.changedBy as { name?: unknown } | undefined;
  if (by && typeof by === 'object') data.changedBy = { name: typeof by.name === 'string' ? by.name : null };
  for (const k of ['revenue', 'payout', 'cpi']) delete data[k];
  return { id: env.id, event: env.event, createdAt: env.createdAt, data };
}
