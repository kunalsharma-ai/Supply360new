import { Controller, HttpCode, Inject, Injectable, Param, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { MadpDeliveryEvents } from '@s360/contracts';
import {
  audienceConnections,
  deliveryEvents,
  invitations,
  madpCallbackNonces,
  reminderJobs,
  surveyQuestions,
  tenants,
  withTenant,
  type Db,
} from '@s360/db';
import { timingSafeEqual } from 'node:crypto';
import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import { SignedInbound } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { DB } from '../db/db.module.js';
import { AudienceService, madpSecretContext } from './audience.service.js';
import { signMadp } from './madp/signing.js';

const WINDOW_S = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A later report never moves an invitation back: a bounce stays a bounce, an open beats a delivery. */
const RANK: Record<string, number> = {
  sent: 1,
  delivered: 2,
  opened: 3,
  dropped: 4,
  failed: 4,
  complained: 5,
  bounced: 5,
};
const STOPS_REMINDERS = new Set(['bounced', 'complained', 'failed', 'dropped']);

export interface MadpSignedHeaders {
  client?: string;
  timestamp?: string;
  nonce?: string;
  signature?: string;
}

/** Checks MADP's v1 signature over "<ts>.<nonce>.<METHOD>.<path>.<sha256 hex body>"; returns why it failed. */
export function verifyMadp(
  secret: string,
  h: MadpSignedHeaders,
  method: string,
  path: string,
  raw: Buffer,
  nowMs = Date.now(),
): string | null {
  if (!h.timestamp || !/^\d{9,11}$/.test(h.timestamp)) return 'bad_timestamp';
  if (Math.abs(nowMs / 1000 - Number(h.timestamp)) > WINDOW_S) return 'stale_timestamp';
  if (!h.nonce || !/^[A-Za-z0-9_-]{8,64}$/.test(h.nonce)) return 'bad_nonce';
  if (!h.signature?.startsWith('v1=')) return 'bad_signature';
  const want = Buffer.from(signMadp(secret, h.timestamp, h.nonce, method, path, raw.toString('utf8')));
  const got = Buffer.from(h.signature);
  return want.length === got.length && timingSafeEqual(want, got) ? null : 'bad_signature';
}

/**
 * Delivery reports MADP posts back for the invitations, reminders and reinvites it sent: sent, delivered, opened,
 * bounced, complained, failed or dropped. Signed with the connection's MADP client secret, each nonce once, each
 * event id once. A bounce, complaint or failure stops that invitation's pending reminders.
 */
@Injectable()
export class DeliveryEventsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audience: AudienceService,
  ) {}

  /** Members' questions: kept once each, tied to the invitation (so the project and country) when Samp360 DIY knows it. */
  private async questions(
    tx: Parameters<Parameters<Db['transaction']>[0]>[0],
    tenantId: string,
    connectionId: string,
    qs: MadpDeliveryEvents['questions'],
  ) {
    if (!qs.length) return 0;
    const own = await tx
      .select({
        id: invitations.id,
        madp: invitations.madpInvitationId,
        projectId: invitations.projectId,
        countryCode: invitations.countryCode,
      })
      .from(invitations)
      .where(inArray(invitations.madpInvitationId, [...new Set(qs.map((q) => q.invitationId))]));
    const by = new Map(own.map((i) => [i.madp, i]));
    const rows = await tx
      .insert(surveyQuestions)
      .values(
        qs.map((q) => ({
          tenantId,
          connectionId,
          madpQuestionId: q.questionId,
          madpInvitationId: q.invitationId,
          invitationId: by.get(q.invitationId)?.id ?? null,
          projectId: by.get(q.invitationId)?.projectId ?? null,
          countryCode: by.get(q.invitationId)?.countryCode ?? null,
          panel: q.panel,
          question: q.question,
          askedAt: new Date(q.askedAt),
        })),
      )
      .onConflictDoNothing()
      .returning({ id: surveyQuestions.id });
    return rows.length;
  }

  async receive(tenantSlug: string, connectionId: string, h: MadpSignedHeaders, path: string, raw: Buffer) {
    if (!/^[a-z0-9-]{2,63}$/.test(tenantSlug) || !UUID.test(connectionId)) throw problem.notFound();
    const [t] = await this.db.select().from(tenants).where(eq(tenants.slug, tenantSlug)).limit(1);
    if (!t || t.status !== 'active') throw problem.notFound();
    const conn = await withTenant(this.db, t.id, async (tx) => {
      const [c] = await tx.select().from(audienceConnections).where(eq(audienceConnections.id, connectionId));
      return c;
    });
    if (!conn || !conn.enabled || conn.mode !== 'live' || !conn.secretSealed) throw problem.notFound();
    if (!h.client || h.client !== conn.clientId) throw problem.unauthorized('signature_invalid', 'Unknown client');
    const secret = this.audience.sealer.open(conn.secretSealed, madpSecretContext(conn.id));
    const why = verifyMadp(secret, h, 'POST', path, raw);
    if (why) throw problem.unauthorized('signature_invalid', `MADP signature did not verify (${why})`);

    let body: MadpDeliveryEvents;
    try {
      body = MadpDeliveryEvents.parse(JSON.parse(raw.toString('utf8')));
    } catch {
      throw problem.badRequest('invalid_body', 'Expected {"events": [...]} from MADP');
    }

    return withTenant(this.db, t.id, async (tx) => {
      const fresh = await tx
        .insert(madpCallbackNonces)
        .values({ tenantId: t.id, nonce: h.nonce! })
        .onConflictDoNothing()
        .returning();
      if (!fresh.length) throw problem.unauthorized('signature_invalid', 'This nonce was already used');
      await tx.delete(madpCallbackNonces).where(lt(madpCallbackNonces.at, new Date(Date.now() - 2 * WINDOW_S * 1000)));

      const asked = await this.questions(tx, t.id, conn.id, body.questions);
      if (!body.events.length) return { accepted: 0, duplicates: 0, unknownInvitations: 0, questions: asked };
      const ids = [...new Set(body.events.map((e) => e.invitationId))];
      const own = await tx
        .select({ id: invitations.id, madp: invitations.madpInvitationId, status: invitations.deliveryStatus })
        .from(invitations)
        .where(inArray(invitations.madpInvitationId, ids));
      const byMadp = new Map(own.map((i) => [i.madp, i]));
      const written = await tx
        .insert(deliveryEvents)
        .values(
          body.events.map((e) => ({
            tenantId: t.id,
            connectionId: conn.id,
            eventId: e.eventId,
            invitationId: byMadp.get(e.invitationId)?.id ?? null,
            madpInvitationId: e.invitationId,
            messageId: e.messageId ?? null,
            kind: e.kind,
            channel: e.channel,
            status: e.status,
            occurredAt: new Date(e.occurredAt),
          })),
        )
        .onConflictDoNothing()
        .returning({
          invitationId: deliveryEvents.invitationId,
          status: deliveryEvents.status,
          at: deliveryEvents.occurredAt,
        });
      for (const w of written) {
        if (!w.invitationId) continue;
        const cur = own.find((o) => o.id === w.invitationId)!;
        const set: Partial<typeof invitations.$inferInsert> = {};
        if ((RANK[w.status] ?? 0) >= (RANK[cur.status ?? ''] ?? 0)) {
          set.deliveryStatus = w.status;
          cur.status = w.status;
        }
        if (w.status === 'delivered') set.deliveredAt = sql`coalesce(${invitations.deliveredAt}, ${w.at})` as never;
        if (w.status === 'opened') set.openedAt = sql`coalesce(${invitations.openedAt}, ${w.at})` as never;
        if (w.status === 'bounced' || w.status === 'complained')
          set.bouncedAt = sql`coalesce(${invitations.bouncedAt}, ${w.at})` as never;
        if (Object.keys(set).length) await tx.update(invitations).set(set).where(eq(invitations.id, w.invitationId));
        if (STOPS_REMINDERS.has(w.status))
          await tx
            .update(reminderJobs)
            .set({ status: 'cancelled', reason: w.status, doneAt: new Date() })
            .where(and(eq(reminderJobs.invitationId, w.invitationId), eq(reminderJobs.status, 'pending')));
      }
      return {
        accepted: written.length,
        duplicates: body.events.length - written.length,
        unknownInvitations: body.events.filter((e) => !byMadp.has(e.invitationId)).length,
        ...(body.questions.length ? { questions: asked } : {}),
      };
    });
  }
}

/** MADP → Samp360 DIY delivery reports. Public route; the MADP signature is the authentication. */
@Controller('integrations/madp')
export class DeliveryEventsController {
  constructor(private readonly svc: DeliveryEventsService) {}

  @Post(':tenant/:connection/delivery-events')
  @HttpCode(200)
  @SignedInbound()
  receive(
    @Param('tenant') tenant: string,
    @Param('connection') connection: string,
    @Req() req: RawBodyRequest<Request>,
  ) {
    if (!req.rawBody?.length) throw problem.badRequest('empty_body', 'Expected a JSON body');
    return this.svc.receive(
      tenant,
      connection,
      {
        client: req.get('x-madp-client'),
        timestamp: req.get('x-madp-timestamp'),
        nonce: req.get('x-madp-nonce'),
        signature: req.get('x-madp-signature'),
      },
      req.originalUrl.split('?')[0]!,
      req.rawBody,
    );
  }
}
