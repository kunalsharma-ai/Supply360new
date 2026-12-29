import {
  CATEGORY_LABELS,
  PANEL_LABELS,
  type AllocationMode,
  type AudienceCriteria,
  type CountsResult,
  type LaunchCheck,
} from '@s360/contracts';

export interface Attribute {
  key: string;
  label: string;
  sensitivity: 'standard' | 'personal' | 'special_category';
  /** The values MADP can match. Missing when it lists none (or too many): people type values then. */
  values?: string[];
  /** The same values with MADP's wording for each. */
  options?: { value: string; label: string }[];
  /** Approved questions behind the attribute in MADP; 0 means a filter on it counts nobody. */
  approvedMappings?: number;
}
export interface Catalogue {
  categories: string[];
  attributes: Attribute[];
  source: { name: string; mode: 'fixture' | 'live' };
}
export type Counts = CountsResult & { source?: { name: string; mode: 'fixture' | 'live' } };

export interface AudienceConnection {
  id: string;
  mode: 'fixture' | 'live';
  name: string;
  baseUrl: string | null;
  clientId: string | null;
  hasSecret: boolean;
  /** LIVE only: the callback URL to give MADP for delivery reports. */
  deliveryEventsUrl?: string | null;
  enabled: boolean;
  lastCheckAt: string | null;
  lastCheckResult: {
    ok: boolean;
    ms: number;
    attributes?: number;
    dataMode?: string;
    uniquePeople?: number;
    panelMemberships?: number;
    error?: string;
  } | null;
  createdAt: string;
}

export interface QuotaCell {
  id: string;
  countryCode: string;
  sourceCellId: string;
  isMarketCell: boolean;
  group: string;
  name: string;
  conditions: unknown;
  sourceTarget: number;
  sourceCompletes: number;
  isOpen: boolean;
  removed: boolean;
  criteria: AudienceCriteria | null;
  mappedAt: string | null;
  allocation: number;
  inviteCap: number | null;
  suggestedCap: number;
  held: number;
}
export interface Reservation {
  id: string;
  cellId: string;
  status: 'active' | 'released' | 'expired';
  requested: number;
  held: number;
  refused: number;
  expiresAt: string;
  createdAt: string;
  releasedAt: string | null;
}
export interface ProjectQuotas {
  projectId: string;
  projectCode: string;
  name: string;
  lifecycle: string;
  allocationMode: AllocationMode;
  panelInUse: string | null;
  source: { id: string; name: string; mode: 'fixture' | 'live' } | null;
  markets: { countryCode: string; vendorTarget: number; vendorCompletes: number; irPercent: number | null }[];
  cells: QuotaCell[];
  checks: LaunchCheck[];
  reservations: Reservation[];
}
export interface Segment {
  id: string;
  name: string;
  description: string | null;
  criteria: AudienceCriteria;
  createdAt: string;
}
export interface Selection {
  id: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  countryCode: string;
  cellName: string;
  dataMode: string;
  criteria: AudienceCriteria;
  eligible: number | null;
  returned: number;
  excluded: Record<string, number>;
  refs: number;
  createdAt: string;
}

export const cellLabel = (c: Pick<QuotaCell, 'countryCode' | 'name' | 'isMarketCell'>) =>
  c.isMarketCell ? `${c.countryCode} · whole market` : `${c.countryCode} · ${c.name}`;

const human = (s: string) => s.replaceAll('_', ' ');
/** A value as people read it: MADP's wording when it sent one. */
export const valueLabel = (a: Attribute | undefined, v: string) =>
  human(a?.options?.find((o) => o.value === v)?.label ?? v);
/** MADP has no approved question behind it, so a filter on it can only count nobody. */
export const isUnmapped = (a: Attribute | undefined) => a?.approvedMappings === 0;
/** Labels of attribute filters that cannot match anyone yet: no question approved in MADP, or no value chosen. */
export function unfinished(c: AudienceCriteria, attrs: Attribute[]): string[] {
  return (c.attributes ?? [])
    .filter((f) => {
      const a = attrs.find((x) => x.key === f.key);
      // "value" is the placeholder earlier versions saved when nobody typed anything.
      const blank = !f.values.some((v) => v.trim() && (v !== 'value' || a?.values?.includes(v)));
      return isUnmapped(a) || blank;
    })
    .map((f) => attrs.find((x) => x.key === f.key)?.label ?? f.key);
}
/** One line describing criteria, e.g. "Turn2Opinion · US · Gender: female". */
export function describeCriteria(c: AudienceCriteria | null, attrs: Attribute[] = []): string {
  if (!c) return 'Not chosen yet';
  const parts = [
    c.panels?.length ? c.panels.map((p) => PANEL_LABELS[p]).join(' + ') : 'All panels',
    ...(c.countries?.length ? [c.countries.join(', ')] : []),
    ...(c.categories?.length ? [c.categories.map((x) => CATEGORY_LABELS[x]).join(' or ')] : []),
    ...(c.verifiedEmailOnly ? ['verified e-mail'] : []),
    ...(c.attributes ?? []).map((f) => {
      const a = attrs.find((x) => x.key === f.key);
      return `${a?.label ?? f.key}: ${f.values.map((v) => valueLabel(a, v)).join(' or ')}`;
    }),
  ];
  return parts.join(' · ');
}

/** SampTrek conditions as a readable line. They name question and option ids, which is all Supply360 sees. */
export function describeConditions(conditions: unknown): string {
  if (!Array.isArray(conditions) || !conditions.length) return 'Everyone in the market';
  return conditions
    .map((c: { source?: string; questionId?: string; values?: string[]; min?: number; max?: number }) => {
      const what = c.source === 'device' ? 'device' : (c.questionId ?? c.source ?? '?');
      const v = c.values?.length ? c.values.join(' or ') : `${c.min ?? '…'}–${c.max ?? '…'}`;
      return `${what} = ${v}`;
    })
    .join(' and ');
}

export const fmtN = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString());

const GROUPS: [prefix: string, title: string][] = [
  ['demographics', 'About the person'],
  ['hcp', 'Healthcare work'],
  ['b2b', 'Job and company'],
  ['household', 'Home and family'],
  ['location', 'Where they live'],
  ['consumer', 'Education and lifestyle'],
];
const groupOf = (key: string) => GROUPS.find(([p]) => key.startsWith(`${p}.`))?.[1] ?? 'Other';

/**
 * Attributes a person can add, grouped by topic with the topic that fits the chosen audience first. `waiting` are
 * those MADP has no approved question for, which would match nobody.
 */
export function pickable(attrs: Attribute[], c: AudienceCriteria, search = '') {
  const s = search.trim().toLowerCase();
  const free = attrs.filter(
    (a) => !c.attributes?.some((f) => f.key === a.key) && (!s || a.label.toLowerCase().includes(s)),
  );
  const first = c.categories?.includes('healthcare_professional')
    ? 'Healthcare work'
    : c.categories?.includes('business_professional')
      ? 'Job and company'
      : 'About the person';
  const titles = [...GROUPS.map(([, t]) => t), 'Other'].sort((a, b) => Number(b === first) - Number(a === first));
  const ready = free.filter((a) => !isUnmapped(a));
  return {
    groups: titles
      .map((title) => ({ title, items: ready.filter((a) => groupOf(a.key) === title) }))
      .filter((g) => g.items.length),
    waiting: free.filter(isUnmapped),
  };
}
