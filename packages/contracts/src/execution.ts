import { z } from 'zod';
import { PanelCode } from './audience.js';

/**
 * Phase 4: invitations, reminders, scheduling, the survey router and execution modes (spec §7 and §8).
 * Every limit below is set per project by a person. None of the example values in the spec is a hardcoded default:
 * a new policy starts in manual mode with nothing allowed to send until a person sets its limits.
 */

export const ExecutionMode = z.enum(['manual', 'semi_auto', 'auto']);
export type ExecutionMode = z.infer<typeof ExecutionMode>;
export const MODE_LABELS: Record<ExecutionMode, string> = {
  manual: 'Manual',
  semi_auto: 'Semi-automatic',
  auto: 'Automatic',
};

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
    /** Everyone in the project who has not opened the survey (within the country and panel when given). */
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
