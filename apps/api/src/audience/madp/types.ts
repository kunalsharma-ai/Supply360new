import { z } from 'zod';

/**
 * MADP service API responses (madp packages/contracts/src/supply360.ts and apps/api/src/supply360/*). Parsed
 * loosely: a MADP addition never breaks Samp360 DIY, a missing field we rely on fails loudly.
 */
const iso = z.iso.datetime({ offset: true });
const nullableIso = iso.nullable();
export const MADP_REF = /^ref_[A-Za-z0-9_-]{16,40}$/;

export const MdAttributes = z.looseObject({
  categories: z.array(z.string()),
  attributes: z.array(
    z.looseObject({
      key: z.string().min(1),
      label: z.string(),
      sensitivity: z.enum(['standard', 'personal', 'special_category']),
      /**
       * The values a filter can match, from MADP's approved question mappings. Older MADP versions and attributes
       * with no or too many options leave it out; people type values then.
       */
      values: z.array(z.string()).optional(),
      /** The same values with MADP's wording for each. */
      options: z.array(z.looseObject({ value: z.string(), label: z.string() })).optional(),
      /** Approved questions behind the attribute; 0 means a filter on it counts nobody. */
      approvedMappings: z.number().int().optional(),
    }),
  ),
});
export type MdAttributes = z.infer<typeof MdAttributes>;

const cell = z.looseObject({ key: z.string(), value: z.number().int().nullable(), suppressed: z.boolean() });
export const MdCounts = z.looseObject({
  dataMode: z.enum(['demo', 'live']),
  uniquePeople: z.number().int(),
  panelMemberships: z.number().int(),
  categoryMemberships: z.number().int(),
  byPanel: z.array(cell),
  byCategory: z.array(cell),
  byCountry: z.array(cell),
  byDevice: z.array(cell).optional(),
  bySystem: z.array(cell).optional(),
  /** Repeated by a MADP that applied it; an older one answers for adults and leaves it out. */
  audience: z.string().optional(),
  minimumCellSize: z.number().int(),
  computedAt: iso,
  freshestSourceSyncAt: nullableIso,
  oldestSourceSyncAt: nullableIso,
  attributeFilters: z
    .array(
      z.looseObject({
        key: z.string(),
        sensitivity: z.string(),
        approvedMappings: z.number().int(),
        panels: z.array(z.string()),
      }),
    )
    .optional(),
});
export type MdCounts = z.infer<typeof MdCounts>;

export const MdMatch = z.looseObject({
  dataMode: z.enum(['demo', 'live']),
  projectRef: z.string(),
  /** Repeated by a MADP that applied it; an older MADP ignores the request flag and leaves it out. */
  onePerPerson: z.boolean().optional(),
  audience: z.string().optional(),
  eligible: z.number().int().nullable(),
  suppressed: z.boolean(),
  minimumCellSize: z.number().int(),
  returned: z.number().int(),
  excluded: z.record(z.string(), z.number().int()),
  members: z.array(
    z.looseObject({
      ref: z.string().regex(MADP_REF),
      panel: z.string(),
      categories: z.array(z.string()),
      country: z.string().nullable(),
    }),
  ),
});
export type MdMatch = z.infer<typeof MdMatch>;

export const MdReservation = z.looseObject({
  reservationId: z.string().min(1),
  projectRef: z.string(),
  onePerPerson: z.boolean().optional(),
  audience: z.string().optional(),
  expiresAt: iso,
  held: z.number().int(),
  refused: z.array(z.looseObject({ ref: z.string(), reason: z.string() })),
});
export type MdReservation = z.infer<typeof MdReservation>;

export const MdReservationState = z.looseObject({
  reservationId: z.string(),
  projectRef: z.string(),
  status: z.string(),
  expiresAt: iso,
  held: z.number().int(),
});

export const MdReleased = z.looseObject({ reservationId: z.string(), status: z.literal('released') });

export const MdAuthorize = z.looseObject({
  reservationId: z.string(),
  authorized: z.array(z.looseObject({ ref: z.string(), invitationId: z.string().min(1) })),
  refused: z.array(z.looseObject({ ref: z.string(), reason: z.string() })),
});
export type MdAuthorize = z.infer<typeof MdAuthorize>;

export const MdConsent = z.looseObject({
  purpose: z.string(),
  audience: z.string().optional(),
  results: z.array(z.looseObject({ ref: z.string(), panel: z.string(), consent: z.string(), eligible: z.boolean() })),
  unknownRefs: z.array(z.string()),
});
export type MdConsent = z.infer<typeof MdConsent>;

export const MdParticipation = z.looseObject({
  accepted: z.number().int(),
  duplicates: z.number().int(),
  unknownInvitations: z.number().int(),
});
export type MdParticipation = z.infer<typeof MdParticipation>;

/** Answer of POST /rewards: `waiting` means MADP has no complete for this person yet. */
export const MdRewards = z.looseObject({
  results: z.array(
    z.looseObject({
      invitationId: z.string(),
      status: z.enum(['done', 'waiting', 'refused']),
      points: z.number().int(),
      reason: z.string().optional(),
    }),
  ),
});
export type MdRewards = z.infer<typeof MdRewards>;

/** Answer of POST /projects/state: what holds at MADP now. `applied` is false for a version MADP already passed. */
export const MdProjectState = z.looseObject({
  state: z.enum(['open', 'hold', 'closed']),
  version: z.number().int(),
  applied: z.boolean(),
});
export type MdProjectState = z.infer<typeof MdProjectState>;

/** Answer of POST /invitations/send: one result per hand-off; `paused` while MADP's sending switch is off. */
export const MdSend = z.looseObject({
  paused: z.boolean().default(false),
  results: z.array(
    z.looseObject({
      invitationId: z.string(),
      status: z.enum(['queued', 'refused']),
      messageId: z.string().nullable().optional(),
      notBefore: z.string().nullable().optional(),
      reason: z.string().optional(),
    }),
  ),
});
export type MdSend = z.infer<typeof MdSend>;

/** Answer of POST /questions/:id/answer: the answer waits as a draft for MADP's support team. */
export const MdQuestionAnswered = z.object({ questionId: z.string(), state: z.literal('draft_for_agent') });
