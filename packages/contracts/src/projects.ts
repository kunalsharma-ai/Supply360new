import { z } from 'zod';
import type { AudienceCriteria } from './audience.js';

/**
 * Phase 2: project sources (SampTrek, and SampCode, in its own repository and API),
 * the local project lifecycle, launch validation and redirect outcomes.
 */

export const SourceKind = z.enum(['samptrek', 'sampcode']);
export type SourceKind = z.infer<typeof SourceKind>;
/** What people call each source on screen. */
export const SOURCE_NAMES: Record<SourceKind, string> = { samptrek: 'SampTrek', sampcode: 'SampCode' };

/** API key formats: SampTrek's public API key and SampCode's organization key (its docs/modules/access-and-api-keys.md). */
// "\\-" because the pattern is also used in the browser's input fields, where a bare hyphen is an error.
export const SOURCE_KEYS: Record<SourceKind, { pattern: string; hint: string }> = {
  samptrek: { pattern: 'pjx_[A-Za-z0-9_\\-]{32}', hint: 'A SampTrek key looks like pjx_ followed by 32 characters' },
  sampcode: {
    pattern: 'zapx_[0-9a-f]{12}_[A-Za-z0-9_\\-]{32}',
    hint: 'A SampCode key looks like zapx_, 12 characters, _ and 32 characters',
  },
};
export const isSourceKey = (kind: SourceKind, key: string) => new RegExp(`^${SOURCE_KEYS[kind].pattern}$`).test(key);

/** FIXTURE reads labelled sample data shaped exactly like the source's API; LIVE calls the real API. */
export const AdapterMode = z.enum(['fixture', 'live']);
export type AdapterMode = z.infer<typeof AdapterMode>;

/** SampTrek project statuses (public API `projectsQuery.status`). */
export const SampTrekProjectStatus = z.enum(['DRAFT', 'TEST', 'LIVE', 'HOLD', 'CLOSED', 'INVOICED']);
export type SampTrekProjectStatus = z.infer<typeof SampTrekProjectStatus>;

/** SampTrek's eight respondent outcome statuses (redirect engine `OUTCOME_STATUSES`). */
export const OutcomeStatus = z.enum([
  'COMPLETE',
  'TERMINATE',
  'QUOTA_FULL',
  'QUALITY_FAIL',
  'DUPLICATE',
  'SECURITY_REJECT',
  'PARTIAL',
  'TECHNICAL_ERROR',
]);
export type OutcomeStatus = z.infer<typeof OutcomeStatus>;
export const outcomeSlug = (s: OutcomeStatus) => s.toLowerCase().replaceAll('_', '-');
export const outcomeFromSlug = (slug: string): OutcomeStatus | null => {
  const s = slug.toUpperCase().replaceAll('-', '_');
  return OutcomeStatus.safeParse(s).success ? (s as OutcomeStatus) : null;
};

/**
 * Samp360 DIY's own lifecycle for a project. The source's status always wins over it: HOLD forces `source_hold`,
 * CLOSED or INVOICED forces `closed`, and a project only dispatches while it is `live` here and LIVE at the source.
 */
export const Lifecycle = z.enum(['imported', 'ready', 'live', 'paused', 'source_hold', 'closed']);
export type Lifecycle = z.infer<typeof Lifecycle>;

/** One thing that happened to a project, newest first in the list. */
export interface ProjectUpdate {
  id: string;
  at: string;
  kind: 'imported' | 'changed' | 'state' | 'link' | 'batch';
  projectId: string;
  projectCode: string;
  source: SourceKind;
  projectName: string;
  to: Lifecycle | null;
  byPerson: boolean;
}

export const LIFECYCLE_LABELS: Record<Lifecycle, string> = {
  imported: 'Not launched',
  ready: 'Ready to launch',
  live: 'Live',
  paused: 'Paused',
  source_hold: 'On hold at the source',
  closed: 'Closed',
};

/** Transitions a person may ask for. Source-driven transitions are applied by the ingestion code, not by people. */
export const LifecycleAction = z.enum(['mark_ready', 'launch', 'pause', 'resume', 'close']);
export type LifecycleAction = z.infer<typeof LifecycleAction>;

export const LifecycleRequest = z.object({
  action: LifecycleAction,
  reason: z.string().trim().min(3).max(500),
});

export const SourceConnectionCreate = z
  .object({
    kind: SourceKind,
    name: z.string().trim().min(2).max(80),
    mode: AdapterMode,
    /** The source's own address, e.g. https://samptrek.example.com. Required for LIVE. */
    baseUrl: z
      .url({ protocol: /^https?$/ })
      .max(300)
      .optional(),
    /**
     * SampTrek: a `pjx_` key with projects:read sessions:read quotas:read marketplace:read. SampCode: a `zapx_` key
     * with the viewer role. Sealed at rest, never returned.
     */
    apiKey: z.string().trim().max(200).optional(),
    /** Samp360 DIY's vendor code at the source, used to find Samp360 DIY's own vendor link in each market. */
    vendorCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{2,40}$/),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'live' && !(v.baseUrl && v.apiKey))
      ctx.addIssue({ code: 'custom', message: 'LIVE needs a base URL and an API key', path: ['apiKey'] });
    if (v.apiKey && !isSourceKey(v.kind, v.apiKey))
      ctx.addIssue({ code: 'custom', message: SOURCE_KEYS[v.kind].hint, path: ['apiKey'] });
  });
export type SourceConnectionCreate = z.infer<typeof SourceConnectionCreate>;

/**
 * The signing secret SampTrek or SampCode showed when its webhook endpoint for Samp360 DIY was added. Both draw the
 * secret themselves and cannot take one from Samp360 DIY, so it is pasted here.
 */
export const WebhookSecret = z.object({ secret: z.string().trim().min(16).max(200) });
export type WebhookSecret = z.infer<typeof WebhookSecret>;

/** Change a connection: turn it on or off, or replace its key (a SampTrek key's scopes cannot be edited). */
export const SourceConnectionPatch = z
  .object({
    enabled: z.boolean().optional(),
    apiKey: z
      .string()
      .trim()
      .refine((k) => SourceKind.options.some((s) => isSourceKey(s, k)), 'This is not a SampTrek or SampCode key')
      .optional(),
  })
  .refine((v) => v.enabled !== undefined || v.apiKey !== undefined, { message: 'Nothing to change' });
export type SourceConnectionPatch = z.infer<typeof SourceConnectionPatch>;

export const EntryLinkApproval = z.object({
  /**
   * The live entry link SampTrek gave Samp360 DIY as a vendor, e.g. https://samptrek.example/s/Ab12Cd34?uid=[UID].
   * Samp360 DIY fills the [UID] placeholder with its own opaque participation token (Phase 4).
   */
  entryUrl: z
    .url({ protocol: /^https$/ })
    .max(2048)
    .refine((u) => u.includes('[UID]'), 'The link must contain [UID] where the respondent reference goes'),
});

/**
 * Launch checks a person may launch without. The others cannot be left out: a project that is not LIVE at its source,
 * has no country for Samp360 DIY or has no quotas yet has nothing to send people to.
 */
export const IgnorableCheck = z.enum([
  'vendor_link_active',
  'target',
  'loi_ir',
  'entry_link',
  'field_dates',
  'audience',
]);
export type IgnorableCheck = z.infer<typeof IgnorableCheck>;
/** What launching without a check means, in words. */
export const IGNORE_EFFECT: Record<IgnorableCheck, string> = {
  vendor_link_active: 'Nobody is invited in that country until the vendor link is active.',
  target: 'Set the number of completes yourself on the audience page.',
  loi_ir: 'Samp360 DIY works out the numbers without the survey length and qualify rate.',
  entry_link: 'Nobody is invited in that country until the link is there.',
  field_dates: 'Invitations keep going after the end date, until you pause or close the project.',
  audience: 'Nobody is invited for a quota without people until you add some.',
};

export interface LaunchCheck {
  key: string;
  label: string;
  ok: boolean;
  detail?: string;
  /** A check owned by a later phase: shown, never counted as passed. */
  pendingPhase?: number;
  /** 'launch': needed to launch or resume, not to mark a project ready (quota mapping and audience). */
  stage?: 'launch';
  /** How a failing check gets fixed: 'auto' by pressing Launch, 'link' by pasting the entry link while launching. */
  fix?: 'auto' | 'link';
  /** It fails, and a person launched without it. */
  ignored?: boolean;
}

/** Where a market's entry link came from. */
export type EntryLinkSource = SourceKind | 'person';

/**
 * One-click set-up and launch. Fills in what is missing only (audience, limit, held people) and, with `launch`,
 * puts the project live. It never sends an invitation.
 */
export const QuickSetupRequest = z.object({
  launch: z.boolean().default(false),
  /** Entry links by market, for markets where SampTrek did not send one. */
  entryLinks: z.record(z.string().regex(/^[A-Z]{2}$/), EntryLinkApproval.shape.entryUrl).default({}),
  /** Checks to launch without. One that is failing and not named here still stops the launch. */
  ignore: z.array(IgnorableCheck).max(IgnorableCheck.options.length).default([]),
});
export type QuickSetupRequest = z.infer<typeof QuickSetupRequest>;

/** What stands between a project and Launch. Null once it has been launched or closed. */
export interface LaunchReadiness {
  possible: boolean;
  /** Things to fix elsewhere, in words. */
  blockers: string[];
  /** Failing checks a person may launch without. */
  skippable: { key: IgnorableCheck; text: string }[];
  /** Markets whose entry link still has to be pasted. */
  missingLinks: string[];
}

export interface QuickPlanCell {
  id: string;
  countryCode: string;
  group: string;
  name: string;
  isMarketCell: boolean;
  /** Completes Samp360 DIY needs here. */
  needed: number;
  /** True when a person already chose this cell's audience. */
  chosen: boolean;
  criteria: AudienceCriteria;
  basis: string | null;
  notes: string[];
  /** Distinct people MADP counts for the criteria; null when it was not asked. */
  available: number | null;
  held: number;
  cap: number;
  toHold: number;
}
export interface QuickPlan {
  source: { name: string; mode: 'fixture' | 'live' };
  /** The SampTrek Marketplace orders whose audience Launch puts on the project first. */
  marketplace: string[];
  /** What a Marketplace order still waits for. Launch is refused until it is done. */
  blockers: string[];
  cells: QuickPlanCell[];
}
export interface QuickResult {
  launched: boolean;
  chosen: number;
  held: number;
  /** Cells where people could not be held, with the reason. The project is not launched then. */
  problems: { cell: string; detail: string }[];
  /** People are held for at least one quota, so the project can launch without the others. */
  canSkip?: boolean;
}

/** Added to SampTrek's project code, so one project has the same number in both tools and nobody mixes them up. */
export const CODE_SUFFIX = '-S360';
/** How Samp360 DIY shows a project's code: PRX10020 in SampTrek is PRX10020-S360 here. */
export const supplyCode = (code: string) => (code.toUpperCase().endsWith(CODE_SUFFIX) ? code : `${code}${CODE_SUFFIX}`);
/** SampTrek's own code from what a person typed or pasted, with the suffix or without it. */
export const samptrekCode = (text: string) => text.replace(/-s360\b/gi, '');
