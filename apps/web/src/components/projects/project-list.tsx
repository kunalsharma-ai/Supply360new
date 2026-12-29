'use client';
import { Lifecycle } from '@s360/contracts';
import {
  ArrowRight,
  Baby,
  Briefcase,
  CalendarDays,
  ChevronDown,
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
import { useEffect, useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/cn';
import {
  audienceKind,
  clientInitials,
  clientTint,
  countryName,
  fmtDate,
  fmtRange,
  lifecycleLabel,
  lifecycleTone,
  nextStep,
  plain,
  type AudienceKind,
  type ClientSummary,
  type ProjectListing,
  type ProjectSummary,
} from '@/lib/ingestion';

const TILE =
  'grid shrink-0 place-items-center bg-gradient-to-br text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.4),0_3px_0_rgb(0_0_0/0.15)]';

const STATES: Record<Lifecycle | '', { icon: LucideIcon; tint: string }> = {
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

const NO_CLIENT = 'Client not set in SampTrek';

function ClientBadge({ name }: { name: string | null }) {
  return (
    <span aria-hidden className={cn(TILE, 'size-12 rounded-2xl text-base font-extrabold', clientTint(name))}>
      {clientInitials(name)}
    </span>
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

/** One project: whose it is, who they need, how far it is and what to do next. The whole card opens it. */
function ProjectRow({ p, delay, inClient }: { p: ProjectSummary; delay: number; inClient?: boolean }) {
  const who = AUDIENCE[audienceKind(p.category)];
  const step = STEP[nextStep(p)];
  const places = (p.markets ?? []).map(countryName);
  return (
    <li className="fun-pop" style={{ ['--d' as string]: `${delay}ms` }}>
      <Card
        data-testid="project-row"
        className="relative grid items-center gap-x-6 gap-y-4 p-4 focus-within:outline-2 focus-within:outline-accent sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_9.5rem_9.5rem]"
      >
        <div className="flex min-w-0 items-center gap-4">
          {!inClient && <ClientBadge name={p.clientName} />}
          <div className="min-w-0">
            {!inClient && <p className="text-xs font-semibold text-accent">{p.clientName ?? NO_CLIENT}</p>}
            <Link
              href={`/projects/${p.id}`}
              className="line-clamp-2 font-semibold break-words after:absolute after:inset-0 after:rounded-xl hover:text-accent focus-visible:outline-none"
            >
              {p.name}
            </Link>
            <p className="font-mono text-xs text-muted">{p.projectCode}</p>
          </div>
        </div>

        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-lg', who.tint)}>
            <who.icon className="size-4.5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {p.targetGroups?.length ? p.targetGroups.join(', ') : plain(p.category)}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
              <span className="inline-flex items-center gap-1" title={places.join(', ')}>
                <MapPin className="size-3.5" aria-hidden />
                {places.length > 2
                  ? `${places.slice(0, 2).join(', ')} +${places.length - 2}`
                  : places.join(', ') || '—'}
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

        <div>
          <Completes done={p.vendorCompletes ?? 0} target={p.vendorTarget ?? 0} />
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:flex-col xl:items-stretch xl:text-center">
          <div>
            <Badge tone={lifecycleTone(p.lifecycle)}>{lifecycleLabel(p.lifecycle)}</Badge>
            <p className="mt-0.5 text-[11px] text-muted">SampTrek {p.sourceStatus}</p>
          </div>
          <span
            className={cn(
              'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap',
              step.strong ? 'bg-accent text-accent-contrast' : 'border border-border bg-surface-2 text-text',
            )}
          >
            <step.icon className="size-3.5" aria-hidden /> {step.text}
          </span>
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

/**
 * One client: how many of its projects are in each state, its completes in total, and its projects when opened.
 * Pressing a state opens the client with only those projects.
 */
function ClientCard({
  c,
  items,
  open,
  state,
  onToggle,
  onState,
}: {
  c: ClientSummary;
  items: ProjectSummary[];
  open: boolean;
  state: Lifecycle | '';
  onToggle: () => void;
  onState: (l: Lifecycle | '') => void;
}) {
  const id = useId();
  const name = c.name ?? NO_CLIENT;
  const total = Object.values(c.counts).reduce((a, n) => a + n, 0);
  const shown = state ? items.filter((p) => p.lifecycle === state) : items;
  const expected = state ? (c.counts[state] ?? 0) : total;
  return (
    <li data-testid="client-card" className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="grid items-center gap-x-6 gap-y-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_9.5rem_auto]">
        <div className="flex min-w-0 items-center gap-4">
          <ClientBadge name={c.name} />
          <div className="min-w-0">
            <h2 className="text-lg leading-tight font-bold break-words">{name}</h2>
            <p className="text-xs text-muted">
              {total} project{total === 1 ? '' : 's'}
              {c.toLaunch > 0 && <span className="font-semibold text-accent"> · {c.toLaunch} to launch</span>}
            </p>
          </div>
        </div>
        <div role="group" aria-label={`${name}: projects by state`} className="flex flex-wrap gap-2">
          {Lifecycle.options
            .filter((l) => c.counts[l])
            .map((l) => {
              const { icon: Icon, tint } = STATES[l];
              const active = open && state === l;
              return (
                <button
                  key={l}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onState(active ? '' : l)}
                  className={cn(
                    'inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface-2 pr-3 pl-1 text-xs font-medium hover:bg-surface-3',
                    active && 'outline-2 outline-accent',
                  )}
                >
                  <span aria-hidden className={cn(TILE, 'size-7 rounded-full', tint)}>
                    <Icon className="size-3.5" />
                  </span>
                  <span className="text-sm font-bold tabular-nums">{c.counts[l]}</span> {lifecycleLabel(l)}
                </button>
              );
            })}
        </div>
        <div>
          <Completes done={c.vendorCompletes} target={c.vendorTarget} />
        </div>
        <Button
          size="sm"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-label={`${open ? 'Hide' : 'Show'} projects of ${name}`}
          onClick={onToggle}
        >
          {open ? 'Hide' : 'Show'} projects
          <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
        </Button>
      </div>
      {open && (
        <div id={id} className="border-t border-border bg-surface-2 p-4">
          <ul aria-label={`Projects of ${name}`} className="space-y-4">
            {shown.map((p, i) => (
              <ProjectRow key={p.id} p={p} delay={Math.min(i, 8) * 40} inClient />
            ))}
          </ul>
          {shown.length < expected && (
            <p className="mt-3 text-xs text-muted">
              {shown.length} of {expected} shown. Search by name or code to find the others.
            </p>
          )}
        </div>
      )}
    </li>
  );
}

const OPEN_KEY = 's360-open-clients';
const readOpen = (): string[] => {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(OPEN_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** Clients, each with its projects inside. While searching or filtering, the clients that match are open. */
export function ClientList({
  data,
  searching,
  lifecycle,
  onLifecycle,
}: {
  data: ProjectListing;
  searching: boolean;
  lifecycle: Lifecycle | '';
  onLifecycle: (l: Lifecycle | '') => void;
}) {
  const narrowed = searching || !!lifecycle;
  // Kept for the browser tab, so coming back from a project finds the same clients open.
  const [open, setOpen] = useState<string[]>(readOpen);
  const [closed, setClosed] = useState<string[]>([]);
  const [states, setStates] = useState<Record<string, Lifecycle | ''>>({});
  useEffect(() => {
    try {
      sessionStorage.setItem(OPEN_KEY, JSON.stringify(open));
    } catch {
      // Storage can be switched off; the page works without it.
    }
  }, [open]);
  const groups = Map.groupBy(data.items, (p) => p.clientName ?? '');
  return (
    <ul aria-label="Clients" className="space-y-4">
      {data.clients
        .filter((c) => groups.has(c.name ?? ''))
        .map((c) => {
          const key = c.name ?? '';
          const isOpen = narrowed ? !closed.includes(key) : open.includes(key);
          const show = (v: boolean) =>
            narrowed
              ? setClosed((x) => (v ? x.filter((k) => k !== key) : [...x, key]))
              : setOpen((x) => (v ? [...x.filter((k) => k !== key), key] : x.filter((k) => k !== key)));
          return (
            <ClientCard
              key={key}
              c={c}
              items={groups.get(key)!}
              open={isOpen}
              state={lifecycle || (states[key] ?? '')}
              onToggle={() => show(!isOpen)}
              onState={(l) => {
                // With a state tile on, the list only holds that state, so the tile has to change with it.
                if (lifecycle) onLifecycle(l);
                else setStates((x) => ({ ...x, [key]: l }));
                show(true);
              }}
            />
          );
        })}
    </ul>
  );
}
