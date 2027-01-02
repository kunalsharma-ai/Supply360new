import { z } from 'zod';
import { SurveyAudience } from './audience.js';
import { PanelCode } from './audience.js';

/**
 * Phase 4: invitations, reminders, scheduling, the survey router and execution modes (spec §7 and §8).
 * Every limit below is set per project by a person. None of the example values in the spec is a hardcoded default:
 * a new policy starts in manual mode with nothing allowed to send until a person sets its limits.
 */

export const ExecutionMode = z.enum(['manual', 'semi_auto', 'auto']);
export type ExecutionMode = z.infer<typeof ExecutionMode>;
export const MODE_LABELS: Record<ExecutionMode, string> = {
  manual: 'Manual: I send each batch',
  semi_auto: 'Semi-automatic: I approve each batch',
  auto: 'Automatic: Samp360 DIY sends',
};

/**
 * The sending plan of a launched project: Samp360 DIY works out how many to invite, in how many daily batches, and a
 * person confirms it with the survey name and points. It writes the same execution policy as Mode and limits.
 */
export const SendingPlanStart = z.object({
  way: ExecutionMode,
  /** Spread the invitations over this many days, one batch a day. */
  days: z.number().int().min(1).max(30),
  /** The survey name members see. Never the client or a health topic. */
  memberTitle: z.string().trim().min(2).max(160),
  memberPoints: z.number().int().min(0).max(100_000),
  /** The time zone the daily maximum is counted in. Quiet hours follow each country's own local time. */
  timezone: z
    .string()
    .min(1)
    .max(64)
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, 'Unknown time zone'),
  /** Raise the limit on people held where the plan needs more than it allows. */
  raiseLimits: z.boolean().default(false),
});
export type SendingPlanStart = z.infer<typeof SendingPlanStart>;
export const SendingNextBatch = z.object({ raiseLimits: z.boolean().default(false) });
export type SendingNextBatch = z.infer<typeof SendingNextBatch>;

export interface SendingPlanCell {
  id: string;
  countryCode: string;
  name: string;
  isMarketCell: boolean;
  target: number;
  completes: number;
  sent: number;
  /** Invitations still needed to reach the target. */
  need: number;
  /** Invitations in the next batch. */
  next: number;
  /** People held who can be invited now. */
  ready: number;
  /** People to hold first, so the next batch is full. */
  toHold: number;
  /** The limit on people held stops `toHold` until it is raised to this. Null when the limit is enough. */
  raiseLimitTo: number | null;
}
export interface SendingPlanView {
  /** Why nothing can be sent now, in words. Null when it can. */
  stopped: string | null;
  way: ExecutionMode | null;
  /** Automation stopped and waits for a person to save the plan again. */
  needsReview: string | null;
  /** The confirmed survey name, or one Samp360 DIY made from the topic. */
  memberTitle: string;
  memberPoints: number | null;
  loiMinutes: number | null;
  days: number;
  daysLeft: number | null;
  /** Invitations still needed, and in the next batch, over all countries. */
  need: number;
  next: number;
  target: number;
  completes: number;
  sent: number;
  /** Completes expected from 100 invitations. */
  per100: number;
  /** True while that comes from assumptions and the client's brief, not from this project's own results. */
  estimated: boolean;
  dailyMax: number;
  limits: {
    quietStartHour: number;
    quietEndHour: number;
    quietHoursBy: 'project' | 'country';
    timezone: string | null;
    reminderOffsetsHours: number[];
    linkValidDays: number;
    allowedPanels: string[];
  };
  cells: SendingPlanCell[];
}
export interface SendingResult {
  held: number;
  sent: number;
  refused: number;
  /** Batches that wait or were stopped, and people who could not be held, with the reason. */
  notes: { cell: string; detail: string }[];
}

export const SendStyle = z.enum(['full', 'soft', 'batches']);
export type SendStyle = z.infer<typeof SendStyle>;
/** Most people one press of Send may invite. */
export const MAX_SEND_TOTAL = 200_000;

/** One press of Send: how many people of each quota get the survey, for how many points, and how fast. */
export const SendStart = z
  .object({
    cells: z
      .array(z.object({ id: z.uuid(), count: z.number().int().min(1).max(MAX_SEND_TOTAL) }))
      .min(1)
      .max(200)
      .refine((c) => new Set(c.map((x) => x.id)).size === c.length, 'Each quota once'),
    style: SendStyle,
    /** Soft launch: how many go first. The rest wait for a person. */
    first: z.number().int().min(1).max(MAX_SEND_TOTAL).optional(),
    /** In batches: how many at a time, and how long between two batches. */
    waveSize: z.number().int().min(1).max(MAX_SEND_TOTAL).optional(),
    everyMinutes: z.number().int().min(5).max(10_080).optional(),
    /** Soft and batches as the client ordered them at SampTrek: each part goes when SampTrek releases it. */
    bySource: z.boolean().default(false),
    /** Send at night too. Otherwise people get it after 9 in the morning of their country. */
    anyHour: z.boolean().default(false),
    memberTitle: SendingPlanStart.shape.memberTitle,
    memberPoints: SendingPlanStart.shape.memberPoints,
    timezone: SendingPlanStart.shape.timezone,
  })
  .refine((s) => s.cells.reduce((a, c) => a + c.count, 0) <= MAX_SEND_TOTAL, {
    message: `At most ${MAX_SEND_TOTAL.toLocaleString('en')} people at once`,
    path: ['cells'],
  })
  .refine((s) => s.bySource || s.style !== 'soft' || !!s.first, { message: 'Say how many go first', path: ['first'] })
  .refine((s) => s.bySource || s.style !== 'batches' || (!!s.waveSize && !!s.everyMinutes), {
    message: 'Say how many at a time and how often',
    path: ['waveSize'],
  });
export type SendStart = z.infer<typeof SendStart>;

export interface SendView {
  id: string;
  style: SendStyle;
  status: 'running' | 'waiting' | 'done' | 'stopped';
  total: number;
  sent: number;
  /** When the next batch goes. Null unless the send goes in batches and more is to come. */
  nextAt: string | null;
  waveSize: number | null;
  everyMinutes: number | null;
  memberPoints: number;
  bySource: boolean;
  /** Why it is not moving right now, in words. */
  waiting: string | null;
  /** Quotas where fewer people could be invited than asked for, and why. */
  notes: { cell: string; detail: string }[];
  createdAt: string;
}
export interface SendPage {
  /** Why nothing can be sent now, in words. Null when it can. */
  stopped: string | null;
  /** The project sends by itself (Automation), next to what a person sends. */
  automatic: boolean;
  memberTitle: string;
  memberPoints: number | null;
  loiMinutes: number | null;
  target: number;
  completes: number;
  sent: number;
  clicked: number;
  /** How the client wants it launched, from the SampTrek order. Null when the source says nothing about it. */
  order: { code: string; style: SendStyle; completes: number; released: number } | null;
  /** Countries where it is night now, so a send waits there until morning. */
  night: { countryCode: string; opensAt: string }[];
  sends: SendView[];
}
/** How many people of an audience can really get the survey now. */
export interface ReachView {
  /** Null when fewer than `minimum` people are left: MADP gives no number then. */
  canInvite: number | null;
  minimum: number;
  /** Already invited for this project. They never get it twice. */
  invited: number;
  /** Why MADP leaves the others out, with the number of people. */
  excluded: { reason: string; text: string; count: number }[];
}

const hour = z.number().int().min(0).max(23);

export const DeliveryChannel = z.enum(['email', 'sms']);
export type DeliveryChannel = z.infer<typeof DeliveryChannel>;

export const ExecutionPolicyUpdate = z
  .object({
    mode: ExecutionMode,
    /** Most invitations in one batch. */
    batchSize: z.number().int().min(1).max(5000),
    /** Most invitations a project sends in one calendar day (policy time zone). */
    dailyMax: z.number().int().min(1).max(1_000_000),
    /** How often semi-automatic and automatic modes look at the project. */
    reviewIntervalMinutes: z.number().int().min(5).max(1440),
    /** Local quiet hours, e.g. 21 to 8: nothing is sent from 21:00 to 07:59. Equal values mean no quiet hours. */
    quietStartHour: hour,
    quietEndHour: hour,
    timezone: z.string().min(1).max(64),
    /** Hours after the invitation for each reminder, e.g. [24, 72]. Empty means no reminders. */
    reminderOffsetsHours: z.array(z.number().int().min(1).max(336)).max(5),
    allowedPanels: z.array(PanelCode).min(1),
    /** How long a participation link works after the invitation. */
    linkValidDays: z.number().int().min(1).max(60),
    /** Automatic mode escalates to a person when more than this percentage of a batch is refused. */
    escalateRefusalPercent: z.number().int().min(1).max(100),
    /** Flag a complete for review when its LOI is under this percentage of the expected LOI. Omit for no flag. */
    speederPercent: z.number().int().min(1).max(100).nullable().optional(),
    /** How MADP delivers invitations and reminders: e-mail (default) or SMS. Contacts never leave MADP. */
    deliveryChannel: DeliveryChannel.default('email'),
    /** The survey name members see on their panel's Surveys page. Never the client or a health topic. */
    memberTitle: z.string().trim().min(2).max(160).nullable().optional(),
    /**
     * Points a member gets for a complete the client approved. With it MADP also shows the survey on the member's
     * Surveys page; null: only the mail goes. Omitting either field keeps what was saved.
     */
    memberPoints: z.number().int().min(0).max(100_000).nullable().optional(),
    /** Send a batch in parts: this many at a time, every dripEveryMinutes (5 to 1440). Omit both: all at once. */
    dripSize: z.number().int().min(1).max(5000).nullable().optional(),
    dripEveryMinutes: z.number().int().min(5).max(1440).nullable().optional(),
    /** Quiet hours by the time zone above (project) or by each country's own local time (country). */
    quietHoursBy: z.enum(['project', 'country']).default('project'),
    /** Time zone per country, where the usual one does not fit (e.g. US). */
    marketTimezones: z.record(z.string().regex(/^[A-Z]{2}$/), z.string().min(1).max(64)).default({}),
    reason: z.string().trim().min(3).max(500),
  })
  .refine((p) => !p.dripSize === !p.dripEveryMinutes, {
    message: 'Give both how many at a time and how often, or neither',
    path: ['dripEveryMinutes'],
  })
  .refine(
    (p) =>
      Object.values(p.marketTimezones).every((tz) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      }),
    { message: 'Unknown time zone', path: ['marketTimezones'] },
  )
  .refine((p) => p.reminderOffsetsHours.every((h, i, a) => i === 0 || h > a[i - 1]!), {
    message: 'Reminder times must increase',
    path: ['reminderOffsetsHours'],
  })
  .refine(
    (p) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: p.timezone });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Unknown time zone', path: ['timezone'] },
  );
export type ExecutionPolicyUpdate = z.infer<typeof ExecutionPolicyUpdate>;

export const BatchCreate = z.object({
  cellId: z.uuid(),
  size: z.number().int().min(1).max(5000),
  /** Omit to send as soon as the checks allow. */
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
  reason: z.string().trim().min(3).max(500),
});
export type BatchCreate = z.infer<typeof BatchCreate>;

export const BatchDecision = z.object({
  decision: z.enum(['approve', 'reject', 'cancel']),
  reason: z.string().trim().min(3).max(500),
});
export type BatchDecision = z.infer<typeof BatchDecision>;

export const KillSwitch = z.object({ halted: z.boolean(), reason: z.string().trim().min(3).max(500) });
export type KillSwitch = z.infer<typeof KillSwitch>;

/**
 * Batch states. proposed (semi-automatic, waits for a person) → approved → sending → sent, or blocked when a
 * check fails at send time (project stopped, no consent, quiet hours, daily cap, delivery unavailable), or
 * cancelled/rejected by a person.
 */
export const BatchStatus = z.enum(['proposed', 'approved', 'sending', 'sent', 'blocked', 'rejected', 'cancelled']);
export type BatchStatus = z.infer<typeof BatchStatus>;

export const InvitationStatus = z.enum(['authorized', 'sent', 'delivery_unavailable', 'clicked', 'expired']);
export type InvitationStatus = z.infer<typeof InvitationStatus>;

/**
 * Autopilot (per project, off by default). It works on top of automatic mode: it sizes each wave from the field
 * deadline and the cell's response rate, invites the most responsive members first, reinvites dropouts within the
 * fixed limits (at most 3, a day apart, never after a final outcome), raises behind-schedule alerts and pauses
 * itself when quality drops. Real members only, through MADP; it never creates respondents or answers.
 */
export const AutopilotPace = z.enum(['even', 'front_loaded']);
export const AutopilotUpdate = z.object({
  enabled: z.boolean(),
  pace: AutopilotPace.default('even'),
  maxWaveSize: z.number().int().min(1).max(5000).default(500),
  excludeQualityFailPercent: z.number().int().min(1).max(100).default(50),
  autoReinvite: z.boolean().default(true),
  reinviteAfterHours: z.number().int().min(24).max(336).default(48),
  behindAlertPercent: z.number().int().min(1).max(100).default(15),
  pauseQualityPercent: z.number().int().min(1).max(100).default(20),
  reason: z.string().trim().min(3).max(500),
});
export type AutopilotUpdate = z.infer<typeof AutopilotUpdate>;

/** What MADP posts back about each message (contract: MADP invitations/send brief). */
export const DELIVERY_STATUSES = ['sent', 'delivered', 'opened', 'bounced', 'complained', 'failed', 'dropped'] as const;
export const MadpDeliveryEvents = z
  .object({
    events: z
      .array(
        z.object({
          eventId: z.string().regex(/^[A-Za-z0-9._:-]{6,120}$/),
          invitationId: z.string().min(1).max(100),
          messageId: z.string().max(200).nullable().optional(),
          kind: z.enum(['invitation', 'reminder', 'reinvite']),
          channel: DeliveryChannel,
          status: z.enum(DELIVERY_STATUSES),
          occurredAt: z.iso.datetime({ offset: true }),
        }),
      )
      .max(500)
      .default([]),
    /** Members' questions about a survey, raised at their panel's Help page. No name, e-mail or phone. */
    questions: z
      .array(
        z.object({
          eventId: z.string().regex(/^[A-Za-z0-9._:-]{6,120}$/),
          questionId: z.uuid(),
          invitationId: z.string().min(1).max(100),
          projectRef: z.string().max(200),
          panel: z.string().max(16),
          question: z.string().min(1).max(2000),
          askedAt: z.iso.datetime({ offset: true }),
        }),
      )
      .max(500)
      .default([]),
  })
  .refine((b) => b.events.length + b.questions.length > 0, 'Nothing to report');
export type MadpDeliveryEvents = z.infer<typeof MadpDeliveryEvents>;

/** What a person noted after telling the client about a member's question. */
export const SurveyQuestionNote = z.object({ clientNote: z.string().trim().min(2).max(2000) });
export type SurveyQuestionNote = z.infer<typeof SurveyQuestionNote>;
/** The answer for the member. MADP keeps it as a draft reply that its support team sends. */
export const SurveyQuestionAnswer = z.object({ answer: z.string().trim().min(2).max(2000) });
export type SurveyQuestionAnswer = z.infer<typeof SurveyQuestionAnswer>;
export const SURVEY_QUESTION_STATES = { new: 'New', client_told: 'Client told', answered: 'Answered' } as const;

/** The invited-people list of a project: one country or all; only people who have not opened the survey, or all. */
export const InvitedQuery = z.object({
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  show: z.enum(['waiting', 'all']).default('waiting'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  /** Only people of this panel (t2o, mfr, mho…). */
  panel: z
    .string()
    .regex(/^[a-z][a-z0-9_]{1,15}$/)
    .optional(),
  /** Only adults, parents or teens. */
  audience: SurveyAudience.optional(),
  /** Only people with this survey result. */
  result: z.enum(['complete', 'screenout', 'quota_full', 'dropout', 'in_survey', 'rejected']).optional(),
  /** A member code (T2O-3FA9-C21B) or a MADP reference. */
  q: z.string().trim().min(1).max(80).optional(),
});
export type InvitedQuery = z.infer<typeof InvitedQuery>;

/** Follow up chosen people, or everyone in a country who has not opened the survey yet. */
export const FollowUpRequest = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(200).optional(),
    countryCode: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
    /** Only people of this panel. */
    panel: z
      .string()
      .regex(/^[a-z][a-z0-9_]{1,15}$/)
      .optional(),
    /** Only adults, parents or teens. */
    audience: SurveyAudience.optional(),
    /** Everyone in the project who has not opened the survey (within the country, panel and audience when given). */
    all: z.literal(true).optional(),
  })
  .strict()
  .refine((b) => b.ids || b.countryCode || b.all, 'Choose people, a country or everyone');
export type FollowUpRequest = z.infer<typeof FollowUpRequest>;

/**
 * Automatic follow-up from the Invited people list: hours after the invitation for each automatic reminder (the same
 * schedule as the policy's reminders). Every reminder stops by itself once the person opens the survey. With
 * `applyToSent`, people already invited who have not opened it get the new schedule too.
 */
export const AutoRemindersUpdate = z
  .object({
    offsetsHours: z
      .array(z.number().int().min(24).max(336))
      .max(5)
      .refine((a) => new Set(a).size === a.length, 'Each reminder needs its own time')
      .transform((a) => [...a].sort((x, y) => x - y)),
    applyToSent: z.boolean().default(true),
  })
  .strict();
export type AutoRemindersUpdate = z.infer<typeof AutoRemindersUpdate>;

/**
 * The usual time zone of a country, for quiet hours by each country's local time. Countries spanning several zones
 * get their most populous one; a policy can set another per country.
 */
export const COUNTRY_TIMEZONES: Record<string, string> = {
  US: 'America/New_York',
  CA: 'America/Toronto',
  MX: 'America/Mexico_City',
  BR: 'America/Sao_Paulo',
  AR: 'America/Argentina/Buenos_Aires',
  CL: 'America/Santiago',
  CO: 'America/Bogota',
  PE: 'America/Lima',
  GB: 'Europe/London',
  IE: 'Europe/Dublin',
  FR: 'Europe/Paris',
  DE: 'Europe/Berlin',
  ES: 'Europe/Madrid',
  IT: 'Europe/Rome',
  NL: 'Europe/Amsterdam',
  BE: 'Europe/Brussels',
  CH: 'Europe/Zurich',
  AT: 'Europe/Vienna',
  SE: 'Europe/Stockholm',
  NO: 'Europe/Oslo',
  DK: 'Europe/Copenhagen',
  FI: 'Europe/Helsinki',
  PL: 'Europe/Warsaw',
  PT: 'Europe/Lisbon',
  CZ: 'Europe/Prague',
  HU: 'Europe/Budapest',
  RO: 'Europe/Bucharest',
  GR: 'Europe/Athens',
  TR: 'Europe/Istanbul',
  RU: 'Europe/Moscow',
  UA: 'Europe/Kyiv',
  IL: 'Asia/Jerusalem',
  AE: 'Asia/Dubai',
  SA: 'Asia/Riyadh',
  EG: 'Africa/Cairo',
  ZA: 'Africa/Johannesburg',
  NG: 'Africa/Lagos',
  KE: 'Africa/Nairobi',
  IN: 'Asia/Kolkata',
  PK: 'Asia/Karachi',
  BD: 'Asia/Dhaka',
  CN: 'Asia/Shanghai',
  HK: 'Asia/Hong_Kong',
  TW: 'Asia/Taipei',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  SG: 'Asia/Singapore',
  MY: 'Asia/Kuala_Lumpur',
  TH: 'Asia/Bangkok',
  VN: 'Asia/Ho_Chi_Minh',
  PH: 'Asia/Manila',
  ID: 'Asia/Jakarta',
  AU: 'Australia/Sydney',
  NZ: 'Pacific/Auckland',
};
