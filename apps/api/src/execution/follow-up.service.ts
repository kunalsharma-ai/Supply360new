import { Inject, Injectable } from '@nestjs/common';
import { executionPolicies, invitations, projects, quotaCells, reminderJobs, withTenant, type Db } from '@s360/db';
import { and, asc, count, desc, eq, gt, inArray, isNull, max, sql } from 'drizzle-orm';
import { actorOf, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { DB } from '../db/db.module.js';
import { memberCode, memberSearchSql } from '../common/member-code.js';
import { ExecutionService } from './execution.service.js';

const DAY = 24 * 60 * 60_000;
const PAGE = 100;

/** Why a person can't be followed up now, in words; null when they can. */
type Why = string | null;

export interface InvitedRow {
  id: string;
  /** The MADP reference; names and contact details stay in MADP. */
  ref: string;
  /** Short code for the person, the same one MADP shows and searches, e.g. T2O-3FA9-C21B. */
  code: string;
  panel: string;
  countryCode: string;
  cell: string;
  sentAt: string | null;
  mailOpenedAt: string | null;
  surveyOpenedAt: string | null;
  outcome: string | null;
  followUps: number;
  lastFollowUpAt: string | null;
  /** waiting = sent and survey not opened yet; opened; finished (an outcome); not_sent. */
  state: 'waiting' | 'opened' | 'finished' | 'not_sent';
  canFollowUp: boolean;
  why: Why;
  /** When the next automatic reminder goes, and how many are still to go; null/0 when none. */
  nextAutoAt: string | null;
  autoLeft: number;
}

/**
 * Everyone a project's survey was sent to, by country, and a Follow up for each person who has not opened the
 * survey. A follow-up is a reminder through MADP (the same channel, consent and limits as the automatic reminders):
 * the next automatic reminder is brought forward, or one more is added. People are shown by panel reference only.
 */
@Injectable()
export class FollowUpService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly exec: ExecutionService,
  ) {}

  async list(
    ctx: RequestContext,
    projectId: string,
    o: { country?: string; show?: string; page?: number; q?: string },
  ) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [p] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId));
      if (!p) throw problem.notFound('No such project');
      const now = new Date();
      const [policy] = await tx
        .select({ offsets: executionPolicies.reminderOffsetsHours })
        .from(executionPolicies)
        .where(eq(executionPolicies.projectId, projectId));
      const base = [eq(invitations.projectId, projectId)];
      const byCountry = await tx
        .select({
          countryCode: invitations.countryCode,
          invited: count(),
          waiting: sql<number>`count(*) filter (where ${invitations.sentAt} is not null and ${invitations.clickedAt} is null and ${invitations.outcome} is null)::int`,
          opened: sql<number>`count(*) filter (where ${invitations.clickedAt} is not null)::int`,
        })
        .from(invitations)
        .where(and(...base))
        .groupBy(invitations.countryCode)
        .orderBy(asc(invitations.countryCode));
      const where = [...base];
      if (o.country) where.push(eq(invitations.countryCode, o.country));
      if (o.q) {
        const found = memberSearchSql(invitations.ref, invitations.panel, o.q);
        if (!found)
          throw problem.badRequest('bad_search', 'Type a member code such as T2O-3FA9-C21B, or a MADP reference');
        where.push(found);
      }
      if (o.show !== 'all')
        where.push(sql`${invitations.sentAt} is not null`, isNull(invitations.clickedAt), isNull(invitations.outcome));
      const page = Math.max(1, o.page ?? 1);
      const rows = await tx
        .select({ inv: invitations, cell: quotaCells.name })
        .from(invitations)
        .innerJoin(quotaCells, eq(quotaCells.id, invitations.cellId))
        .where(and(...where))
        .orderBy(desc(invitations.sentAt), asc(invitations.ref))
        .limit(PAGE + 1)
        .offset((page - 1) * PAGE);
      const ids = rows.slice(0, PAGE).map((r) => r.inv.id);
      const jobs = ids.length
        ? await tx
            .select({
              invitationId: reminderJobs.invitationId,
              status: reminderJobs.status,
              doneAt: reminderJobs.doneAt,
              dueAt: reminderJobs.dueAt,
            })
            .from(reminderJobs)
            .where(inArray(reminderJobs.invitationId, ids))
        : [];
      const total = (
        await tx
          .select({ n: count() })
          .from(invitations)
          .where(and(...where))
      )[0]!.n;
      return {
        /** Hours after the invitation for each automatic reminder; null when the project has no policy yet. */
        auto: policy ? { offsetsHours: policy.offsets as number[] } : null,
        countries: byCountry,
        total,
        page,
        more: rows.length > PAGE,
        rows: rows.slice(0, PAGE).map(({ inv, cell }): InvitedRow => {
          const mine = jobs.filter((j) => j.invitationId === inv.id);
          const sent = mine.filter((j) => j.status === 'sent' && j.doneAt);
          const last = sent.map((j) => j.doneAt!).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
          const why = whyNot(inv, last, now);
          const pending = mine
            .filter((j) => j.status === 'pending')
            .map((j) => j.dueAt)
            .sort((a, b) => a.getTime() - b.getTime());
          const waiting = !!inv.sentAt && !inv.clickedAt && !inv.outcome;
          return {
            id: inv.id,
            ref: inv.ref,
            code: memberCode(inv.panel, inv.ref),
            panel: inv.panel,
            countryCode: inv.countryCode,
            cell,
            sentAt: inv.sentAt?.toISOString() ?? null,
            mailOpenedAt: inv.openedAt?.toISOString() ?? null,
            surveyOpenedAt: inv.clickedAt?.toISOString() ?? null,
            outcome: inv.outcome,
            followUps: sent.length,
            lastFollowUpAt: last?.toISOString() ?? null,
            state: !inv.sentAt ? 'not_sent' : inv.outcome ? 'finished' : inv.clickedAt ? 'opened' : 'waiting',
            canFollowUp: !why,
            why,
            nextAutoAt: waiting && pending[0] ? pending[0].toISOString() : null,
            autoLeft: waiting ? pending.length : 0,
          };
        }),
      };
    });
  }

  /** Follow up the given people, or everyone waiting in a country. Returns how many were sent now. */
  async followUp(ctx: RequestContext, projectId: string, body: { ids?: string[]; countryCode?: string }) {
    if (!body.ids?.length && !body.countryCode)
      throw problem.badRequest('nothing_chosen', 'Choose people or a country');
    const now = new Date();
    const queued = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const [p] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId));
      if (!p) throw problem.notFound('No such project');
      const where = [eq(invitations.projectId, projectId), isNull(invitations.clickedAt), isNull(invitations.outcome)];
      if (body.ids?.length) where.push(inArray(invitations.id, body.ids));
      if (body.countryCode) where.push(eq(invitations.countryCode, body.countryCode));
      const invs = await tx
        .select()
        .from(invitations)
        .where(and(...where))
        .limit(1000)
        .for('update');
      const queued: string[] = [];
      const skipped: Record<string, number> = {};
      for (const inv of invs) {
        const [last] = await tx
          .select({ at: max(reminderJobs.doneAt) })
          .from(reminderJobs)
          .where(and(eq(reminderJobs.invitationId, inv.id), eq(reminderJobs.status, 'sent')));
        const why = whyNot(inv, last?.at ?? null, now);
        if (why) {
          skipped[why] = (skipped[why] ?? 0) + 1;
          continue;
        }
        // Bring the next automatic reminder forward; without one, add one more.
        const [next] = await tx
          .select({ id: reminderJobs.id })
          .from(reminderJobs)
          .where(and(eq(reminderJobs.invitationId, inv.id), eq(reminderJobs.status, 'pending')))
          .orderBy(asc(reminderJobs.dueAt))
          .limit(1);
        if (next)
          await tx
            .update(reminderJobs)
            .set({ dueAt: now, reason: 'follow_up' })
            .where(and(eq(reminderJobs.id, next.id), gt(reminderJobs.dueAt, now)));
        else {
          const [m] = await tx
            .select({ n: max(reminderJobs.attempt) })
            .from(reminderJobs)
            .where(eq(reminderJobs.invitationId, inv.id));
          await tx.insert(reminderJobs).values({
            tenantId: ctx.tenantId,
            projectId,
            invitationId: inv.id,
            attempt: (m?.n ?? 0) + 1,
            dueAt: now,
            reason: 'follow_up',
          });
        }
        queued.push(inv.id);
      }
      if (queued.length)
        await this.audit.write(tx, actorOf(ctx), {
          action: 'invitations.followed_up',
          targetType: 'project',
          targetId: projectId,
          details: { count: queued.length, countryCode: body.countryCode ?? null, skipped },
        });
      return { queued, skipped };
    });
    const sent = queued.queued.length ? await this.exec.processReminders(ctx.tenantId, now) : 0;
    return { followedUp: queued.queued.length, sent, skipped: queued.skipped };
  }
  /**
   * Sets the automatic reminder schedule (the policy's reminders) and, by default, gives it to everyone already
   * invited who has not opened the survey: their pending reminders are replaced by the new times still ahead.
   * Reminders already sent stay as they are, and nobody who opened or finished is touched.
   */
  async setAutoReminders(
    ctx: RequestContext,
    projectId: string,
    body: { offsetsHours: number[]; applyToSent: boolean },
  ) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [p] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for('update');
      if (!p) throw problem.notFound('No such project');
      const [policy] = await tx.select().from(executionPolicies).where(eq(executionPolicies.projectId, projectId));
      if (!policy) throw problem.conflict('no_policy', 'Save Mode and limits for this project first');
      await tx
        .update(executionPolicies)
        .set({
          reminderOffsetsHours: body.offsetsHours,
          version: policy.version + 1,
          updatedBy: ctx.userId,
          updatedAt: new Date(),
        })
        .where(eq(executionPolicies.projectId, projectId));
      let rescheduled = 0;
      if (body.applyToSent) {
        const now = new Date();
        const open = await tx
          .select({ id: invitations.id, sentAt: invitations.sentAt })
          .from(invitations)
          .where(
            and(
              eq(invitations.projectId, projectId),
              sql`${invitations.sentAt} is not null`,
              isNull(invitations.clickedAt),
              isNull(invitations.outcome),
              gt(invitations.expiresAt, now),
            ),
          );
        for (const inv of open) {
          await tx
            .update(reminderJobs)
            .set({ status: 'cancelled', reason: 'schedule_changed', doneAt: now })
            .where(and(eq(reminderJobs.invitationId, inv.id), eq(reminderJobs.status, 'pending')));
          const due = body.offsetsHours
            .map((h) => new Date(inv.sentAt!.getTime() + h * 3_600_000))
            .filter((d) => d > now);
          if (!due.length) continue;
          const [m] = await tx
            .select({ n: max(reminderJobs.attempt) })
            .from(reminderJobs)
            .where(eq(reminderJobs.invitationId, inv.id));
          await tx.insert(reminderJobs).values(
            due.map((dueAt, i) => ({
              tenantId: ctx.tenantId,
              projectId,
              invitationId: inv.id,
              attempt: (m?.n ?? 0) + 1 + i,
              dueAt,
            })),
          );
          rescheduled++;
        }
      }
      await this.audit.write(tx, actorOf(ctx), {
        action: 'invitations.auto_reminders_set',
        targetType: 'project',
        targetId: projectId,
        details: {
          from: policy.reminderOffsetsHours,
          to: body.offsetsHours,
          applyToSent: body.applyToSent,
          rescheduled,
        },
      });
      return { offsetsHours: body.offsetsHours, rescheduled };
    });
  }
}

function whyNot(
  inv: { sentAt: Date | null; clickedAt: Date | null; outcome: string | null; expiresAt: Date; bouncedAt: Date | null },
  lastFollowUp: Date | null,
  now: Date,
): Why {
  if (!inv.sentAt) return 'Not sent yet';
  if (inv.clickedAt) return 'Already opened the survey';
  if (inv.outcome) return 'Already finished';
  if (inv.expiresAt <= now) return 'Link expired';
  if (inv.bouncedAt) return 'Mail bounced';
  // MADP refuses a second message within a day; say so here instead of trying.
  const lastMessage = Math.max(inv.sentAt.getTime(), lastFollowUp?.getTime() ?? 0);
  if (now.getTime() - lastMessage < DAY) return 'Last message less than a day ago';
  return null;
}
