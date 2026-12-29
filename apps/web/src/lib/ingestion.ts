import {
  LIFECYCLE_LABELS,
  type EntryLinkSource,
  type LaunchCheck,
  type LaunchReadiness,
  type Lifecycle,
  type LifecycleAction,
  type OutcomeStatus,
} from '@s360/contracts';

export interface ProjectSummary {
  id: string;
  projectCode: string;
  name: string;
  clientName: string | null;
  projectManagerName: string | null;
  category: string | null;
  projectType: string | null;
  sourceStatus: string;
  lifecycle: Lifecycle;
  dispatchAllowed: boolean;
  fieldStartAt: string | null;
  fieldEndAt: string | null;
  version: number;
  updatedAt: string;
  markets?: string[];
  targetGroups?: string[];
  loiMinutes?: [number, number] | null;
  irPercent?: [number, number] | null;
  vendorTarget?: number;
  vendorCompletes?: number;
}

/** A client's projects added up, over every project it has and not only the ones listed. */
export interface ClientSummary {
  name: string | null;
  counts: Partial<Record<Lifecycle, number>>;
  toLaunch: number;
  vendorTarget: number;
  vendorCompletes: number;
}
export interface ProjectListing {
  items: ProjectSummary[];
  counts: Partial<Record<Lifecycle, number>>;
  clients: ClientSummary[];
}

export interface Market {
  countryCode: string;
  language: string | null;
  targetGroup: string | null;
  sourceStatus: string;
  loiMinutes: number | null;
  irPercent: number | null;
  targetCompletes: number;
  completes: number;
  isSupply360Vendor: boolean;
  vendorLinkStatus: string | null;
  vendorTarget: number | null;
  vendorCompletes: number | null;
  entryUrl: string | null;
  entryApprovedAt: string | null;
  entryFrom: EntryLinkSource | null;
  dispatchAllowed: boolean;
}

export interface ProjectDetail extends Omit<ProjectSummary, 'markets'> {
  /** What MADP last confirmed about the survey members were invited to; null before the first LIVE invitation. */
  members: {
    wanted: 'open' | 'hold' | 'closed';
    state: 'open' | 'hold' | 'closed' | null;
    name: string | null;
    confirmedAt: string | null;
    error: string | null;
  } | null;
  sourceMode: 'fixture' | 'live';
  markets: Market[];
  checks: LaunchCheck[];
  /** Null once the project has been launched or closed. */
  launch: LaunchReadiness | null;
  actions: { action: LifecycleAction; allowed: boolean; reason: string | null }[];
  redirects: { status: OutcomeStatus; url: string; hits: number }[];
}

export interface Connection {
  id: string;
  kind: 'samptrek';
  mode: 'fixture' | 'live';
  name: string;
  baseUrl: string | null;
  hasApiKey: boolean;
  vendorCode: string;
  enabled: boolean;
  webhookUrl: string;
  webhookEvents: string[];
  pollCheckpoint: string | null;
  lastSyncAt: string | null;
  lastSyncResult: {
    ok: boolean;
    seen: number;
    created: number;
    updated: number;
    unchanged: number;
    errors: string[];
  } | null;
  rejectedCount: number;
  lastRejectedAt: string | null;
  lastRejectedReason: string | null;
}

export interface InboxEvent {
  id: string;
  eventId: string;
  eventType: string;
  status: 'pending' | 'processed' | 'ignored' | 'failed';
  attempts: number;
  duplicates: number;
  error: string | null;
  signedAt: string;
  receivedAt: string;
  processedAt: string | null;
}

export const lifecycleTone = (l: Lifecycle) =>
  (
    ({
      imported: 'neutral',
      ready: 'accent',
      live: 'success',
      paused: 'warning',
      source_hold: 'danger',
      closed: 'neutral',
    }) as const
  )[l];
export const lifecycleLabel = (l: Lifecycle) => LIFECYCLE_LABELS[l];
export const sourceTone = (s: string): 'success' | 'danger' | 'accent' | 'neutral' =>
  s === 'LIVE' ? 'success' : s === 'HOLD' ? 'danger' : s === 'TEST' ? 'accent' : 'neutral';

export const ACTION_LABELS: Record<LifecycleAction, string> = {
  mark_ready: 'Mark ready',
  launch: 'Launch',
  pause: 'Pause',
  resume: 'Resume',
  close: 'Close',
};

export const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '—');
export const fmtTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
/** "South Korea" for KR; the code itself when it is not a known country. */
export const countryName = (cc: string) => {
  try {
    return regions.of(cc) ?? cc;
  } catch {
    return cc;
  }
};
/** "5", or "5 to 12" when markets differ; a dash when SampTrek has no figure. */
export const fmtRange = (r: [number, number] | null | undefined, unit: string) =>
  !r ? '—' : r[0] === r[1] ? `${r[0]}${unit}` : `${r[0]} to ${r[1]}${unit}`;
export const rangeOf = (xs: (number | null)[]): [number, number] | null => {
  const n = xs.filter((x): x is number => x != null);
  return n.length ? [Math.min(...n), Math.max(...n)] : null;
};
/** SampTrek writes "Healthcare-Professional" and "AD_HOC"; people read "Healthcare professional" and "Ad hoc". */
export const plain = (s: string | null) => {
  if (!s) return '—';
  const t = s.replace(/[-_]+/g, ' ').trim();
  return /^[A-Z0-9 ]{1,4}$/.test(t) || /B2[BC]/.test(t) ? s : t[0]!.toUpperCase() + t.slice(1).toLowerCase();
};

export type AudienceKind = 'professional' | 'patient' | 'business' | 'family' | 'consumer' | 'other';
/** Which picture stands for the audience. It follows SampTrek's own category and never guesses from the name. */
export const audienceKind = (category: string | null): AudienceKind => {
  const c = (category ?? '').toLowerCase();
  if (/healthcare.?professional/.test(c)) return 'professional';
  if (/healthcare.?consumer/.test(c)) return 'patient';
  if (/teen|parent/.test(c)) return 'family';
  if (c === 'b2b') return 'business';
  return /b2c|consumer|retail/.test(c) ? 'consumer' : 'other';
};

/** What a person would do next with the project. Launch needs SampTrek to be LIVE or TEST. */
export const nextStep = (p: Pick<ProjectSummary, 'lifecycle' | 'sourceStatus'>): 'launch' | 'resume' | 'open' =>
  (p.lifecycle === 'imported' || p.lifecycle === 'ready') && (p.sourceStatus === 'LIVE' || p.sourceStatus === 'TEST')
    ? 'launch'
    : p.lifecycle === 'paused'
      ? 'resume'
      : 'open';

export const clientInitials = (name: string | null) => {
  const w = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return !w.length ? '?' : (w.length > 1 ? w[0]![0]! + w.at(-1)![0]! : w[0]!.slice(0, 2)).toUpperCase();
};
const CLIENT_TINTS = [
  'from-violet-600 to-fuchsia-700',
  'from-sky-600 to-indigo-700',
  'from-emerald-600 to-teal-700',
  'from-orange-600 to-red-700',
  'from-pink-600 to-rose-700',
  'from-blue-600 to-cyan-700',
];
/** The same client always gets the same colour. */
export const clientTint = (name: string | null) =>
  CLIENT_TINTS[[...(name ?? '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % CLIENT_TINTS.length]!;

/** The page of one client, optionally on one state. A project without a client has a page too, with no name. */
export const clientHref = (name: string | null, state: Lifecycle | '' = '') => {
  const q = new URLSearchParams({ ...(name ? { name } : {}), ...(state ? { state } : {}) }).toString();
  return `/projects/clients${q ? `?${q}` : ''}`;
};

/** How many projects name each thing, most first. Each project counts once per name. */
export const tallyNames = (perProject: string[][]): [string, number][] => {
  const n = new Map<string, number>();
  for (const names of perProject) for (const x of new Set(names)) if (x !== '—') n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
