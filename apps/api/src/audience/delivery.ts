import { createHash } from 'node:crypto';
import type { LiveMadp } from './madp/live.js';
import { AudienceError } from './madp/source.js';

/**
 * Delivery channel for invitations, reminders and reinvites. MADP delivers them (no second communication platform):
 * Samp360 DIY hands over the MADP invitation id and its own participation link, and MADP renders the brand's message,
 * checks consent, opt-outs, caps and quiet hours again, and sends it through the provider set up in MADP. Member
 * e-mail addresses and phone numbers never come to Samp360 DIY.
 *
 * - FIXTURE: a labelled DEMO channel that accepts the hand-off and sends nothing anywhere.
 * - LIVE: MADP's signed `POST /api/v1/supply360/invitations/send` (scope `invitations.send`). While MADP's sending
 *   switch is off, or on a MADP without the endpoint, it answers `unavailable`, so batches stop safely.
 */
export interface SurveyInfo {
  /** Samp360 DIY's project reference at MADP (`s360:<project id>`). */
  projectRef: string;
  /** The survey name members see; null lets MADP use a neutral one. */
  name?: string | null;
  loiMinutes: number | null;
  closesAt: string | null;
}
export interface DeliveryRequest {
  idempotencyKey: string;
  kind: 'invitation' | 'reminder' | 'reinvite';
  madpInvitationId: string;
  /** Samp360 DIY's participation link: an opaque token, no personal data. */
  link: string;
  channel: 'email' | 'sms';
  /** Points for an approved complete. Without it MADP only mails the survey and shows nothing on the Surveys page. */
  points?: number | null;
  survey: SurveyInfo;
}
/** Nothing was sent to this one person yet, others may go: the next try asks MADP again. */
export type Waits = 'madp_teen_approval' | 'madp_panel_update';
export type DeliveryResult =
  | { status: 'accepted'; messageId?: string | null }
  /** MADP turned this one person away (consent, opt-out, cap, final outcome, ...); nothing was sent to them. */
  | { status: 'refused'; reason: string }
  /** Nothing could be handed over. `retryable` means try again later (MADP unreachable or busy). */
  | { status: 'unavailable'; detail: string; retryable?: boolean; paused?: boolean; limit?: boolean; waits?: Waits };

export interface DeliveryChannel {
  readonly mode: 'fixture' | 'live';
  send(r: DeliveryRequest): Promise<DeliveryResult>;
  /** Up to 500 hand-offs of one project in one call; results in the same order. */
  sendMany(rs: DeliveryRequest[]): Promise<DeliveryResult[]>;
}

/** MADP answers per person; these mean "nothing more will be sent to this person for this". */
export const REFUSAL_TEXT: Record<string, string> = {
  unknown_invitation: 'MADP does not know this invitation',
  reservation_not_active: 'The MADP hold has ended',
  reminder_limit: 'The reminder limit is reached',
  too_soon: 'The last message was less than a day ago',
  final_outcome: 'The person already has a final outcome',
  membership_not_active: 'The membership is not active',
  minor_excluded: 'Minors are not invited',
  opted_out: 'The person opted out',
  no_consent: 'No consent',
  no_email: 'No usable e-mail address',
  no_phone: 'No usable phone number',
  bounced_or_complained: 'Earlier mail bounced or was reported',
  member_daily_cap: "The person's daily invitation limit is reached",
  bad_link: 'MADP refused the link',
  teen_survey_rejected: 'An admin rejected this survey for teens in MADP',
  points_needed: 'A survey for teens needs points: it shows only on their Surveys page',
  teen_permission_missing: "The parent's permission for this teen is not active",
  teen_age: 'Not between 13 and 17',
  parent_not_listed: 'Not a parent of a teen on the panel any more',
  points_over_limit: "The points are at or above the panel's second-admin limit in MADP",
};

export const MAX_SEND = 500;

/** MADP's Samp360 DIY invitations switch (or its master switch) is off: wait, nothing was sent. */
const PAUSED: DeliveryResult = {
  status: 'unavailable',
  detail: 'Sending from MADP is switched off; nothing was sent',
  retryable: true,
  paused: true,
};

/**
 * MADP's `sending_off` for one person: their panel's mail limit for 24 hours is full, or the panel's own sending is
 * off. MADP does not say which, so the words name both.
 */
const LIMIT: DeliveryResult = {
  status: 'unavailable',
  detail: "The panel's 24-hour mail limit in MADP is reached, or the panel's sending is off there",
  retryable: true,
  paused: true,
  limit: true,
};

const WAITS: Record<string, { why: Waits; detail: string }> = {
  teen_survey_waiting: {
    why: 'madp_teen_approval',
    detail: 'an admin approves it in MADP under Teens & surveys',
  },
  panel_update_needed: { why: 'madp_panel_update', detail: 'the panel needs its new version first' },
};

const sent = new Map<string, Map<string, DeliveryRequest>>();
/** What the FIXTURE channel accepted for one MADP connection, by idempotency key. */
export const fixtureOutbox = (connectionId: string) => {
  let m = sent.get(connectionId);
  if (!m) sent.set(connectionId, (m = new Map()));
  return m;
};

export class FixtureDelivery implements DeliveryChannel {
  readonly mode = 'fixture' as const;
  constructor(private readonly connectionId: string) {}
  async send(r: DeliveryRequest): Promise<DeliveryResult> {
    fixtureOutbox(this.connectionId).set(r.idempotencyKey, r);
    return { status: 'accepted', messageId: `demo-${r.idempotencyKey}` };
  }
  async sendMany(rs: DeliveryRequest[]) {
    return Promise.all(rs.map((r) => this.send(r)));
  }
}

export class LiveMadpDelivery implements DeliveryChannel {
  readonly mode = 'live' as const;
  constructor(private readonly madp: LiveMadp) {}

  async send(r: DeliveryRequest): Promise<DeliveryResult> {
    return (await this.sendMany([r]))[0]!;
  }

  async sendMany(rs: DeliveryRequest[]): Promise<DeliveryResult[]> {
    if (!rs.length) return [];
    if (rs.length > MAX_SEND) throw new Error(`At most ${MAX_SEND} hand-offs per call`);
    const survey = rs[0]!.survey;
    if (rs.some((r) => r.survey.projectRef !== survey.projectRef)) throw new Error('One project per call');
    // One idempotency key for the call, from the per-hand-off keys: a retry of the same hand-offs gets MADP's
    // first answer again instead of a second message.
    const key = `s360-send-${createHash('sha256')
      .update(rs.map((r) => r.idempotencyKey).join(','))
      .digest('hex')
      .slice(0, 40)}`;
    let res;
    try {
      res = await this.madp.sendInvitations(
        {
          projectRef: survey.projectRef,
          survey: {
            ...(survey.name ? { name: survey.name } : {}),
            ...(survey.loiMinutes ? { loiMinutes: survey.loiMinutes } : {}),
            ...(survey.closesAt ? { closesAt: survey.closesAt } : {}),
          },
          deliveries: rs.map((r) => ({
            invitationId: r.madpInvitationId,
            kind: r.kind,
            channel: r.channel,
            link: r.link,
            ...(r.points == null ? {} : { points: r.points }),
          })),
        },
        key,
      );
    } catch (e) {
      const err = e as AudienceError;
      const status = err instanceof AudienceError ? err.status : undefined;
      const detail =
        status === 404
          ? 'MADP has no invitation send endpoint yet; nothing was sent'
          : status === 403
            ? `MADP refused sending (${err.message}); give the Samp360 DIY client the invitations.send scope`
            : `MADP could not take the invitations: ${(e as Error).message}`;
      const retryable = err instanceof AudienceError && err.retryable;
      return rs.map(() => ({ status: 'unavailable' as const, detail, retryable }));
    }
    const byId = new Map(res.results.map((x) => [x.invitationId, x]));
    return rs.map((r): DeliveryResult => {
      if (res.paused) return PAUSED;
      const x = byId.get(r.madpInvitationId);
      if (!x) return { status: 'unavailable', detail: 'MADP did not answer for this invitation', retryable: true };
      if (x.status === 'queued') return { status: 'accepted', messageId: x.messageId ?? null };
      const reason = x.reason ?? 'refused';
      // Sent before (a retry after a crash): it went once, which is what we want.
      if (reason === 'already_sent') return { status: 'accepted', messageId: x.messageId ?? null };
      if (reason === 'sending_off') return LIMIT;
      const w = WAITS[reason];
      if (w) return { status: 'unavailable', detail: w.detail, retryable: true, waits: w.why };
      return { status: 'refused', reason };
    });
  }
}
