import type { AudienceCriteria } from '@s360/contracts';
import type { z } from 'zod';
import { madpHeaders } from './signing.js';
import { AudienceError, type AudienceSource } from './source.js';
import {
  MdAttributes,
  MdAuthorize,
  MdConsent,
  MdCounts,
  MdMatch,
  MdParticipation,
  MdProjectState,
  MdQuestionAnswered,
  MdReleased,
  MdReservation,
  MdRewards,
  MdSend,
} from './types.js';

const PREFIX = '/api/v1/supply360';
const TIMEOUT_MS = 10_000;

/**
 * LIVE mode: MADP's signed service API. Not yet exercised against a real MADP, because no service client has been
 * issued to Samp360 DIY; the tests run it against a local stub that verifies signatures exactly as MADP does.
 */
export class LiveMadp implements AudienceSource {
  readonly mode = 'live' as const;
  private readonly origin: string;

  constructor(
    baseUrl: string,
    private readonly clientId: string,
    private readonly secret: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = TIMEOUT_MS,
  ) {
    this.origin = baseUrl.replace(/\/+$/, '');
  }

  private async call<T extends z.ZodType>(
    method: 'GET' | 'POST' | 'DELETE',
    route: string,
    schema: T,
    body?: unknown,
    idempotencyKey?: string,
  ): Promise<z.infer<T>> {
    const path = `${PREFIX}${route}`;
    const raw = body === undefined ? '' : JSON.stringify(body);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.origin}${path}`, {
        method,
        headers: {
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
          ...madpHeaders({ clientId: this.clientId, secret: this.secret, method, path, body: raw }),
        },
        body: body === undefined ? undefined : raw,
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      throw new AudienceError(`MADP unreachable: ${(e as Error).message}`, true);
    }
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
      const said = data && typeof data === 'object' && 'message' in data ? String(data.message).slice(0, 200) : '';
      const hint =
        res.status === 401
          ? 'refused the signature or client'
          : res.status === 403
            ? `refused: ${said || 'missing scope or panel'}`
            : `HTTP ${res.status}${said ? `: ${said}` : ''}`;
      throw new AudienceError(`MADP ${hint}`, retryable, res.status);
    }
    const parsed = schema.safeParse(data);
    if (!parsed.success) throw new AudienceError(`MADP ${route} has an unexpected shape`, false);
    return parsed.data;
  }

  attributes() {
    return this.call('GET', '/attributes', MdAttributes);
  }
  counts(criteria: AudienceCriteria) {
    return this.call('POST', '/counts', MdCounts, criteria);
  }
  match(q: AudienceCriteria & { projectRef: string; limit: number; onePerPerson?: boolean }) {
    return this.call('POST', '/match', MdMatch, q);
  }
  reserve(
    q: { projectRef: string; refs: string[]; expiresAt: string; onePerPerson?: boolean },
    idempotencyKey: string,
  ) {
    return this.call('POST', '/reservations', MdReservation, q, idempotencyKey);
  }
  async release(id: string) {
    await this.call('DELETE', `/reservations/${encodeURIComponent(id)}`, MdReleased);
  }
  authorize(q: { reservationId: string; refs: string[] }, idempotencyKey: string) {
    return this.call('POST', '/invitations/authorize', MdAuthorize, q, idempotencyKey);
  }
  consent(refs: string[]) {
    return this.call('POST', '/consent/check', MdConsent, { refs, purpose: 'survey_invitation' });
  }
  /** Asks MADP to deliver invitations, reminders or reinvites. MADP checks consent and contact rules again. */
  sendInvitations(
    body: {
      projectRef: string;
      survey: { name?: string; loiMinutes?: number; closesAt?: string };
      deliveries: { invitationId: string; kind: string; channel: string; link: string; points?: number }[];
    },
    idempotencyKey: string,
  ) {
    return this.call('POST', '/invitations/send', MdSend, body, idempotencyKey);
  }
  /**
   * The client's decision on completes. MADP has the panel add the points the member was offered, once; sending the
   * same decision again changes nothing.
   */
  rewards(decisions: { invitationId: string; decision: 'approve' | 'reject' }[]) {
    return this.call('POST', '/rewards', MdRewards, { decisions });
  }
  /** Tells MADP the survey name and whether the project is open, on hold or closed; cards and waiting mails follow. */
  projectState(body: { projectRef: string; state: 'open' | 'hold' | 'closed'; name?: string; version: number }) {
    return this.call('POST', '/projects/state', MdProjectState, body);
  }
  /** Samp360 DIY's answer to a member's survey question. MADP keeps it as a draft reply for its support team. */
  answerQuestion(questionId: string, answer: string) {
    return this.call('POST', `/questions/${encodeURIComponent(questionId)}/answer`, MdQuestionAnswered, { answer });
  }
  participation(events: { eventId: string; invitationId: string; event: string; occurredAt: string }[]) {
    return this.call('POST', '/participation/events', MdParticipation, { events });
  }
}
