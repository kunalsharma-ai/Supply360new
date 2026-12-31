import {
  IgnorableCheck,
  SOURCE_NAMES,
  type LaunchCheck,
  type LaunchReadiness,
  type Lifecycle,
  type Permission,
  type SourceKind,
} from '@s360/contracts';

interface P {
  source?: SourceKind;
  sourceStatus: string;
  fieldEndAt: Date | null;
  ignoredChecks?: string[];
}
interface M {
  countryCode: string;
  sourceStatus: string;
  loiMinutes: number | null;
  irPercent: number | null;
  targetCompletes: number;
  vendorLinkId: string | null;
  vendorLinkStatus: string | null;
  vendorTarget: number | null;
  entryUrl: string | null;
}

const ignorable = (c: LaunchCheck): c is LaunchCheck & { key: IgnorableCheck } =>
  IgnorableCheck.safeParse(c.key).success;

/** The end date that sending and pacing go by: none once a person launched without it. */
export const fieldEnd = (p: { fieldEndAt: Date | null; ignoredChecks: string[] }) =>
  p.ignoredChecks.includes('field_dates') ? null : p.fieldEndAt;

/**
 * Launch validation (spec §4). Only markets where Samp360 DIY has its own vendor link count: the others belong to
 * other vendors. `audience` is the quota mapping and reservation checks (audience/quotas.ts audienceChecks).
 */
export function launchChecks(p: P, markets: M[], audience: LaunchCheck[], now = new Date()): LaunchCheck[] {
  const sampCode = p.source === 'sampcode';
  const from = SOURCE_NAMES[p.source ?? 'samptrek'];
  const mine = markets.filter((m) => m.vendorLinkId);
  const missing = (pred: (m: M) => boolean) =>
    mine
      .filter((m) => !pred(m))
      .map((m) => m.countryCode)
      .join(', ');
  const per = (key: string, label: string, pred: (m: M) => boolean): LaunchCheck => {
    const bad = mine.length ? missing(pred) : '';
    return { key, label, ok: mine.length > 0 && !bad, ...(bad ? { detail: `Missing in ${bad}` } : {}) };
  };
  const checks: LaunchCheck[] = [
    {
      key: 'source_status',
      label: `${from} status is LIVE or TEST`,
      ok: p.sourceStatus === 'LIVE' || p.sourceStatus === 'TEST',
      detail: `${from} shows ${p.sourceStatus}`,
    },
    {
      key: 'vendor_link',
      label: 'Samp360 DIY is a vendor in at least one market',
      ok: mine.length > 0,
      ...(mine.length ? {} : { detail: `Ask the ${from} project manager to add Samp360 DIY as a vendor` }),
    },
    per('vendor_link_active', "Samp360 DIY's vendor link is ACTIVE", (m) => m.vendorLinkStatus === 'ACTIVE'),
    per('target', 'Target completes are set', (m) => (m.vendorTarget ?? m.targetCompletes) > 0),
    // SampCode has no expected length or incidence. Both are measured here once people take the survey.
    ...(sampCode
      ? []
      : [per('loi_ir', 'LOI and IR are set', (m) => m.loiMinutes != null && m.loiMinutes > 0 && m.irPercent != null)]),
    sampCode
      ? sampCodeLink(per('entry_link', 'Survey entry link is in place', (m) => !!m.entryUrl))
      : { ...per('entry_link', 'Survey entry link is in place', (m) => !!m.entryUrl), fix: 'link' as const },
    {
      key: 'field_dates',
      label: 'Field end date has not passed',
      ok: !p.fieldEndAt || p.fieldEndAt > now,
      ...(p.fieldEndAt && p.fieldEndAt <= now ? { detail: `Ended ${p.fieldEndAt.toISOString().slice(0, 10)}` } : {}),
    },
    ...audience,
  ];
  return checks.map((c) => (!c.ok && ignorable(c) && p.ignoredChecks?.includes(c.key) ? { ...c, ignored: true } : c));
}

/** Nobody can paste a SampCode link, so the check says what makes SampCode's own link unusable. */
const sampCodeLink = (c: LaunchCheck): LaunchCheck =>
  c.detail
    ? {
        ...c,
        detail: `${c.detail}. In SampCode, open the vendor that stands for Samp360 DIY and turn off signed entry links and dynamic redirects; the survey link must be https`,
      }
    : c;

/** One-click launch does all of these steps, so the person needs the right to each. */
export const QUICK_SETUP_PERMISSIONS: Permission[] = ['quotas.manage', 'allocation.manage', 'audience.select'];
export const QUICK_LAUNCH_PERMISSIONS: Permission[] = [
  ...QUICK_SETUP_PERMISSIONS,
  'projects.manage',
  'execution.approve',
];

/** What still stands in the way of Launch, leaving out everything Launch does by itself. */
export function launchReadiness(
  p: { source?: SourceKind; lifecycle: Lifecycle; sourceStatus: string },
  checks: LaunchCheck[],
  o: { permissions: readonly Permission[]; madpConnected: boolean; missingLinks: string[] },
): LaunchReadiness | null {
  if (p.lifecycle !== 'imported' && p.lifecycle !== 'ready') return null;
  const lacking = QUICK_LAUNCH_PERMISSIONS.filter((x) => !o.permissions.includes(x));
  const words = (c: LaunchCheck) => (c.detail ? `${c.label}: ${c.detail}` : c.label);
  const open = checks.filter((c) => !c.ok && !c.ignored && !c.pendingPhase && !c.fix && c.key !== 'source_status');
  const blockers = [
    ...(p.sourceStatus === 'LIVE'
      ? []
      : [`${SOURCE_NAMES[p.source ?? 'samptrek']} shows this project as ${p.sourceStatus}. Set it LIVE there first.`]),
    ...open.filter((c) => !ignorable(c)).map(words),
    ...(o.madpConnected ? [] : ['MADP is not connected yet (Integrations, MADP).']),
    ...(lacking.length ? [`Your role cannot launch: it needs ${lacking.join(', ')}.`] : []),
  ];
  // With no country of ours, the per-country checks fail too; naming that one blocker is enough.
  const none = checks.some((c) => c.key === 'vendor_link' && !c.ok);
  const skippable = none ? [] : open.filter(ignorable).map((c) => ({ key: c.key, text: words(c) }));
  return { possible: !blockers.length, blockers, skippable, missingLinks: o.missingLinks };
}
