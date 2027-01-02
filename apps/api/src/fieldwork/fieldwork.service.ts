import { Inject, Injectable, Logger } from '@nestjs/common';
import { OUTCOMES, SOURCE_NAMES, SURVEY_AUDIENCES, type FlagReview, type TrendDay } from '@s360/contracts';
import {
  executionPolicies,
  invitations,
  participationEvents,
  projectMarkets,
  projects,
  qualityFlags,
  quotaCells,
  reconciliationRuns,
  reminderJobs,
  rewardEvents,
  settings,
  sourceConnections,
  tenants,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { randomBytes } from 'node:crypto';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { actorOf, AuditService, type Actor } from '../audit/audit.service.js';
import { AudienceService } from '../audience/audience.service.js';
import type { LiveMadp } from '../audience/madp/live.js';
import { AudienceError } from '../audience/madp/source.js';
import type { MdRewards } from '../audience/madp/types.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { ENV, type Env } from '../config.js';
import { DB } from '../db/db.module.js';
import { ExecutionService } from '../execution/execution.service.js';
import { SourceError, type SessionList } from '../ingestion/adapter.js';
import {
  callbackContext,
  IngestionService,
  type Connection,
  type SourceOutcome,
} from '../ingestion/ingestion.service.js';
import {
  derive,
  incidence,
  isSpeeder,
  kindOf,
  loiStats,
  verifyCallback,
  type EventKind,
  type Source,
} from './outcomes.js';

type Invitation = typeof invitations.$inferSelect;
export { callbackContext };
export const s2sPath = (tenantSlug: string, connectionId: string) =>
  `/api/v1/s2s/samptrek/${tenantSlug}/${connectionId}`;

const systemActor = (tenantId: string): Actor => ({ tenantId, userId: null, email: 'system', correlationId: null });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHUNK = 500;

export interface EventIn {
  kind: EventKind;
  source: Source;
  occurredAt: Date;
  dedupeKey: string;
  sessionRef?: string | null;
  /** Survey start at the source, used for LOI when the start event itself never arrived. */
  sourceStartedAt?: Date | null;
  detail?: Record<string, unknown>;
}
export interface Recorded {
  status: 'recorded' | 'duplicate';
  effect: string;
  invitationId: string;
}

/** What is counted about invitations, wherever they are counted. */
export const COUNTS = {
  sent: sql<number>`count(*) filter (where ${invitations.sentAt} is not null)::int`,
  clicked: sql<number>`count(*) filter (where ${invitations.clickedAt} is not null)::int`,
  started: sql<number>`count(*) filter (where ${invitations.startedAt} is not null or ${invitations.outcome} is not null)::int`,
  approved: sql<number>`count(*) filter (where ${invitations.approval} = 'approved')::int`,
  rejected: sql<number>`count(*) filter (where ${invitations.approval} = 'rejected')::int`,
  ...Object.fromEntries(
    OUTCOMES.map((o) => [o, sql<number>`count(*) filter (where ${invitations.outcome} = ${o})::int`]),
  ),
};
type CountPart = { cellId: string; cc: string } & Record<string, number>;
const withRates = (r: Record<string, number>) =>
  ({
    ...r,
    pendingApproval: (r.complete ?? 0) - (r.approved ?? 0) - (r.rejected ?? 0),
    incidence: incidence(r.complete ?? 0, r.terminate ?? 0),
  }) as Record<string, number | null>;
const sumCounts = (parts: CountPart[]) =>
  withRates(Object.fromEntries(Object.keys(COUNTS).map((k) => [k, parts.reduce((a, p) => a + p[k]!, 0)])));

const REWARDS_PER_CALL = 500;
const REWARD_RETRY_MS = 10 * 60_000;
/** Why MADP will not add points for a person, in plain words. */
const REWARD_REFUSALS: Record<string, string> = {
  not_on_panel: 'The survey was never on this member’s Surveys page, so no points were offered',
  points_over_limit: 'The points are at or above the panel’s second-admin limit in MADP',
  already_approved: 'MADP already added the points for this complete',
  already_rejected: 'This complete was already rejected in MADP',
  unknown_invitation: 'MADP does not know this invitation',
  demo_member: 'DEMO member: no points are added',
};

/**
 * Participation tracking, live fieldwork, quality flags, reconciliation and rewards (spec §9).
 *
 * Rules, each covered by an integration test:
 * - Outcomes come only from verified sources: SampTrek's signed S2S callbacks and its authenticated sessions API.
 *   A click is never a start and a redirect landing is never a complete.
 * - Every event is stored once per dedupe key and applied under the invitation row lock, so a retry, a replay or
 *   two sources reporting the same thing never count twice, whatever order they arrive in.
 * - Quality flags are for a person to accept or dismiss. They never reject anyone by themselves.
 * - The client's decision on a complete is queued once and handed to MADP, which has the panel add the points the
 *   member was offered. Samp360 DIY never credits a wallet.
 */
@Injectable()
export class FieldworkService {
  private readonly log = new Logger('Fieldwork');

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly ingestion: IngestionService,
    private readonly audience: AudienceService,
    private readonly exec: ExecutionService,
    private readonly audit: AuditService,
  ) {
    this.ingestion.onOutcome = (conn, o) => this.sourceOutcome(conn, o);
  }

  // ───────────────────────────── callback secret and URL ─────────────────────────────

  callbackUrlTemplate(tenantSlug: string, connectionId: string) {
    const base = this.env.PUBLIC_BASE_URL ?? this.env.WEB_ORIGIN;
    return `${base}${s2sPath(tenantSlug, connectionId)}?uid={uid}&status={status}`;
  }

  /** The callback secret. A FIXTURE connection gets one on first use; a LIVE one needs SampTrek's, set by a person. */
  async callbackSecret(conn: Connection): Promise<string | null> {
    if (conn.callbackSecretSealed)
      return this.ingestion.sealer.open(conn.callbackSecretSealed, callbackContext(conn.id));
    if (conn.mode !== 'fixture') return null;
    const secret = `cbsec_${randomBytes(24).toString('base64url')}`;
    await withTenant(this.db, conn.tenantId, (tx) =>
      tx
        .update(sourceConnections)
        .set({ callbackSecretSealed: this.ingestion.sealer.seal(secret, callbackContext(conn.id)) })
        .where(and(eq(sourceConnections.id, conn.id), isNull(sourceConnections.callbackSecretSealed))),
    );
    const fresh = await this.ingestion.connection(conn.tenantId, conn.id);
    return this.ingestion.sealer.open(fresh!.callbackSecretSealed!, callbackContext(conn.id));
  }

  async setCallbackSecret(ctx: RequestContext, conn: Connection, secret: string) {
    await withTenant(this.db, ctx.tenantId, async (tx) => {
      await tx
        .update(sourceConnections)
        .set({ callbackSecretSealed: this.ingestion.sealer.seal(secret, callbackContext(conn.id)) })
        .where(eq(sourceConnections.id, conn.id));
      await this.audit.write(tx, actorOf(ctx), {
        action: 'source.callback_secret_set',
        targetType: 'source_connection',
        targetId: conn.id,
      });
    });
  }

  // ───────────────────────────── recording events ─────────────────────────────

  /**
   * Stores one verified event and applies it to the invitation's derived state. The caller holds the invitation
   * row lock (`for update`), which orders every event for one person.
   */
  async record(tx: Tx, inv: Invitation, e: EventIn): Promise<Recorded> {
    // Events are append-only: what the derivation does is decided first and stored with the event.
    const change = derive(inv, e.kind, e.source, e.occurredAt);
    const [row] = await tx
      .insert(participationEvents)
      .values({
        tenantId: inv.tenantId,
        projectId: inv.projectId,
        invitationId: inv.id,
        kind: e.kind,
        source: e.source,
        verified: true,
        occurredAt: e.occurredAt,
        dedupeKey: e.dedupeKey,
        sessionRef: e.sessionRef ?? null,
        effect: change.effect,
        detail: e.detail ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: participationEvents.id });
    if (!row) return { status: 'duplicate', effect: 'duplicate', invitationId: inv.id };

    const patch: Partial<Invitation> = { ...change.patch };
    if (e.sessionRef && !inv.sessionRef) patch.sessionRef = e.sessionRef;
    if (!inv.startedAt && e.sourceStartedAt) patch.startedAt = e.sourceStartedAt;
    const cur = { ...inv, ...patch };
    if (cur.outcome !== 'complete') {
      if (inv.loiSeconds !== null) patch.loiSeconds = null;
    } else if (cur.loiSeconds === null && cur.startedAt && cur.outcomeAt) {
      // LOI only from a start a source reported, never from the outcome's own time.
      patch.loiSeconds = Math.max(0, Math.round((cur.outcomeAt.getTime() - cur.startedAt.getTime()) / 1000));
    }

    if (Object.keys(patch).length) await tx.update(invitations).set(patch).where(eq(invitations.id, inv.id));
    Object.assign(inv, patch);

    const flags: { kind: string; detail: Record<string, unknown> }[] = [];
    if (change.flag) flags.push(change.flag);
    if (patch.outcome === 'duplicate' || patch.outcome === 'security_reject')
      flags.push({ kind: 'source_security', detail: { outcome: patch.outcome, source: e.source } });
    if (patch.loiSeconds != null) {
      const [pol] = await tx
        .select({ pct: executionPolicies.speederPercent })
        .from(executionPolicies)
        .where(eq(executionPolicies.projectId, inv.projectId));
      const [m] = await tx
        .select({ loi: projectMarkets.loiMinutes })
        .from(projectMarkets)
        .where(and(eq(projectMarkets.projectId, inv.projectId), eq(projectMarkets.countryCode, inv.countryCode)));
      if (pol?.pct && m?.loi && isSpeeder(patch.loiSeconds, m.loi, pol.pct))
        flags.push({
          kind: 'speeder',
          detail: { loiSeconds: patch.loiSeconds, expectedMinutes: m.loi, thresholdPercent: pol.pct },
        });
    }
    if (flags.length)
      await tx
        .insert(qualityFlags)
        .values(flags.map((f) => ({ tenantId: inv.tenantId, projectId: inv.projectId, invitationId: inv.id, ...f })))
        .onConflictDoNothing();

    // A start or an outcome means the person is in the survey or done: no more reminders.
    if (patch.startedAt || patch.outcome)
      await tx
        .update(reminderJobs)
        .set({ status: 'cancelled', reason: patch.outcome ? 'outcome' : 'started', doneAt: new Date() })
        .where(and(eq(reminderJobs.invitationId, inv.id), eq(reminderJobs.status, 'pending')));

    // Rewards follow the client's final decision on a complete.
    const decision = inv.outcome === 'complete' ? inv.approval : null;
    if (decision || 'approval' in patch || 'outcome' in patch) {
      const [r] = await tx.select().from(rewardEvents).where(eq(rewardEvents.invitationId, inv.id)).for('update');
      if (r?.status === 'acknowledged' && r.decision === 'approved') {
        if (decision !== 'approved')
          await tx
            .insert(qualityFlags)
            .values({
              tenantId: inv.tenantId,
              projectId: inv.projectId,
              invitationId: inv.id,
              kind: 'reward_after_reversal',
              detail: { outcome: inv.outcome, approval: inv.approval },
            })
            .onConflictDoNothing();
      } else if (!r && decision)
        await tx.insert(rewardEvents).values({
          tenantId: inv.tenantId,
          projectId: inv.projectId,
          invitationId: inv.id,
          idempotencyKey: `s360-reward-${inv.id}`,
          decision,
        });
      else if (r && decision && (r.decision !== decision || r.status === 'cancelled'))
        await tx
          .update(rewardEvents)
          .set({ decision, status: 'pending', detail: null, nextAttemptAt: null, sentAt: null })
          .where(eq(rewardEvents.id, r.id));
      else if (r && !decision && r.status !== 'acknowledged')
        await tx.update(rewardEvents).set({ status: 'cancelled' }).where(eq(rewardEvents.id, r.id));
    }
    return { status: 'recorded', effect: change.effect, invitationId: inv.id };
  }

  /**
   * SampTrek's vendor S2S callback: GET to the template Samp360 DIY gave it, signed over the full URL. A bad
   * signature is a 401 and counted on the connection. A valid one for someone Samp360 DIY never invited is
   * acknowledged and ignored, so SampTrek stops retrying it.
   */
  async callback(
    tenantSlug: string,
    connectionId: string,
    url: string,
    h: { timestamp?: string; signature?: string; idempotencyKey?: string },
    q: { uid?: string; status?: string },
    body = '',
  ) {
    if (!/^[a-z0-9-]{2,63}$/.test(tenantSlug) || !UUID.test(connectionId)) throw problem.notFound();
    const [t] = await this.db.select().from(tenants).where(eq(tenants.slug, tenantSlug)).limit(1);
    if (t?.status !== 'active') throw problem.notFound();
    const conn = await this.ingestion.connection(t.id, connectionId);
    if (!conn?.enabled || conn.kind !== 'samptrek') throw problem.notFound();
    const secret = await this.callbackSecret(conn);
    const v = secret
      ? verifyCallback(secret, h, url, body)
      : ({ ok: false, reason: 'no callback secret is set for this connection' } as const);
    if (!v.ok) {
      await withTenant(this.db, t.id, (tx) =>
        tx
          .update(sourceConnections)
          .set({
            rejectedCount: sql`${sourceConnections.rejectedCount} + 1`,
            lastRejectedAt: new Date(),
            lastRejectedReason: `callback: ${v.reason}`,
          })
          .where(eq(sourceConnections.id, conn.id)),
      );
      throw problem.unauthorized('signature_invalid', 'Callback signature did not verify');
    }
    const kind = kindOf(q.status ?? '');
    if (!kind) throw problem.badRequest('unknown_status', 'status is not a SampTrek outcome');
    const invId = q.uid ? this.exec.signer.verify(q.uid) : null;
    if (!invId) return { status: 'ignored', reason: 'unknown_respondent' };
    const occurredAt = new Date(Number(h.timestamp) * 1000);
    return withTenant(this.db, t.id, async (tx) => {
      const [inv] = await tx.select().from(invitations).where(eq(invitations.id, invId)).for('update');
      if (!inv) return { status: 'ignored', reason: 'unknown_respondent' };
      const [p] = await tx.select({ conn: projects.connectionId }).from(projects).where(eq(projects.id, inv.projectId));
      if (p?.conn !== conn.id) return { status: 'ignored', reason: 'other_connection' };
      const key =
        h.idempotencyKey && h.idempotencyKey.length <= 200 ? `cb:${h.idempotencyKey}` : `cb-${inv.id}-${kind}`;
      const r = await this.record(tx, inv, { kind, source: 'samptrek_callback', occurredAt, dedupeKey: key });
      return { status: r.status, effect: r.effect };
    });
  }

  /**
   * An outcome or a quality review from SampCode's signed webhook, already verified and matched to an invitation.
   * Throws when it came too early, so the inbox tries it again.
   */
  private async sourceOutcome(conn: Connection, o: SourceOutcome): Promise<string> {
    const decision = o.status === 'client_approved' || o.status === 'client_rejected' ? o.status : null;
    const kind = decision ?? kindOf(o.status);
    if (!kind || kind === 'started') return `ignored:unknown_status ${o.status}`;
    return withTenant(this.db, conn.tenantId, async (tx) => {
      const [inv] = await tx.select().from(invitations).where(eq(invitations.id, o.invitationId)).for('update');
      if (!inv) return 'ignored:unknown_respondent';
      const [p] = await tx
        .select({ conn: projects.connectionId, ref: projects.sourceProjectId })
        .from(projects)
        .where(eq(projects.id, inv.projectId));
      if (p?.conn !== conn.id || p.ref !== o.project.id) return 'ignored:other_project';
      if (decision && !inv.outcome) throw new Error('the review arrived before the complete');
      const r = await this.record(tx, inv, {
        kind,
        source: 'sampcode_webhook',
        occurredAt: new Date(o.at),
        dedupeKey: `sc-${o.session}-${kind}`,
        sessionRef: o.session,
      });
      return r.effect;
    });
  }

  // ───────────────────────────── reconciliation ─────────────────────────────

  /**
   * Pulls Samp360 DIY's sessions for a project from SampTrek's sessions API, the source of record, records what
   * was missing, and stores what differed. Safe to run any number of times: every event has a stable dedupe key.
   */
  async reconcile(tenantId: string, projectId: string, actor: Actor) {
    const { p, conn } = await withTenant(this.db, tenantId, async (tx) => {
      const [p] = await tx.select().from(projects).where(eq(projects.id, projectId));
      if (!p) throw problem.notFound('No such project');
      const [conn] = await tx.select().from(sourceConnections).where(eq(sourceConnections.id, p.connectionId));
      return { p, conn: conn! };
    });
    const startedAt = new Date();
    let list: SessionList | null;
    try {
      list = await this.ingestion.sourceFor(conn).getSessions(p.sourceProjectId, conn.vendorCode);
    } catch (e) {
      const msg = e instanceof SourceError ? e.message : (e as Error).message;
      const run = await this.saveRun(tenantId, projectId, actor, startedAt, 'failed', { error: msg }, []);
      throw problem.badGateway('source_unavailable', `${msg} (run ${run.id})`);
    }
    if (list === null) throw problem.notFound(`${SOURCE_NAMES[conn.kind]} does not know this project`);
    const { sessions, truncated } = list;
    const source = `${conn.kind}_sessions` as const;

    const diffs: Record<string, unknown>[] = [];
    const tally = { sessions: sessions.length, matched: 0, applied: 0, duplicates: 0, conflicts: 0, unverified: 0 };
    const seen = new Set<string>();
    const owned = sessions
      .map((s) => ({ s, inv: s.uid ? this.exec.signer.verify(s.uid) : null }))
      .filter((x) => {
        if (!x.inv) diffs.push({ kind: 'unknown_respondent', session: x.s.id, status: x.s.status });
        return !!x.inv;
      });
    for (let i = 0; i < owned.length; i += CHUNK) {
      await withTenant(this.db, tenantId, async (tx) => {
        for (const { s, inv: id } of owned.slice(i, i + CHUNK)) {
          const [inv] = await tx.select().from(invitations).where(eq(invitations.id, id!)).for('update');
          if (inv?.projectId !== projectId) {
            diffs.push({ kind: 'unknown_respondent', session: s.id, status: s.status });
            continue;
          }
          tally.matched++;
          seen.add(inv.id);
          const kind = kindOf(s.status);
          const before = inv.outcome;
          const started = s.startedAt ? new Date(s.startedAt) : null;
          const results: Recorded[] = [];
          if (started)
            results.push(
              await this.record(tx, inv, {
                kind: 'started',
                source,
                occurredAt: started,
                dedupeKey: `st-${s.id}-started`,
                sessionRef: s.id,
              }),
            );
          if (kind && kind !== 'started') {
            if (!s.verified) {
              tally.unverified++;
              diffs.push({ kind: 'unverified_at_source', invitationId: inv.id, session: s.id, status: s.status });
            } else {
              const at = s.outcomeAt ? new Date(s.outcomeAt) : startedAt;
              const r = await this.record(tx, inv, {
                kind,
                source,
                occurredAt: at,
                dedupeKey: `st-${s.id}-${kind}`,
                sessionRef: s.id,
                sourceStartedAt: started,
              });
              results.push(r);
              if (before && before !== kind && r.status === 'recorded')
                diffs.push({
                  kind: 'outcome_mismatch',
                  invitationId: inv.id,
                  session: s.id,
                  had: before,
                  source: kind,
                });
            }
          }
          const decision =
            s.approval === 'APPROVED' ? 'client_approved' : s.approval === 'REJECTED' ? 'client_rejected' : null;
          if (decision)
            results.push(
              await this.record(tx, inv, {
                kind: decision,
                source,
                occurredAt: startedAt,
                dedupeKey: `st-${s.id}-${decision}`,
                sessionRef: s.id,
              }),
            );
          for (const r of results) {
            if (r.status === 'duplicate') tally.duplicates++;
            else if (r.effect === 'conflict') tally.conflicts++;
            else if (r.effect === 'applied') tally.applied++;
          }
        }
      });
    }
    const missing = await withTenant(this.db, tenantId, (tx) =>
      tx
        .select({ id: invitations.id, outcome: invitations.outcome })
        .from(invitations)
        .where(and(eq(invitations.projectId, projectId), isNotNull(invitations.outcome)))
        .limit(100_000),
    );
    // Without the whole list, an older outcome that is not in it proves nothing.
    for (const m of truncated ? [] : missing)
      if (!seen.has(m.id)) diffs.push({ kind: 'missing_at_source', invitationId: m.id, had: m.outcome });

    const after = await withTenant(this.db, tenantId, (tx) => this.counts(tx, eq(invitations.projectId, projectId)));
    const summary = {
      ...tally,
      ...(truncated ? { truncated } : {}),
      differences: diffs.length,
      supply360: after,
      source: {
        complete: sessions.filter((s) => s.status === 'COMPLETE').length,
        approved: sessions.filter((s) => s.approval === 'APPROVED').length,
        rejected: sessions.filter((s) => s.approval === 'REJECTED').length,
      },
    };
    const run = await this.saveRun(tenantId, projectId, actor, startedAt, 'finished', summary, diffs.slice(0, 1000));
    await this.flushOutcomes(tenantId);
    await this.flushRewards(tenantId);
    return { id: run.id, status: run.status, summary, differences: diffs.slice(0, 200) };
  }

  private async saveRun(
    tenantId: string,
    projectId: string,
    actor: Actor,
    startedAt: Date,
    status: string,
    summary: Record<string, unknown>,
    differences: unknown[],
  ) {
    return withTenant(this.db, tenantId, async (tx) => {
      const [run] = await tx
        .insert(reconciliationRuns)
        .values({
          tenantId,
          projectId,
          status,
          summary,
          differences,
          startedBy: actor.userId,
          startedAt,
          finishedAt: new Date(),
        })
        .returning();
      await this.audit.write(tx, actor, {
        action: 'reconciliation.run',
        targetType: 'project',
        targetId: projectId,
        details: { runId: run!.id, status, ...summary },
      });
      return run!;
    });
  }

  // ───────────────────────────── outboxes: outcomes and rewards to MADP ─────────────────────────────

  /** Reports starts and outcomes to MADP. Event ids are stable, so a resend after a crash is harmless. */
  async flushOutcomes(tenantId: string, limit = 1000): Promise<number> {
    const work = await withTenant(this.db, tenantId, async (tx) => {
      const conn = await this.audience.active(tx);
      if (!conn) return null;
      const rows = await tx
        .select({
          id: invitations.id,
          madp: invitations.madpInvitationId,
          outcome: invitations.outcome,
          at: invitations.outcomeAt,
          startedAt: invitations.startedAt,
        })
        .from(invitations)
        .where(and(isNotNull(invitations.outcome), isNull(invitations.outcomeReportedAt)))
        .limit(limit);
      return { conn, rows };
    });
    if (!work?.rows.length) return 0;
    const event = (o: string) => (o === 'partial' ? 'partial' : o);
    try {
      await this.audience.sourceFor(work.conn).participation(
        work.rows.flatMap((r) => [
          ...(r.startedAt
            ? [
                {
                  eventId: `s360-start-${r.id}`,
                  invitationId: r.madp,
                  event: 'start',
                  occurredAt: r.startedAt.toISOString(),
                },
              ]
            : []),
          {
            eventId: `s360-${r.outcome}-${r.id}`,
            invitationId: r.madp,
            event: event(r.outcome!),
            occurredAt: r.at!.toISOString(),
          },
        ]),
      );
    } catch (e) {
      this.log.warn(`outcome report waits: ${(e as Error).message}`);
      return 0;
    }
    await withTenant(this.db, tenantId, (tx) =>
      tx
        .update(invitations)
        .set({ outcomeReportedAt: new Date() })
        .where(
          and(
            inArray(
              invitations.id,
              work.rows.map((r) => r.id),
            ),
            isNotNull(invitations.outcome),
          ),
        ),
    );
    return work.rows.length;
  }

  /**
   * Hands the client's decisions to MADP, which has the panel add the points. FIXTURE acknowledges them (nothing is
   * credited anywhere). What MADP can't take now is tried again by itself; `retryAll` (a person's "Hand over now")
   * does so at once and also repeats refused ones.
   */
  async flushRewards(
    tenantId: string,
    retryAll = false,
    limit = 1000,
  ): Promise<{ acknowledged: number; unavailable: number; refused: number }> {
    const out = { acknowledged: 0, unavailable: 0, refused: 0 };
    const now = new Date();
    const work = await withTenant(this.db, tenantId, async (tx) => {
      const conn = await this.audience.active(tx);
      if (!conn) return null;
      const rows = await tx
        .select({ id: rewardEvents.id, decision: rewardEvents.decision, madp: invitations.madpInvitationId })
        .from(rewardEvents)
        .innerJoin(invitations, eq(invitations.id, rewardEvents.invitationId))
        .where(
          retryAll
            ? inArray(rewardEvents.status, ['pending', 'unavailable', 'refused'])
            : and(
                inArray(rewardEvents.status, ['pending', 'unavailable']),
                or(isNull(rewardEvents.nextAttemptAt), lte(rewardEvents.nextAttemptAt, now)),
              ),
        )
        .orderBy(sql`${rewardEvents.nextAttemptAt} asc nulls first`, asc(rewardEvents.createdAt))
        .limit(limit);
      return { conn, rows };
    });
    if (!work?.rows.length) return out;
    const { conn } = work;
    for (let i = 0; i < work.rows.length; i += REWARDS_PER_CALL) {
      const part = work.rows.slice(i, i + REWARDS_PER_CALL);
      let answers = new Map<string, MdRewards['results'][number]>();
      let failure: string | null = null;
      if (conn.mode !== 'fixture')
        try {
          const r = await (this.audience.sourceFor(conn) as LiveMadp).rewards(
            part.map((x) => ({ invitationId: x.madp, decision: x.decision === 'rejected' ? 'reject' : 'approve' })),
          );
          answers = new Map(r.results.map((x) => [x.invitationId, x]));
        } catch (e) {
          failure =
            e instanceof AudienceError && e.status === 404
              ? 'MADP needs its new version before it can add points; nothing was added'
              : (e as Error).message;
          this.log.warn(`reward decisions wait: ${failure}`);
        }
      await withTenant(this.db, tenantId, async (tx) => {
        for (const row of part) {
          const a = answers.get(row.madp);
          const set =
            conn.mode === 'fixture'
              ? {
                  status: 'acknowledged',
                  detail: 'FIXTURE: acknowledged by the demo MADP; nothing was credited',
                }
              : a?.status === 'done'
                ? { status: 'acknowledged', detail: null, points: a.points }
                : a?.status === 'refused'
                  ? {
                      status: 'refused',
                      detail: REWARD_REFUSALS[a.reason ?? ''] ?? `MADP refused (${a.reason ?? 'no reason'})`,
                    }
                  : {
                      status: 'unavailable',
                      detail: failure ?? 'MADP has not booked this complete yet; tried again by itself',
                    };
          // Only if the decision is still the one that was sent.
          const done = await tx
            .update(rewardEvents)
            .set({
              ...set,
              attempts: sql`${rewardEvents.attempts} + 1`,
              sentAt: set.status === 'acknowledged' ? now : null,
              nextAttemptAt: set.status === 'unavailable' ? new Date(now.getTime() + REWARD_RETRY_MS) : null,
            })
            .where(
              and(
                eq(rewardEvents.id, row.id),
                eq(rewardEvents.decision, row.decision),
                inArray(rewardEvents.status, ['pending', 'unavailable', 'refused']),
              ),
            )
            .returning({ id: rewardEvents.id });
          if (done.length) out[set.status as keyof typeof out]++;
        }
      });
    }
    return out;
  }

  /** One scheduler pass: report outcomes and hand over rewards. */
  async tick(tenantId: string) {
    const outcomesReported = await this.flushOutcomes(tenantId);
    const rewards = await this.flushRewards(tenantId);
    return { outcomesReported, rewardsAcknowledged: rewards.acknowledged };
  }

  /**
   * Reconciles every live project whose last run is older than `minutes`, and every six hours a paused or closed one
   * where the client still has to decide on a recent complete, so those members get their points too. Failures wait for
   * the next pass.
   */
  async autoReconcile(tenantId: string, minutes: number) {
    if (minutes <= 0) return 0;
    const due = await withTenant(this.db, tenantId, (tx) =>
      tx
        .select({ id: projects.id })
        .from(projects)
        .where(
          and(
            or(
              eq(projects.lifecycle, 'live'),
              sql`exists (select 1 from ${invitations} i where i.project_id = ${projects.id} and i.outcome = 'complete'
                and i.approval is null and i.outcome_at > now() - interval '90 days')`,
            ),
            sql`not exists (select 1 from ${reconciliationRuns} r where r.project_id = ${projects.id}
              and r.started_at > now() - make_interval(mins => case when ${projects.lifecycle} = 'live' then ${minutes}::int else greatest(${minutes}::int, 360) end))`,
          ),
        )
        .limit(20),
    );
    let n = 0;
    for (const p of due) {
      try {
        await this.reconcile(tenantId, p.id, systemActor(tenantId));
        n++;
      } catch (e) {
        this.log.warn(`reconciliation of ${p.id} waits: ${(e as Error).message}`);
      }
    }
    return n;
  }

  // ───────────────────────────── quality flags ─────────────────────────────

  async flags(ctx: RequestContext, status?: string, projectId?: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const where = and(
        status ? eq(qualityFlags.status, status) : undefined,
        projectId ? eq(qualityFlags.projectId, projectId) : undefined,
      );
      const rows = await tx
        .select({
          f: qualityFlags,
          projectCode: projects.projectCode,
          countryCode: invitations.countryCode,
          outcome: invitations.outcome,
          loiSeconds: invitations.loiSeconds,
        })
        .from(qualityFlags)
        .innerJoin(projects, eq(projects.id, qualityFlags.projectId))
        .innerJoin(invitations, eq(invitations.id, qualityFlags.invitationId))
        .where(where)
        .orderBy(desc(qualityFlags.createdAt))
        .limit(500);
      const [{ open } = { open: 0 }] = await tx
        .select({ open: count() })
        .from(qualityFlags)
        .where(eq(qualityFlags.status, 'open'));
      return {
        open,
        items: rows.map(({ f, ...r }) => ({
          id: f.id,
          projectId: f.projectId,
          projectCode: r.projectCode,
          invitationId: f.invitationId,
          countryCode: r.countryCode,
          outcome: r.outcome,
          loiSeconds: r.loiSeconds,
          kind: f.kind,
          detail: f.detail,
          status: f.status,
          reviewReason: f.reviewReason,
          reviewedAt: f.reviewedAt?.toISOString() ?? null,
          createdAt: f.createdAt.toISOString(),
        })),
      };
    });
  }

  /** A person accepts (the concern is real) or dismisses a flag. Neither changes the outcome SampTrek reported. */
  async review(ctx: RequestContext, id: string, body: FlagReview) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [f] = await tx.select().from(qualityFlags).where(eq(qualityFlags.id, id)).for('update');
      if (!f) throw problem.notFound('No such flag');
      if (f.status !== 'open') throw problem.conflict('already_reviewed', `This flag was already ${f.status}`);
      const status = body.decision === 'accept' ? 'accepted' : 'dismissed';
      await tx
        .update(qualityFlags)
        .set({ status, reviewedBy: ctx.userId, reviewedAt: new Date(), reviewReason: body.reason })
        .where(eq(qualityFlags.id, id));
      await this.audit.write(tx, actorOf(ctx), {
        action: `quality.flag_${status}`,
        targetType: 'quality_flag',
        targetId: id,
        reason: body.reason,
        details: { kind: f.kind, projectId: f.projectId, invitationId: f.invitationId },
      });
      return { id, status };
    });
  }

  // ───────────────────────────── reads ─────────────────────────────

  /** Outcome counts for invitations matching a condition. */
  async counts(tx: Tx, where: SQL) {
    const [r] = await tx.select(COUNTS).from(invitations).where(where);
    return withRates(r as Record<string, number>);
  }

  async fieldwork(ctx: RequestContext, projectId: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [p] = await tx.select().from(projects).where(eq(projects.id, projectId));
      if (!p) throw problem.notFound('No such project');
      // Counted once per quota and country; the project's and each country's numbers are sums of these.
      const parts = (await tx
        .select({ cellId: invitations.cellId, cc: invitations.countryCode, ...COUNTS })
        .from(invitations)
        .where(eq(invitations.projectId, projectId))
        .groupBy(invitations.cellId, invitations.countryCode)) as unknown as CountPart[];
      const total = sumCounts(parts);
      const markets = await tx.select().from(projectMarkets).where(eq(projectMarkets.projectId, projectId));
      const cells = await tx
        .select()
        .from(quotaCells)
        .where(and(eq(quotaCells.projectId, projectId), eq(quotaCells.removed, false)))
        .orderBy(asc(quotaCells.countryCode), asc(quotaCells.groupName), asc(quotaCells.name));
      const lois = await tx
        .select({ s: invitations.loiSeconds, cc: invitations.countryCode })
        .from(invitations)
        .where(
          and(
            eq(invitations.projectId, projectId),
            eq(invitations.outcome, 'complete'),
            isNotNull(invitations.loiSeconds),
          ),
        );
      const [pol] = await tx
        .select({ pct: executionPolicies.speederPercent })
        .from(executionPolicies)
        .where(eq(executionPolicies.projectId, projectId));
      const [run] = await tx
        .select()
        .from(reconciliationRuns)
        .where(eq(reconciliationRuns.projectId, projectId))
        .orderBy(desc(reconciliationRuns.startedAt))
        .limit(1);
      const [{ openFlags } = { openFlags: 0 }] = await tx
        .select({ openFlags: count() })
        .from(qualityFlags)
        .where(and(eq(qualityFlags.projectId, projectId), eq(qualityFlags.status, 'open')));
      const now = Date.now();
      return {
        project: {
          id: p.id,
          projectCode: p.projectCode,
          name: p.name,
          lifecycle: p.lifecycle,
          fieldEndAt: p.fieldEndAt?.toISOString() ?? null,
          daysLeft: p.fieldEndAt ? Math.ceil((p.fieldEndAt.getTime() - now) / 86_400_000) : null,
        },
        total,
        loi: loiStats(lois.map((x) => x.s!)),
        speederPercent: pol?.pct ?? null,
        openFlags,
        markets: markets.map((m) => {
          const c = sumCounts(parts.filter((x) => x.cc === m.countryCode));
          const ml = loiStats(lois.filter((x) => x.cc === m.countryCode).map((x) => x.s!));
          return {
            countryCode: m.countryCode,
            sourceStatus: m.sourceStatus,
            target: m.vendorTarget,
            expectedLoiMinutes: m.loiMinutes,
            expectedIrPercent: m.irPercent,
            medianLoiMinutes: ml.median,
            ...c,
            remaining: m.vendorTarget ? Math.max(0, m.vendorTarget - (c.complete ?? 0)) : null,
          };
        }),
        cells: cells.map((cell) => {
          const c = sumCounts(parts.filter((x) => x.cellId === cell.id));
          return {
            id: cell.id,
            countryCode: cell.countryCode,
            group: cell.groupName,
            name: cell.name,
            isOpen: cell.isOpen,
            target: cell.allocationTarget,
            complete: c.complete,
            terminate: c.terminate,
            quota_full: c.quota_full,
            incidence: c.incidence,
            reached: !!cell.allocationTarget && (c.complete ?? 0) >= cell.allocationTarget,
          };
        }),
        lastReconciliation: run ? runView(run) : null,
      };
    });
  }

  /** Invited, started and completed per day of the workspace's time zone. */
  async trend(ctx: RequestContext, days = 14): Promise<{ timezone: string; days: TrendDay[] }> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [cfg] = await tx
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, 'tenant'))
        .limit(1);
      const timezone = (cfg?.value as { timezone?: string } | undefined)?.timezone ?? 'UTC';
      const { rows } = await tx.execute<{ day: string; invited: number; started: number; completes: number }>(sql`
        with d as (
          select generate_series(0, ${days}::int - 1) as back
        ), span as (
          select (now() at time zone ${timezone})::date - back as day from d
        ), since as (
          select ((select min(day) from span)::timestamp at time zone ${timezone}) as at
        ), e as (
          select (sent_at at time zone ${timezone})::date as day, 'i' as k, count(*) as n
            from invitations where sent_at >= (select at from since) group by 1
          union all
          select (started_at at time zone ${timezone})::date, 's', count(*)
            from invitations where started_at >= (select at from since) group by 1
          union all
          select (outcome_at at time zone ${timezone})::date, 'c', count(*)
            from invitations where outcome = 'complete' and outcome_at >= (select at from since) group by 1
        )
        select to_char(span.day, 'YYYY-MM-DD') as day,
          coalesce(sum(e.n) filter (where e.k = 'i'), 0)::int as invited,
          coalesce(sum(e.n) filter (where e.k = 's'), 0)::int as started,
          coalesce(sum(e.n) filter (where e.k = 'c'), 0)::int as completes
        from span left join e on e.day = span.day
        group by span.day order by span.day`);
      return { timezone, days: rows };
    });
  }

  /** Every project with fieldwork, for the live overview. */
  async live(ctx: RequestContext) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      // The projects first: counting every invitation there ever was, to show 200 projects, gets slower each month.
      const ps = await tx
        .select({
          id: projects.id,
          projectCode: projects.projectCode,
          name: projects.name,
          lifecycle: projects.lifecycle,
          fieldEndAt: projects.fieldEndAt,
          target: sql<number>`(select coalesce(sum(${projectMarkets.vendorTarget}), 0)::int from ${projectMarkets} where ${projectMarkets.projectId} = projects.id)`,
        })
        .from(projects)
        .orderBy(desc(projects.updatedAt))
        .limit(200);
      const rows = ps.length
        ? await tx
            .select({
              projectId: invitations.projectId,
              sent: COUNTS.sent,
              clicked: COUNTS.clicked,
              started: COUNTS.started,
              complete: sql<number>`count(*) filter (where ${invitations.outcome} = 'complete')::int`,
              terminate: sql<number>`count(*) filter (where ${invitations.outcome} = 'terminate')::int`,
              quotaFull: sql<number>`count(*) filter (where ${invitations.outcome} = 'quota_full')::int`,
            })
            .from(invitations)
            .where(
              inArray(
                invitations.projectId,
                ps.map((p) => p.id),
              ),
            )
            .groupBy(invitations.projectId)
        : [];
      const by = new Map(rows.map(({ projectId, ...c }) => [projectId, c]));
      const family = ps.length
        ? await tx
            .select({
              audience: invitations.audience,
              projects: sql<number>`count(distinct ${invitations.projectId})::int`,
              sent: COUNTS.sent,
              clicked: COUNTS.clicked,
              complete: sql<number>`count(*) filter (where ${invitations.outcome} = 'complete')::int`,
            })
            .from(invitations)
            .where(
              inArray(
                invitations.projectId,
                ps.map((p) => p.id),
              ),
            )
            .groupBy(invitations.audience)
        : [];
      return {
        /** Adults, parents and teens over the projects listed. */
        audiences: SURVEY_AUDIENCES.flatMap((a) => family.filter((x) => x.audience === a)),
        items: ps.map(({ target, ...p }) => {
          const c = by.get(p.id) ?? { sent: 0, clicked: 0, started: 0, complete: 0, terminate: 0, quotaFull: 0 };
          return {
            ...p,
            ...c,
            target,
            fieldEndAt: p.fieldEndAt?.toISOString() ?? null,
            incidence: incidence(c.complete, c.terminate),
          };
        }),
      };
    });
  }

  async participation(ctx: RequestContext, projectId: string, cursor?: string, limit = 100) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      let where = eq(participationEvents.projectId, projectId);
      if (cursor) {
        const [at, rid] = cursor.split('|');
        if (at && rid && UUID.test(rid)) {
          const d = new Date(at);
          where = and(
            where,
            or(
              lt(participationEvents.receivedAt, d),
              and(eq(participationEvents.receivedAt, d), lt(participationEvents.id, rid)),
            ),
          )!;
        }
      }
      const rows = await tx
        .select({ e: participationEvents, countryCode: invitations.countryCode })
        .from(participationEvents)
        .innerJoin(invitations, eq(invitations.id, participationEvents.invitationId))
        .where(where)
        .orderBy(desc(participationEvents.receivedAt), desc(participationEvents.id))
        .limit(limit + 1);
      const items = rows.slice(0, limit);
      const last = items.at(-1)?.e;
      return {
        items: items.map(({ e, countryCode }) => ({
          id: e.id,
          invitationId: e.invitationId,
          countryCode,
          kind: e.kind,
          source: e.source,
          effect: e.effect,
          sessionRef: e.sessionRef,
          occurredAt: e.occurredAt.toISOString(),
          receivedAt: e.receivedAt.toISOString(),
        })),
        nextCursor: rows.length > limit && last ? `${last.receivedAt.toISOString()}|${last.id}` : null,
      };
    });
  }

  async runs(ctx: RequestContext, projectId?: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx
        .select({ r: reconciliationRuns, projectCode: projects.projectCode })
        .from(reconciliationRuns)
        .innerJoin(projects, eq(projects.id, reconciliationRuns.projectId))
        .where(projectId ? eq(reconciliationRuns.projectId, projectId) : undefined)
        .orderBy(desc(reconciliationRuns.startedAt))
        .limit(100);
      return { items: rows.map(({ r, projectCode }) => ({ ...runView(r), projectCode })) };
    });
  }

  async run(ctx: RequestContext, id: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [r] = await tx.select().from(reconciliationRuns).where(eq(reconciliationRuns.id, id));
      if (!r) throw problem.notFound('No such reconciliation run');
      return { ...runView(r), differences: r.differences };
    });
  }

  async rewards(ctx: RequestContext, projectId?: string) {
    const only = projectId ? eq(rewardEvents.projectId, projectId) : undefined;
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx
        .select({ r: rewardEvents, projectCode: projects.projectCode, countryCode: invitations.countryCode })
        .from(rewardEvents)
        .innerJoin(projects, eq(projects.id, rewardEvents.projectId))
        .innerJoin(invitations, eq(invitations.id, rewardEvents.invitationId))
        .where(only)
        .orderBy(desc(rewardEvents.createdAt), desc(rewardEvents.id))
        .limit(500);
      const totals = await tx
        .select({ status: rewardEvents.status, n: count() })
        .from(rewardEvents)
        .where(only)
        .groupBy(rewardEvents.status);
      return {
        totals: Object.fromEntries(totals.map((t) => [t.status, t.n])),
        items: rows.map(({ r, projectCode, countryCode }) => ({
          id: r.id,
          projectId: r.projectId,
          projectCode,
          countryCode,
          invitationId: r.invitationId,
          idempotencyKey: r.idempotencyKey,
          decision: r.decision,
          points: r.points,
          status: r.status,
          detail: r.detail,
          attempts: r.attempts,
          createdAt: r.createdAt.toISOString(),
          sentAt: r.sentAt?.toISOString() ?? null,
        })),
      };
    });
  }

  systemActor(tenantId: string) {
    return systemActor(tenantId);
  }
}

export const runView = (r: typeof reconciliationRuns.$inferSelect) => ({
  id: r.id,
  projectId: r.projectId,
  status: r.status,
  summary: r.summary,
  differenceCount: Array.isArray(r.differences) ? r.differences.length : 0,
  startedAt: r.startedAt.toISOString(),
  finishedAt: r.finishedAt?.toISOString() ?? null,
});
