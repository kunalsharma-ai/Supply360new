import { Inject, Injectable } from '@nestjs/common';
import {
  AudienceCategory,
  TEEN_AGES,
  type AudienceCriteria,
  type ReachView,
  type ReserveRequest,
  type SurveyAudience,
} from '@s360/contracts';
import {
  audienceConnections,
  audienceSelections,
  invitations,
  projectMarkets,
  projects,
  quotaCells,
  reservations,
  reservedRefs,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { randomUUID } from 'node:crypto';
import { and, asc, count, desc, eq, inArray, lte, notInArray } from 'drizzle-orm';
import { actorOf, AuditService, type Actor } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { ENV, type Env } from '../config.js';
import { sealerFor, Sealer } from '../crypto/sealer.js';
import { DB } from '../db/db.module.js';
import { FixtureMadp } from './madp/fixture.js';
import { LiveMadp } from './madp/live.js';
import { AudienceError, type AudienceSource } from './madp/source.js';
import type { MdAttributes } from './madp/types.js';
import { criteriaFor } from './quotas.js';

export type AudienceConnection = typeof audienceConnections.$inferSelect;
export const madpSecretContext = (id: string) => `madp-secret:${id}`;
/** Samp360 DIY's project reference at MADP: opaque, no tenant or client names. */
export const projectRef = (projectId: string) => `s360:${projectId}`;

const DAY = 86_400_000;
const HOLD_DAYS = 7;
/** An admin has to approve a survey for teens first, so those holds last as long as MADP allows. */
const TEEN_HOLD_DAYS = 14;
export const audienceOf = (c: AudienceCriteria | null | undefined): SurveyAudience => c?.audience ?? 'adults';
/** MADP's reasons for leaving someone out, in plain words. */
const EXCLUDED_TEXT: Record<string, string> = {
  membership_not_active: 'not active on the panel',
  minor_excluded: 'under 18',
  no_consent: 'have not accepted the panel’s terms',
  no_email: 'no working e-mail address',
  opted_out: 'asked not to get mails',
  bounced_or_complained: 'mails bounce or were reported as spam',
  already_sent: 'got this mail already',
  frequency_cap_week: 'got enough mails this week',
  frequency_cap_month: 'got enough mails this month',
  reserved_elsewhere: 'picked for another survey',
  same_person: 'the same person on a second panel',
  teen_permission_missing: 'no active permission from the parent',
  teen_age: 'not between 13 and 17',
  parent_not_listed: 'not a parent of a teen on the panel any more',
};
const tooOld = () =>
  problem.conflict(
    'madp_update_needed',
    'This MADP cannot keep to one invitation per person across panels yet. Update MADP, or map the cell to one panel.',
  );
const CLOSED = ['closed', 'source_hold'];
/** MADP hands out and holds at most this many people in one call. */
export const MAX_HOLD = 5000;

@Injectable()
export class AudienceService {
  readonly sealer: Sealer;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
  ) {
    this.sealer = sealerFor(env);
  }

  sourceFor(c: AudienceConnection): AudienceSource {
    if (c.mode === 'fixture') return new FixtureMadp(c.id);
    if (!c.baseUrl || !c.clientId || !c.secretSealed) throw new AudienceError('LIVE connection is incomplete', false);
    return new LiveMadp(c.baseUrl, c.clientId, this.sealer.open(c.secretSealed, madpSecretContext(c.id)));
  }

  /** The tenant's MADP connection in use: the newest enabled one. */
  async active(tx: Tx): Promise<AudienceConnection | null> {
    const [c] = await tx
      .select()
      .from(audienceConnections)
      .where(eq(audienceConnections.enabled, true))
      .orderBy(desc(audienceConnections.createdAt))
      .limit(1);
    return c ?? null;
  }

  async activeOrThrow(tx: Tx) {
    const c = await this.active(tx);
    if (!c) throw problem.conflict('no_audience_source', 'Connect MADP first (Integrations, MADP)');
    return c;
  }

  /** Wraps a MADP call so an upstream failure is a clear 502, never a 500. */
  async call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof AudienceError) {
        if (e.outdated) throw problem.conflict('madp_update_needed', e.message);
        if (e.status === 400 || e.status === 404) throw problem.badRequest('madp_rejected', e.message);
        throw problem.badGateway('madp_unavailable', e.message);
      }
      throw e;
    }
  }

  /** Attributes Samp360 DIY may filter on: never special-category (health and the like). */
  async catalogue(c: AudienceConnection): Promise<MdAttributes> {
    const a = await this.call(() => this.sourceFor(c).attributes());
    return { ...a, attributes: a.attributes.filter((x) => x.sensitivity !== 'special_category') };
  }

  /** Every attribute must be one MADP lists for Samp360 DIY, and none may be special-category. */
  async validate(c: AudienceConnection, criteria: AudienceCriteria) {
    const family = audienceOf(criteria) !== 'adults';
    if (family && criteria.categories?.length)
      throw problem.badRequest(
        'not_for_family',
        'The type of person is only for adults. Clear it for parents or teens',
      );
    if (!family && criteria.teenAges?.length)
      throw problem.badRequest('not_for_adults', "A teen's age is only for parents or teens");
    if (!criteria.attributes?.length) return;
    const all = await this.call(() => this.sourceFor(c).attributes());
    for (const f of criteria.attributes) {
      const a = all.attributes.find((x) => x.key === f.key);
      if (!a) throw problem.badRequest('unknown_attribute', `MADP has no attribute ${f.key}`);
      if (a.sensitivity === 'special_category')
        throw problem.forbidden(
          'sensitive_attribute',
          `${a.label} is special-category data; Samp360 DIY never filters on it`,
        );
    }
  }

  /** Before criteria are saved: `validate`, and every attribute filter must be able to match someone. */
  async validateForSave(c: AudienceConnection, criteria: AudienceCriteria) {
    await this.validate(c, criteria);
    if (!criteria.attributes?.length) return;
    const all = await this.call(() => this.sourceFor(c).attributes());
    for (const f of criteria.attributes) {
      const a = all.attributes.find((x) => x.key === f.key)!;
      if (a.approvedMappings === 0)
        throw problem.badRequest(
          'attribute_not_mapped',
          `${a.label} has no approved question in MADP, so nobody can match it. Approve one on MADP's Mappings page first.`,
        );
      // "value" is what the form used to fill in when nobody typed anything.
      if (f.values.every((v) => v === 'value') && !a.values?.includes('value'))
        throw problem.badRequest('attribute_value_missing', `Choose or type a value for ${a.label}`);
    }
  }

  /** Lazily ends holds that ran out: their rows go, so they stop counting against caps or blocking references. */
  private async expire(tx: Tx, projectId: string, now: Date) {
    await tx.delete(reservedRefs).where(and(eq(reservedRefs.projectId, projectId), lte(reservedRefs.expiresAt, now)));
    await tx
      .update(reservations)
      .set({ status: 'expired' })
      .where(
        and(eq(reservations.projectId, projectId), eq(reservations.status, 'active'), lte(reservations.expiresAt, now)),
      );
  }

  /**
   * Locks the project and checks a cell can take a reservation: open, mapped, capped and not mixing panels by accident.
   * Returns what a reservation needs, including how many more people the cell may hold.
   */
  async prepareHold(tx: Tx, projectId: string, cellId: string, now: Date, capped = true) {
    const [p] = await tx.select().from(projects).where(eq(projects.id, projectId)).for('update');
    if (!p) throw problem.notFound('No such project');
    if (CLOSED.includes(p.lifecycle))
      throw problem.conflict(
        'project_stopped',
        `The project is ${p.lifecycle.replace('_', ' ')}; nothing can be reserved`,
      );
    const [cell] = await tx
      .select()
      .from(quotaCells)
      .where(and(eq(quotaCells.id, cellId), eq(quotaCells.projectId, projectId)));
    if (!cell) throw problem.notFound('No such quota cell');
    if (cell.removed || !cell.isOpen) throw problem.conflict('cell_closed', 'This cell is closed at the source');
    if (!cell.criteria) throw problem.conflict('cell_unmapped', 'Map this cell to MADP criteria first');
    const conn = await this.activeOrThrow(tx);

    await this.expire(tx, projectId, now);
    const criteria = criteriaFor(cell);
    const panels = criteria.panels!;
    const [other] = await tx
      .select({ panel: reservedRefs.panel })
      .from(reservedRefs)
      .where(and(eq(reservedRefs.projectId, projectId), notInArray(reservedRefs.panel, panels)))
      .limit(1);
    // A project mixes panels only once someone maps one of its cells to several (or it has already invited people on
    // another panel); MADP then keeps to one membership per person for every hold of the project.
    const [invited] = await tx
      .select({ id: invitations.id })
      .from(invitations)
      .where(and(eq(invitations.projectId, projectId), notInArray(invitations.panel, panels)))
      .limit(1);
    const mapped =
      panels.length > 1 ||
      (
        await tx.select({ criteria: quotaCells.criteria }).from(quotaCells).where(eq(quotaCells.projectId, projectId))
      ).some((c) => ((c.criteria as AudienceCriteria | null)?.panels?.length ?? 0) > 1);
    if (other && !mapped)
      throw problem.conflict(
        'panel_mixing',
        `This project already holds ${other.panel} people. MADP gives one reference per panel membership, so mixing panels could invite one person twice. To use several panels, pick them together in a cell's mapping.`,
      );
    const [{ n: held } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(reservedRefs)
      .where(eq(reservedRefs.cellId, cellId));
    // No limit unless someone set one; a person who types how many to invite is never cut by it.
    const room = capped && cell.inviteCap ? cell.inviteCap - held : MAX_HOLD;
    if (room <= 0)
      throw problem.conflict('cap_reached', `This cell already holds ${held} of its cap of ${cell.inviteCap}`);
    // Held or already invited: a hold runs out after some days, an invitation never makes room for a second one.
    const mine = new Set(
      [
        ...(await tx.select({ ref: reservedRefs.ref }).from(reservedRefs).where(eq(reservedRefs.projectId, projectId))),
        ...(await tx.select({ ref: invitations.ref }).from(invitations).where(eq(invitations.projectId, projectId))),
      ].map((r) => r.ref),
    );
    return { p, cell, conn, criteria, panels, onePerPerson: mapped || !!invited, held, room, mine };
  }

  /**
   * Asks MADP to hold the picked references and records the hold. MADP re-checks each one (unknown, held for
   * another project, and so on) and refuses those it will not hold.
   */
  async hold(
    tx: Tx,
    ctx: RequestContext,
    h: Awaited<ReturnType<AudienceService['prepareHold']>>,
    picked: { ref: string; panel: string }[],
    o: {
      requested: number;
      expiresInDays: number;
      origin: 'match' | 'recontact';
      criteria: unknown;
      dataMode: string;
      eligible: number | null;
      returned: number;
      excluded: unknown;
    },
    now: Date,
  ) {
    const { p, cell, conn } = h;
    const src = this.sourceFor(conn);
    const selectionId = randomUUID();
    const expiresAt = new Date(now.getTime() + o.expiresInDays * DAY);
    const r = await this.call(() =>
      src.reserve(
        {
          projectRef: projectRef(p.id),
          refs: picked.map((x) => x.ref),
          expiresAt: expiresAt.toISOString(),
          ...(h.onePerPerson ? { onePerPerson: true } : {}),
          ...(audienceOf(h.criteria) === 'adults' ? {} : { audience: audienceOf(h.criteria) }),
        },
        `s360-${selectionId}`,
      ),
    );
    if (h.onePerPerson && !r.onePerPerson) {
      await this.call(() => src.release(r.reservationId));
      throw tooOld();
    }
    const refused = new Set(r.refused.map((x) => x.ref));
    const keep = picked.filter((x) => !refused.has(x.ref));
    await tx.insert(audienceSelections).values({
      id: selectionId,
      tenantId: ctx.tenantId,
      projectId: p.id,
      cellId: cell.id,
      connectionId: conn.id,
      dataMode: o.dataMode,
      criteria: o.criteria,
      eligible: o.eligible,
      returned: o.returned,
      excluded: o.excluded,
      refs: picked.map((x) => x.ref),
      createdBy: ctx.userId,
    });
    const [res] = await tx
      .insert(reservations)
      .values({
        tenantId: ctx.tenantId,
        projectId: p.id,
        cellId: cell.id,
        selectionId,
        connectionId: conn.id,
        externalId: r.reservationId,
        origin: o.origin,
        requested: o.requested,
        held: keep.length,
        refused: r.refused,
        expiresAt: new Date(r.expiresAt),
        createdBy: ctx.userId,
      })
      .returning();
    if (keep.length)
      await tx
        .insert(reservedRefs)
        .values(
          keep.map((x) => ({
            tenantId: ctx.tenantId,
            projectId: p.id,
            cellId: cell.id,
            reservationId: res!.id,
            ref: x.ref,
            panel: x.panel,
            expiresAt: new Date(r.expiresAt),
          })),
        )
        .onConflictDoNothing();
    await this.audit.write(tx, actorOf(ctx), {
      action: o.origin === 'recontact' ? 'audience.recontact_reserved' : 'audience.reserved',
      targetType: 'quota_cell',
      targetId: cell.id,
      details: {
        projectId: p.id,
        reservationId: res!.id,
        madpReservationId: r.reservationId,
        requested: o.requested,
        held: keep.length,
        refused: r.refused.length,
        eligible: o.eligible,
        dataMode: o.dataMode,
      },
    });
    return { reservationId: res!.id, selectionId, held: keep.length, refused: r.refused, expiresAt: r.expiresAt };
  }

  /**
   * Selects and reserves people for one cell. The project row lock serialises every reservation of a project,
   * so concurrent requests can never hold more than the cell's cap, and the unique (project, ref) index means one
   * MADP reference is never held twice for a project.
   */
  async reserve(ctx: RequestContext, projectId: string, cellId: string, body: ReserveRequest) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const now = new Date();
      const h = await this.prepareHold(tx, projectId, cellId, now);
      const want = Math.min(body.count, h.room);
      const m = await this.call(() =>
        this.sourceFor(h.conn).match({
          ...h.criteria,
          projectRef: projectRef(projectId),
          limit: Math.min(5000, want + h.mine.size),
          ...(h.onePerPerson ? { onePerPerson: true } : {}),
        }),
      );
      if (h.onePerPerson && !m.onePerPerson) throw tooOld();
      const picked = m.members.filter((x) => !h.mine.has(x.ref)).slice(0, want);
      if (!picked.length)
        throw problem.conflict(
          'no_audience',
          m.suppressed
            ? `Fewer than ${m.minimumCellSize} eligible people match; MADP returns no references`
            : 'Everyone who can be invited has it already',
        );
      const r = await this.hold(
        tx,
        ctx,
        h,
        picked,
        {
          requested: want,
          expiresInDays: body.expiresInDays,
          origin: 'match',
          criteria: h.criteria,
          dataMode: m.dataMode,
          eligible: m.eligible,
          returned: m.returned,
          excluded: m.excluded,
        },
        now,
      );
      return {
        ...r,
        requested: body.count,
        cappedTo: want,
        eligible: m.eligible,
        excluded: m.excluded,
        dataMode: m.dataMode,
        cellHeld: h.held + r.held,
        cap: h.cell.inviteCap,
      };
    });
  }

  /**
   * Picks up to `count` more people for a cell right before they are invited, and holds them so no other project takes
   * them. MADP lists at most 5,000 people per question, always in the same order, so once a project has used those the
   * audience is asked for in parts: by panel, then by group, then verified e-mails. Returns fewer than asked for, with
   * the reason, when there are no more.
   */
  async take(
    ctx: RequestContext,
    projectId: string,
    cellId: string,
    count: number,
  ): Promise<{ held: number; why: string | null }> {
    let held = 0;
    let left = 0;
    const one = (part: AudienceCriteria) =>
      withTenant(this.db, ctx.tenantId, async (tx) => {
        const now = new Date();
        const h = await this.prepareHold(tx, projectId, cellId, now, false);
        const want = Math.min(count - held, MAX_HOLD);
        const m = await this.call(() =>
          this.sourceFor(h.conn).match({
            ...h.criteria,
            ...part,
            projectRef: projectRef(projectId),
            limit: Math.min(MAX_HOLD, want + h.mine.size),
            ...(h.onePerPerson ? { onePerPerson: true } : {}),
          }),
        );
        if (h.onePerPerson && !m.onePerPerson) throw tooOld();
        const picked = m.members.filter((x) => !h.mine.has(x.ref)).slice(0, want);
        if (picked.length)
          held += (
            await this.hold(
              tx,
              ctx,
              h,
              picked,
              {
                requested: want,
                expiresInDays: audienceOf(h.criteria) === 'teens' ? TEEN_HOLD_DAYS : HOLD_DAYS,
                origin: 'match',
                criteria: { ...h.criteria, ...part },
                dataMode: m.dataMode,
                eligible: m.eligible,
                returned: m.returned,
                excluded: m.excluded,
              },
              now,
            )
          ).held;
        const unseen = (m.eligible ?? 0) - m.returned;
        return { criteria: h.criteria, few: m.suppressed ? m.minimumCellSize : 0, unseen };
      });

    const first = await one({});
    left = first.unseen;
    if (held < count && first.unseen > 0) {
      const { panels = [], categories, verifiedEmailOnly } = first.criteria;
      const family = audienceOf(first.criteria) !== 'adults';
      // Parents and teens have no type of person: they are asked for by the teen's age instead.
      const groups = family ? [] : categories?.length ? categories : AudienceCategory.options;
      const ages = family ? (first.criteria.teenAges?.length ? first.criteria.teenAges : [...TEEN_AGES]) : [];
      const parts: AudienceCriteria[] = [
        ...(panels.length > 1 ? panels.map((p) => ({ panels: [p] })) : []),
        ...panels.flatMap((p) => (groups.length > 1 ? groups.map((c) => ({ panels: [p], categories: [c] })) : [])),
        ...panels.flatMap((p) => (ages.length > 1 ? ages.map((a) => ({ panels: [p], teenAges: [a] })) : [])),
        ...(verifiedEmailOnly ? [] : panels.map((p) => ({ panels: [p], verifiedEmailOnly: true }))),
      ];
      for (const part of parts) {
        if (held >= count) break;
        await one(part);
      }
    }
    if (held >= count) return { held, why: null };
    return {
      held,
      why:
        left > 0
          ? 'MADP lists at most 5,000 people of one panel and group for a project, and all of those have it'
          : first.few && !held
            ? `Fewer than ${first.few} people can be invited, and MADP gives no one then`
            : 'Everyone who can be invited has it',
    };
  }

  /** How many people of an audience can really be invited for the project now, and why MADP leaves others out. */
  async reach(ctx: RequestContext, projectId: string, cellId: string, tried?: AudienceCriteria): Promise<ReachView> {
    const q = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const [cell] = await tx
        .select()
        .from(quotaCells)
        .where(and(eq(quotaCells.id, cellId), eq(quotaCells.projectId, projectId)));
      if (!cell) throw problem.notFound('No such quota cell');
      const criteria = criteriaFor(tried ? { countryCode: cell.countryCode, criteria: tried } : cell);
      if (!criteria.panels?.length) throw problem.conflict('cell_unmapped', 'Choose the audience first');
      const all = await tx
        .select({ criteria: quotaCells.criteria })
        .from(quotaCells)
        .where(eq(quotaCells.projectId, projectId));
      const invited = await tx
        .select({ ref: invitations.ref, cellId: invitations.cellId })
        .from(invitations)
        .where(eq(invitations.projectId, projectId));
      return {
        conn: await this.activeOrThrow(tx),
        criteria,
        invited,
        several: [criteria, ...all.map((c) => c.criteria as AudienceCriteria | null)].some(
          (c) => (c?.panels?.length ?? 0) > 1,
        ),
      };
    });
    await this.validate(q.conn, q.criteria);
    const m = await this.call(() =>
      this.sourceFor(q.conn).match({
        ...q.criteria,
        projectRef: projectRef(projectId),
        limit: Math.min(MAX_HOLD, Math.max(1, q.invited.length)),
        ...(q.several ? { onePerPerson: true } : {}),
      }),
    );
    // MADP still counts the people of this project who have the survey already; they never get it twice.
    const have = new Set(q.invited.map((i) => i.ref));
    const again = m.members.filter((x) => have.has(x.ref)).length;
    return {
      canInvite: m.eligible === null ? null : Math.max(0, m.eligible - again),
      minimum: m.minimumCellSize,
      invited: q.invited.filter((i) => i.cellId === cellId).length,
      excluded: Object.entries(m.excluded)
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([reason, n]) => ({ reason, text: EXCLUDED_TEXT[reason] ?? reason.replace(/_/g, ' '), count: n })),
    };
  }

  /**
   * Lets go of everyone picked for a cell (or the whole project) who was not invited. A hold with invited people stays
   * at MADP, because releasing it there would take the survey back from them.
   */
  async letGo(tx: Tx, actor: Actor, projectId: string, cellId?: string) {
    const held = await tx
      .select({ id: reservedRefs.reservationId, ref: reservedRefs.ref, invited: invitations.id })
      .from(reservedRefs)
      .leftJoin(
        invitations,
        and(eq(invitations.projectId, reservedRefs.projectId), eq(invitations.ref, reservedRefs.ref)),
      )
      .where(
        cellId
          ? and(eq(reservedRefs.projectId, projectId), eq(reservedRefs.cellId, cellId))
          : eq(reservedRefs.projectId, projectId),
      );
    const used = new Set(held.filter((h) => h.invited).map((h) => h.id));
    const free = held.filter((h) => !h.invited);
    for (let i = 0; i < free.length; i += 1000)
      await tx.delete(reservedRefs).where(
        and(
          eq(reservedRefs.projectId, projectId),
          inArray(
            reservedRefs.ref,
            free.slice(i, i + 1000).map((h) => h.ref),
          ),
        ),
      );
    const whole = [...new Set(free.map((h) => h.id))].filter((id) => !used.has(id));
    for (const id of whole) {
      const [x] = await tx.select().from(reservations).where(eq(reservations.id, id));
      const [conn] = await tx.select().from(audienceConnections).where(eq(audienceConnections.id, x!.connectionId));
      try {
        await this.sourceFor(conn!).release(x!.externalId);
      } catch (e) {
        // Gone already, or MADP is away: the hold ends there by itself on its date.
        if (!(e instanceof AudienceError)) throw e;
      }
      await tx.update(reservations).set({ status: 'released', releasedAt: new Date() }).where(eq(reservations.id, id));
    }
    if (free.length)
      await this.audit.write(tx, actor, {
        action: 'audience.released',
        targetType: cellId ? 'quota_cell' : 'project',
        targetId: cellId ?? projectId,
        details: { projectId, released: free.length, reservations: whole.length },
      });
    return free.length;
  }

  async release(ctx: RequestContext, projectId: string, reservationId: string, reason: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for('update');
      const [r] = await tx
        .select()
        .from(reservations)
        .where(and(eq(reservations.id, reservationId), eq(reservations.projectId, projectId)));
      if (!r) throw problem.notFound('No such reservation');
      if (r.status !== 'active') throw problem.conflict('not_active', `This reservation is ${r.status}`);
      const [conn] = await tx.select().from(audienceConnections).where(eq(audienceConnections.id, r.connectionId));
      try {
        await this.sourceFor(conn!).release(r.externalId);
      } catch (e) {
        // Already released or expired at MADP: the local hold is ended all the same.
        if (!(e instanceof AudienceError && (e.status === 404 || e.status === 409))) {
          throw e instanceof AudienceError ? problem.badGateway('madp_unavailable', e.message) : e;
        }
      }
      const gone = await tx
        .delete(reservedRefs)
        .where(eq(reservedRefs.reservationId, r.id))
        .returning({ ref: reservedRefs.ref });
      await tx
        .update(reservations)
        .set({ status: 'released', releasedAt: new Date() })
        .where(eq(reservations.id, r.id));
      await this.audit.write(tx, actorOf(ctx), {
        action: 'audience.released',
        targetType: 'quota_cell',
        targetId: r.cellId,
        reason,
        details: { projectId, reservationId: r.id, released: gone.length },
      });
      return { reservationId: r.id, status: 'released', released: gone.length };
    });
  }

  async reservationsOf(tx: Tx, projectId: string) {
    return tx
      .select()
      .from(reservations)
      .where(eq(reservations.projectId, projectId))
      .orderBy(desc(reservations.createdAt))
      .limit(100);
  }

  async marketsOf(tx: Tx, projectId: string) {
    return tx
      .select()
      .from(projectMarkets)
      .where(eq(projectMarkets.projectId, projectId))
      .orderBy(asc(projectMarkets.countryCode));
  }
}
