import { z } from 'zod';
import { AdapterMode } from './projects.js';

/**
 * Phase 3: audience from MADP (counts, match, reservations) and SampTrek quota cells mapped to MADP criteria.
 * Shapes follow MADP's service API (madp packages/contracts/src/supply360.ts). Samp360 DIY receives aggregate counts
 * and pseudonymous references only: never names, e-mail addresses, answers or health data.
 */

export const PanelCode = z.enum(['t2o', 'mfr', 'mho']);
export type PanelCode = z.infer<typeof PanelCode>;
export const PANEL_LABELS: Record<PanelCode, string> = { t2o: 'Turn2Opinion', mfr: 'MFR', mho: 'MHO' };

export const AudienceCategory = z.enum([
  'consumer',
  'business_professional',
  'healthcare_professional',
  'patient',
  'caregiver',
]);
export type AudienceCategory = z.infer<typeof AudienceCategory>;
export const CATEGORY_LABELS: Record<AudienceCategory, string> = {
  consumer: 'Consumer',
  business_professional: 'Business professional',
  healthcare_professional: 'Healthcare professional',
  patient: 'Patient',
  caregiver: 'Caregiver',
};

/**
 * Who a survey is for (2 Jan 2027). Parents are guardians of a member of 13 to 17 who said yes to surveys of their own.
 * Teens are those members: an admin approves each of their surveys in MADP, and the mail goes to the parent.
 */
export const SURVEY_AUDIENCES = ['adults', 'parents', 'teens'] as const;
export const SurveyAudience = z.enum(SURVEY_AUDIENCES);
export type SurveyAudience = z.infer<typeof SurveyAudience>;
export const SURVEY_AUDIENCE_LABELS: Record<SurveyAudience, string> = {
  adults: 'Adults',
  parents: 'Parents',
  teens: 'Teens',
};
export const TEEN_AGES = [13, 14, 15, 16, 17] as const;

/** The device a person last used the panel with, as MADP knows it. */
export const DeviceKind = z.enum(['mobile', 'tablet', 'laptop', 'desktop']);
export type DeviceKind = z.infer<typeof DeviceKind>;
export const DEVICE_LABELS: Record<DeviceKind | 'unknown', string> = {
  mobile: 'Mobile',
  tablet: 'Tablet',
  laptop: 'Laptop',
  desktop: 'Desktop',
  unknown: 'Not known yet',
};
export const DeviceOs = z.enum(['Android', 'iOS', 'Windows', 'macOS', 'ChromeOS', 'Linux', 'Other']);
export type DeviceOs = z.infer<typeof DeviceOs>;

/** MADP matches a person when any approved mapping holds one of the values. AND across filters, OR within one. */
export const AttributeFilter = z.object({
  key: z.string().min(1).max(100),
  values: z.array(z.string().trim().min(1).max(200)).min(1).max(50),
});
export type AttributeFilter = z.infer<typeof AttributeFilter>;

export const AudienceCriteria = z.object({
  panels: z.array(PanelCode).max(3).optional(),
  categories: z.array(AudienceCategory).max(5).optional(),
  countries: z
    .array(z.string().regex(/^[A-Z]{2}$/))
    .max(50)
    .optional(),
  verifiedEmailOnly: z.boolean().optional(),
  attributes: z.array(AttributeFilter).max(10).optional(),
  /** Adults when left out. */
  audience: SurveyAudience.optional(),
  /** Teens of these ages, or parents of a teen of one of these ages. */
  teenAges: z.array(z.number().int().min(13).max(17)).max(5).optional(),
  devices: z.array(DeviceKind).max(4).optional(),
  operatingSystems: z.array(DeviceOs).max(7).optional(),
});
export type AudienceCriteria = z.infer<typeof AudienceCriteria>;

/**
 * A quota cell's mapping. The cell's market country is added by Samp360 DIY, and at least one panel is required.
 * MADP issues one reference per panel membership, so with several panels Samp360 DIY asks MADP for one membership
 * per person (`onePerPerson`). Within one panel, a reference is unique per project anyway.
 */
export const CellMapping = z.object({
  criteria: AudienceCriteria.omit({ countries: true }).extend({
    panels: z
      .array(PanelCode)
      .min(1)
      .max(PanelCode.options.length)
      .refine((p) => new Set(p).size === p.length, 'Each panel once'),
  }),
});
export type CellMapping = z.infer<typeof CellMapping>;

export const AllocationMode = z.enum(['proportional', 'equal', 'manual']);
export type AllocationMode = z.infer<typeof AllocationMode>;
export const ALLOCATION_LABELS: Record<AllocationMode, string> = {
  proportional: 'In proportion to SampTrek cell targets',
  equal: 'Equal across open cells',
  manual: 'Manual',
};

export const AllocationUpdate = z.object({
  mode: AllocationMode,
  /** Manual only: Samp360 DIY completes needed per cell id. */
  targets: z.record(z.string().uuid(), z.number().int().min(0).max(1_000_000)).optional(),
  /** Most people Samp360 DIY may hold for each cell at once. */
  caps: z.record(z.string().uuid(), z.number().int().min(0).max(100_000)),
});
export type AllocationUpdate = z.infer<typeof AllocationUpdate>;

export const ReserveRequest = z.object({
  count: z.number().int().min(1).max(5000),
  /** MADP holds references for at most 14 days. */
  expiresInDays: z.number().int().min(1).max(14).default(7),
});
export type ReserveRequest = z.infer<typeof ReserveRequest>;

export const AudienceConnectionCreate = z
  .object({
    name: z.string().trim().min(2).max(80),
    mode: AdapterMode,
    /** MADP base URL, e.g. https://madp.example.com. Required for LIVE. */
    baseUrl: z
      .url({ protocol: /^https?$/ })
      .max(300)
      .optional(),
    /** The service client id MADP issued to Samp360 DIY. */
    clientId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{6,80}$/)
      .optional(),
    /** The client secret MADP showed once. Sealed at rest, never returned. */
    secret: z.string().min(24).max(200).optional(),
  })
  .refine((v) => v.mode === 'fixture' || (v.baseUrl && v.clientId && v.secret), {
    message: 'LIVE needs a base URL, a client id and a secret',
    path: ['secret'],
  });
export type AudienceConnectionCreate = z.infer<typeof AudienceConnectionCreate>;

export const SegmentCreate = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  criteria: AudienceCriteria,
});
export type SegmentCreate = z.infer<typeof SegmentCreate>;

export interface CountsBreakdown {
  key: string;
  value: number | null;
  suppressed: boolean;
}

export interface CountsResult {
  dataMode: 'demo' | 'live';
  /** Distinct people across the panels: the number to plan with. Memberships count a person once per panel. */
  uniquePeople: number;
  panelMemberships: number;
  categoryMemberships: number;
  byPanel: CountsBreakdown[];
  byCategory: CountsBreakdown[];
  byCountry: CountsBreakdown[];
  /** From a MADP that knows devices (2 Jan 2027). */
  byDevice?: CountsBreakdown[];
  bySystem?: CountsBreakdown[];
  minimumCellSize: number;
  computedAt: string;
  freshestSourceSyncAt: string | null;
  oldestSourceSyncAt: string | null;
  attributeFilters?: { key: string; sensitivity: string; approvedMappings: number; panels: string[] }[];
}
