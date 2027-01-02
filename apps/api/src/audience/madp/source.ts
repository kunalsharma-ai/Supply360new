import type { AudienceCriteria, SurveyAudience } from '@s360/contracts';
import type {
  MdAttributes,
  MdAuthorize,
  MdConsent,
  MdCounts,
  MdMatch,
  MdParticipation,
  MdReservation,
} from './types.js';

/** MADP's Samp360 DIY service API, in FIXTURE (labelled DEMO population) or LIVE (signed HTTP) mode. */
export interface AudienceSource {
  readonly mode: 'fixture' | 'live';
  attributes(): Promise<MdAttributes>;
  counts(criteria: AudienceCriteria): Promise<MdCounts>;
  match(q: AudienceCriteria & { projectRef: string; limit: number; onePerPerson?: boolean }): Promise<MdMatch>;
  reserve(
    q: { projectRef: string; refs: string[]; expiresAt: string; onePerPerson?: boolean; audience?: SurveyAudience },
    idempotencyKey: string,
  ): Promise<MdReservation>;
  release(reservationId: string): Promise<void>;
  /** Re-checks each reserved reference and records a MADP invitation for those who pass. Sends nothing. */
  authorize(q: { reservationId: string; refs: string[] }, idempotencyKey: string): Promise<MdAuthorize>;
  /** `audience`: what the refs were invited as. MADP checks parents and teens by their own rules. */
  consent(refs: string[], audience?: SurveyAudience): Promise<MdConsent>;
  participation(
    events: { eventId: string; invitationId: string; event: string; occurredAt: string }[],
  ): Promise<MdParticipation>;
}

export class AudienceError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
    /** This MADP is too old for what was asked; nothing was done. */
    readonly outdated = false,
  ) {
    super(message);
  }
}
