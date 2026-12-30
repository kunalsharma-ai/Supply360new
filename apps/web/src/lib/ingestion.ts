import {
  LIFECYCLE_LABELS,
  type ClientUpdate,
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
  /** The nearest end date still ahead, over projects that are not closed. */
  nextEndAt: string | null;
  /** Hash of the logo SampTrek has for this client; null when it has none. */
  logo: string | null;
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
  clientLogo: string | null;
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
    /** Sample requests read from SampTrek's Marketplace in this sync. */
    sampleRequests?: number;
    /** Things to know that did not fail the sync, e.g. the key has no marketplace:read. */
    notes?: string[];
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

/** "16 Jan 2027": written out, because 3/4 is a different day in different countries. */
export const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const fmtTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

/** "5 min ago", "3 h ago", "2 days ago"; "in 4 h" for a time ahead. */
export function fmtAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return '—';
  const ms = new Date(iso).getTime() - now;
  const m = Math.round(Math.abs(ms) / 60_000);
  const t =
    m < 1 ? 'a moment' : m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`;
  return ms > 0 ? `in ${t}` : m < 1 ? 'just now' : `${t} ago`;
}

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

/** The five states people think in. "Not launched" covers a project from its arrival until its launch. */
export const GROUPS = [
  { key: 'live', label: 'Live', states: ['live'] },
  { key: 'new', label: 'Not launched', states: ['imported', 'ready'] },
  { key: 'paused', label: 'Paused', states: ['paused'] },
  { key: 'hold', label: 'On hold', states: ['source_hold'] },
  { key: 'closed', label: 'Closed', states: ['closed'] },
] as const satisfies { key: string; label: string; states: Lifecycle[] }[];
export type Group = (typeof GROUPS)[number]['key'];
export const groupOf = (l: Lifecycle) => GROUPS.find((g) => (g.states as readonly Lifecycle[]).includes(l))!;
export const parseGroup = (s: string | null): Group | '' => GROUPS.find((g) => g.key === s)?.key ?? '';

type Counts = Partial<Record<Lifecycle, number>>;
/** Projects per group; '' is all of them. */
export const groupCounts = (c: Counts): Record<Group | '', number> => {
  const out = { '': 0, live: 0, new: 0, paused: 0, hold: 0, closed: 0 };
  for (const g of GROUPS) for (const l of g.states) out[g.key] += c[l] ?? 0;
  out[''] = GROUPS.reduce((a, g) => a + out[g.key], 0);
  return out;
};

/** The page of one client, optionally on one group. A project without a client has a page too, with no name. */
export const clientHref = (name: string | null, group: Group | '' = '') => {
  const q = new URLSearchParams({ ...(name ? { name } : {}), ...(group ? { state: group } : {}) }).toString();
  return `/projects/clients${q ? `?${q}` : ''}`;
};
export const logoHref = (name: string | null, hash: string | null | undefined) =>
  name && hash ? `/api/v1/clients/logo?${new URLSearchParams({ name, v: hash })}` : null;

const DAY = 86_400_000;
export interface Attention {
  project: ProjectSummary;
  reason: string;
  action: string;
}
/** Projects that wait for a person, the most urgent first. A hold by SampTrek is not here: only SampTrek ends it. */
export const needsAttention = (items: ProjectSummary[], now = Date.now()): Attention[] => {
  const out: (Attention & { rank: number })[] = [];
  for (const project of items) {
    const left = (project.vendorTarget ?? 0) - (project.vendorCompletes ?? 0);
    const days = project.fieldEndAt ? Math.ceil((Date.parse(project.fieldEndAt) - now) / DAY) : null;
    const step = nextStep(project);
    if (project.lifecycle === 'live' && left > 0 && days !== null && days <= 7)
      out.push({
        project,
        rank: days <= 0 ? 0 : 1,
        reason: `${days <= 0 ? 'End date has passed' : `Ends in ${days} day${days === 1 ? '' : 's'}`}, ${left} completes still to go`,
        action: 'Open',
      });
    else if (step === 'resume')
      out.push({ project, rank: 2, reason: 'Paused. Resume it when you are ready', action: 'Resume' });
    else if (step === 'launch')
      out.push({ project, rank: 3, reason: 'Open at SampTrek, not launched here yet', action: 'Launch' });
  }
  return out.sort((a, b) => a.rank - b.rank).map(({ rank: _, ...a }) => a);
};

export const PROJECT_SORTS = {
  recent: 'Recently updated',
  ending: 'Ending soonest',
  name: 'Name A to Z',
  progress: 'Most completes',
} as const;
export type ProjectSort = keyof typeof PROJECT_SORTS;
export const sortProjects = (items: ProjectSummary[], by: ProjectSort) =>
  items.toSorted((a, b) =>
    by === 'name'
      ? a.name.localeCompare(b.name)
      : by === 'progress'
        ? (b.vendorCompletes ?? 0) - (a.vendorCompletes ?? 0)
        : by === 'ending'
          ? (a.fieldEndAt ?? '9').localeCompare(b.fieldEndAt ?? '9')
          : b.updatedAt.localeCompare(a.updatedAt),
  );

const UPDATE_STATE: Record<Lifecycle, string> = {
  imported: 'Back to not launched',
  ready: 'Ready to launch',
  live: 'Went live',
  paused: 'Paused',
  source_hold: 'Put on hold by SampTrek',
  closed: 'Closed',
};
export const updateText = (u: Pick<ClientUpdate, 'kind' | 'to'>) =>
  u.kind === 'state'
    ? u.to
      ? UPDATE_STATE[u.to]
      : 'State changed'
    : {
        imported: 'New project from SampTrek',
        changed: 'Details changed in SampTrek',
        link: 'Survey link added',
        batch: 'Invitations prepared',
      }[u.kind];

/** "3 hours ago", in the reader's words rather than a timestamp. */
export const ago = (iso: string, now = Date.now()) => {
  const min = Math.round((now - Date.parse(iso)) / 60_000);
  if (min < 1) return 'just now';
  const f = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  return min < 60
    ? f.format(-min, 'minute')
    : min < 1440
      ? f.format(-Math.round(min / 60), 'hour')
      : f.format(-Math.round(min / 1440), 'day');
};
export const fmtN = (n: number) => n.toLocaleString('en');

/** How many projects name each thing, most first. Each project counts once per name. */
export const tallyNames = (perProject: string[][]): [string, number][] => {
  const n = new Map<string, number>();
  for (const names of perProject) for (const x of new Set(names)) if (x !== '—') n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
