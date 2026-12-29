'use client';
import { Lifecycle } from '@s360/contracts';
import {
  ArrowRight,
  Baby,
  Briefcase,
  CalendarDays,
  Clock,
  HeartPulse,
  Inbox,
  LayoutGrid,
  Lock,
  MapPin,
  OctagonPause,
  Pause,
  Play,
  Radio,
  Rocket,
  ShoppingBag,
  Stethoscope,
  Target,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { TILE } from '@/components/fun/icon-tile';
import { ProgressRing } from '@/components/fun/progress-ring';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/cn';
import {
  audienceKind,
  clientHref,
  clientInitials,
  clientTint,
  countryName,
  fmtDate,
  fmtRange,
  lifecycleLabel,
  lifecycleTone,
  nextStep,
  plain,
  sourceTone,
  type AudienceKind,
  type ClientSummary,
  type ProjectSummary,
} from '@/lib/ingestion';

export const STATES: Record<Lifecycle | '', { icon: LucideIcon; tint: string }> = {
  '': { icon: LayoutGrid, tint: 'from-violet-500 to-fuchsia-600' },
  imported: { icon: Inbox, tint: 'from-sky-500 to-indigo-600' },
  ready: { icon: Rocket, tint: 'from-fuchsia-500 to-pink-600' },
  live: { icon: Radio, tint: 'from-emerald-500 to-teal-600' },
  paused: { icon: Pause, tint: 'from-amber-500 to-orange-600' },
  source_hold: { icon: OctagonPause, tint: 'from-rose-500 to-red-600' },
  closed: { icon: Lock, tint: 'from-slate-400 to-slate-600' },
};

/** One tile per state: how many projects are in it, and the filter for them. */
export function StateTiles({
  value,
  counts,
  onChange,
}: {
  value: Lifecycle | '';
  counts: Partial<Record<Lifecycle, number>> | undefined;
  onChange: (l: Lifecycle | '') => void;
}) {
  const all = counts && Object.values(counts).reduce((a, n) => a + n, 0);
  return (
    <div role="group" aria-label="Filter by state" className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
      {(['', ...Lifecycle.options] as const).map((l) => {
        const { icon: Icon, tint } = STATES[l];
        const active = value === l;
        return (
          <button
            key={l || 'all'}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(l)}
            className={cn(
              'fun-wiggle flex items-center gap-3 rounded-xl border border-border bg-surface p-3 text-left',
              active && 'bg-surface-2 outline-3 outline-accent',
            )}
          >
            <span aria-hidden className={cn(TILE, 'size-10 rounded-xl', tint)}>
              <Icon className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-xl leading-tight font-extrabold tabular-nums">
                {all === undefined ? '—' : l ? (counts?.[l] ?? 0) : all}
              </span>
              <span className="block text-xs leading-tight text-muted">{l ? lifecycleLabel(l) : 'All projects'}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const AUDIENCE: Record<AudienceKind, { icon: LucideIcon; tint: string }> = {
  professional: { icon: Stethoscope, tint: 'bg-teal-500/15 text-success' },
  patient: { icon: HeartPulse, tint: 'bg-rose-500/15 text-danger' },
  business: { icon: Briefcase, tint: 'bg-amber-500/15 text-warning' },
  family: { icon: Baby, tint: 'bg-pink-500/15 text-danger' },
  consumer: { icon: ShoppingBag, tint: 'bg-violet-500/15 text-accent' },
  other: { icon: Users, tint: 'bg-violet-500/15 text-accent' },
};

const STEP = {
  launch: { icon: Rocket, text: 'Open to launch', strong: true },
  resume: { icon: Play, text: 'Open to resume', strong: false },
  open: { icon: ArrowRight, text: 'Open', strong: false },
} as const;

export const NO_CLIENT = 'Client not set in SampTrek';

export function ClientBadge({ name, large }: { name: string | null; large?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        TILE,
        'rounded-2xl font-extrabold',
        large ? 'size-16 text-xl' : 'size-12 text-base',
        clientTint(name),
      )}
    >
      {clientInitials(name)}
    </span>
  );
}

export function CompletesRing({ id, done, target, size }: { id: string; done: number; target: number; size?: number }) {
  return (
    <div className="flex items-center gap-3">
      <ProgressRing id={id} value={target ? done / target : 0} size={size}>
        {target ? Math.round((done / target) * 100) : 0}%
      </ProgressRing>
      <p className="text-sm">
        <span className="text-lg font-extrabold tabular-nums">{done}</span>
        <span className="text-muted"> of {target}</span>
        <span className="block text-xs text-muted">completes done</span>
      </p>
    </div>
  );
}

function Completes({ done, target }: { done: number; target: number }) {
  if (!target) return <p className="text-xs text-muted">No completes asked from us yet</p>;
  const pct = Math.min(100, Math.round((done / target) * 100));
  return (
    <>
      <p className="flex items-baseline justify-between text-xs text-muted">
        <span>
          <span className="text-base font-bold text-text tabular-nums">{done}</span> of {target}
        </span>
        <span className="font-semibold tabular-nums">{pct}%</span>
      </p>
      <div aria-hidden className="mt-1 h-2 overflow-hidden rounded-full bg-surface-3">
        <div
          className="h-full rounded-full bg-gradient-to-r from-violet-500 via-pink-500 to-amber-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-muted">completes done</p>
    </>
  );
}

/** Who the client needs, where, for how long and until when. */
function Requirement({ p }: { p: ProjectSummary }) {
  const who = AUDIENCE[audienceKind(p.category)];
  const places = (p.markets ?? []).map(countryName);
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-lg', who.tint)}>
        <who.icon className="size-4.5" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium">{p.targetGroups?.length ? p.targetGroups.join(', ') : plain(p.category)}</p>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1" title={places.join(', ')}>
            <MapPin className="size-3.5" aria-hidden />
            {places.length > 2 ? `${places.slice(0, 2).join(', ')} +${places.length - 2}` : places.join(', ') || '—'}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden />
            {fmtRange(p.loiMinutes, ' min')}
          </span>
          <span className="inline-flex items-center gap-1">
            <Target className="size-3.5" aria-hidden />
            {fmtRange(p.irPercent, '%')} qualify
          </span>
          {p.fieldEndAt && (
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="size-3.5" aria-hidden />
              Ends {fmtDate(p.fieldEndAt)}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}

/** What comes next, drawn as a button. The card around it is the link. */
function StepPill({ p }: { p: ProjectSummary }) {
  const step = STEP[nextStep(p)];
  return (
    <span
      className={cn(
        'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap',
        step.strong ? 'bg-accent text-accent-contrast' : 'border border-border bg-surface-2 text-text',
      )}
    >
      <step.icon className="size-3.5" aria-hidden /> {step.text}
    </span>
  );
}

/** One project: whose it is, who they need, how far it is and what to do next. The whole card opens it. */
function ProjectRow({ p, delay }: { p: ProjectSummary; delay: number }) {
  return (
    <li className="fun-pop" style={{ ['--d' as string]: `${delay}ms` }}>
      <Card
        data-testid="project-row"
        className="relative grid items-center gap-x-6 gap-y-4 p-4 focus-within:outline-2 focus-within:outline-accent sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_9.5rem_9.5rem]"
      >
        <div className="flex min-w-0 items-center gap-4">
          <ClientBadge name={p.clientName} />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-accent">{p.clientName ?? NO_CLIENT}</p>
            <Link
              href={`/projects/${p.id}`}
              className="line-clamp-2 font-semibold break-words after:absolute after:inset-0 after:rounded-xl hover:text-accent focus-visible:outline-none"
            >
              {p.name}
            </Link>
            <p className="font-mono text-xs text-muted">{p.projectCode}</p>
          </div>
        </div>

        <Requirement p={p} />

        <div>
          <Completes done={p.vendorCompletes ?? 0} target={p.vendorTarget ?? 0} />
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:flex-col xl:items-stretch xl:text-center">
          <div>
            <Badge tone={lifecycleTone(p.lifecycle)}>{lifecycleLabel(p.lifecycle)}</Badge>
            <p className="mt-0.5 text-[11px] text-muted">SampTrek {p.sourceStatus}</p>
          </div>
          <StepPill p={p} />
        </div>
      </Card>
    </li>
  );
}

export function ProjectList({ items }: { items: ProjectSummary[] }) {
  return (
    <ul aria-label="Projects" className="space-y-4">
      {items.map((p, i) => (
        <ProjectRow key={p.id} p={p} delay={Math.min(i, 8) * 40} />
      ))}
    </ul>
  );
}

/** One project on its client's page, small enough to see many at once. The whole card opens it. */
export function ProjectTile({ p, delay }: { p: ProjectSummary; delay: number }) {
  return (
    <li className="fun-pop" style={{ ['--d' as string]: `${delay}ms` }}>
      <Card
        data-testid="project-row"
        className="relative flex h-full flex-col gap-4 overflow-hidden p-4 pt-5 focus-within:outline-2 focus-within:outline-accent"
      >
        <span aria-hidden className={cn('absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r', STATES[p.lifecycle].tint)} />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={`/projects/${p.id}`}
              className="line-clamp-2 font-semibold break-words after:absolute after:inset-0 after:rounded-xl hover:text-accent focus-visible:outline-none"
            >
              {p.name}
            </Link>
            <p className="font-mono text-xs text-muted">{p.projectCode}</p>
          </div>
          <Badge tone={sourceTone(p.sourceStatus)} className="shrink-0">
            SampTrek {p.sourceStatus}
          </Badge>
        </div>
        <Requirement p={p} />
        <div className="mt-auto flex items-end justify-between gap-5">
          <div className="min-w-0 flex-1">
            <Completes done={p.vendorCompletes ?? 0} target={p.vendorTarget ?? 0} />
          </div>
          <StepPill p={p} />
        </div>
      </Card>
    </li>
  );
}

/** One client: its completes and how many of its projects are in each state. Its name opens the client's page. */
function ClientCard({ c, index, lifecycle }: { c: ClientSummary; index: number; lifecycle: Lifecycle | '' }) {
  const total = Object.values(c.counts).reduce((a, n) => a + n, 0);
  const states = Lifecycle.options.filter((l) => c.counts[l]);
  return (
    <li className="fun-pop" style={{ ['--d' as string]: `${Math.min(index, 8) * 40}ms` }}>
      <Card
        data-testid="client-card"
        className="relative flex h-full flex-col overflow-hidden focus-within:outline-2 focus-within:outline-accent"
      >
        <div className="flex items-center gap-4 bg-gradient-to-r from-violet-500/15 via-pink-500/10 to-amber-500/15 p-4">
          <ClientBadge name={c.name} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg leading-tight font-bold break-words">
              <Link
                href={clientHref(c.name, lifecycle)}
                className="after:absolute after:inset-0 hover:text-accent focus-visible:outline-none"
              >
                {c.name ?? NO_CLIENT}
              </Link>
            </h2>
            <p className="text-xs text-muted">
              {total} project{total === 1 ? '' : 's'}
              {c.toLaunch > 0 && <span className="font-semibold text-accent"> · {c.toLaunch} to launch</span>}
            </p>
          </div>
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-surface text-accent"
          >
            <ArrowRight className="size-4" />
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-4 p-4">
          <CompletesRing id={`client-ring-${index}`} done={c.vendorCompletes} target={c.vendorTarget} />
          <ul aria-label={`${c.name ?? NO_CLIENT}: projects by state`} className="mt-auto flex flex-wrap gap-2">
            {states.map((l) => {
              const { icon: Icon, tint } = STATES[l];
              return (
                <li key={l}>
                  <Link
                    href={clientHref(c.name, l)}
                    className="relative z-10 inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface-2 pr-3 pl-1 text-xs font-medium hover:bg-surface-3"
                  >
                    <span aria-hidden className={cn(TILE, 'size-6 rounded-full', tint)}>
                      <Icon className="size-3" />
                    </span>
                    <span className="text-sm font-bold tabular-nums">{c.counts[l]}</span> {lifecycleLabel(l)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </Card>
    </li>
  );
}

/** Every client with a project in the picked state. */
export function ClientGrid({ clients, lifecycle }: { clients: ClientSummary[]; lifecycle: Lifecycle | '' }) {
  return (
    <ul aria-label="Clients" className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {clients
        .filter((c) => !lifecycle || c.counts[lifecycle])
        .map((c, i) => (
          <ClientCard key={c.name ?? ''} c={c} index={i} lifecycle={lifecycle} />
        ))}
    </ul>
  );
}
