'use client';
import { Lifecycle } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, Clock, MapPin, Rocket, Search, Target, UserRound, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { IconTile } from '@/components/fun/icon-tile';
import { useCan } from '@/components/session';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import {
  clientHref,
  countryName,
  fmtDate,
  fmtRange,
  lifecycleLabel,
  plain,
  rangeOf,
  tallyNames,
  type ProjectListing,
} from '@/lib/ingestion';
import { ClientBadge, CompletesRing, NO_CLIENT, ProjectTile, STATES, StateTiles } from './project-list';

/** What is running comes first, then what waits for a person, then the rest. */
const ORDER: Lifecycle[] = ['live', 'paused', 'source_hold', 'ready', 'imported', 'closed'];

function Chips({ items }: { items: [string, number][] }) {
  if (!items.length) return <span className="text-muted">—</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.map(([name, n]) => (
        <span key={name} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium">
          {name}
          {n > 1 && <span className="text-muted"> · {n} projects</span>}
        </span>
      ))}
    </span>
  );
}

function Info({
  icon,
  tint,
  label,
  children,
}: {
  icon: typeof Users;
  tint: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <IconTile icon={icon} tint={tint} />
      <div className="min-w-0">
        <p className="mb-1 text-xs text-muted">{label}</p>
        <div className="text-sm font-medium">{children}</div>
      </div>
    </div>
  );
}

/** One client on its own: its totals, what it asks for, and its projects under the state they are in. */
export function ClientView() {
  const canRead = useCan('projects.read');
  const params = useSearchParams();
  const router = useRouter();
  const name = params.get('name');
  const picked = Lifecycle.safeParse(params.get('state'));
  const state = picked.success ? picked.data : '';
  const [q, setQ] = useState('');
  const list = useQuery({
    queryKey: ['projects', 'client', name],
    queryFn: () => api<ProjectListing>(`/projects?${new URLSearchParams({ client: name ?? '' })}`),
    enabled: canRead,
  });
  if (!canRead) return <NoPermission permission="projects.read" />;
  if (list.isLoading) return <Loading />;
  if (list.error || !list.data) return <ErrorState error={list.error} />;

  const back = (
    <Link href="/projects" className="mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-text">
      <ArrowLeft className="size-3.5" /> All clients
    </Link>
  );
  const { items, clients } = list.data;
  const c = clients[0];
  if (!c)
    return (
      <>
        {back}
        <Card>
          <Empty title="No projects for this client">SampTrek has sent nothing under this name.</Empty>
        </Card>
      </>
    );

  const total = Object.values(c.counts).reduce((a, n) => a + n, 0);
  const today = new Date().toISOString();
  const nextEnd = items
    .filter((p) => p.lifecycle !== 'closed' && p.fieldEndAt && p.fieldEndAt >= today)
    .sort((a, b) => a.fieldEndAt!.localeCompare(b.fieldEndAt!))[0];
  const text = q.trim().toLowerCase();
  const shown = items.filter(
    (p) =>
      (!state || p.lifecycle === state) &&
      (!text || p.name.toLowerCase().includes(text) || p.projectCode.toLowerCase().includes(text)),
  );

  return (
    <>
      {back}
      <Card data-testid="client-summary" className="mb-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-6 bg-gradient-to-r from-violet-500/15 via-pink-500/10 to-amber-500/15 p-5">
          <div className="flex min-w-0 items-center gap-4">
            <ClientBadge name={c.name} large />
            <div className="min-w-0">
              <p className="text-xs text-muted">Client</p>
              <h1 className="text-2xl leading-tight font-extrabold tracking-tight break-words md:text-3xl">
                {c.name ?? NO_CLIENT}
              </h1>
              <p className="mt-1 text-sm text-muted">
                {total} project{total === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            {c.toLaunch > 0 && (
              <p className="flex items-center gap-3 text-sm">
                <IconTile icon={Rocket} tint="from-fuchsia-500 to-pink-600" />
                <span>
                  <span className="text-lg font-extrabold tabular-nums">{c.toLaunch}</span>
                  <span className="block text-xs text-muted">to launch</span>
                </span>
              </p>
            )}
            <CompletesRing id="client-ring" done={c.vendorCompletes} target={c.vendorTarget} size={72} />
          </div>
        </div>
        <div className="grid gap-5 border-t border-border p-5 sm:grid-cols-2 xl:grid-cols-3">
          <Info icon={Users} tint="from-violet-500 to-fuchsia-600" label="Who they need">
            <Chips
              items={tallyNames(items.map((p) => (p.targetGroups?.length ? p.targetGroups : [plain(p.category)])))}
            />
          </Info>
          <Info icon={MapPin} tint="from-sky-500 to-indigo-600" label="Where">
            <Chips items={tallyNames(items.map((p) => (p.markets ?? []).map(countryName)))} />
          </Info>
          <Info icon={UserRound} tint="from-emerald-500 to-teal-600" label="Project managers">
            <Chips items={tallyNames(items.map((p) => (p.projectManagerName ? [p.projectManagerName] : [])))} />
          </Info>
          <Info icon={Clock} tint="from-amber-500 to-orange-600" label="Survey length">
            {fmtRange(rangeOf(items.flatMap((p) => p.loiMinutes ?? [])), ' minutes')}
          </Info>
          <Info icon={Target} tint="from-pink-500 to-rose-600" label="How many people qualify">
            {fmtRange(rangeOf(items.flatMap((p) => p.irPercent ?? [])), '%')}
          </Info>
          <Info icon={CalendarDays} tint="from-blue-500 to-cyan-600" label="Next to end">
            {nextEnd ? (
              <>
                {fmtDate(nextEnd.fieldEndAt)}
                <span className="block text-xs font-normal text-muted">{nextEnd.name}</span>
              </>
            ) : (
              <span className="font-normal text-muted">No end dates coming up in SampTrek</span>
            )}
          </Info>
        </div>
      </Card>

      <StateTiles
        value={state}
        counts={c.counts}
        onChange={(l) => router.replace(clientHref(c.name, l), { scroll: false })}
      />
      <div className="relative my-5 w-full max-w-md">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <Input
          aria-label="Search this client's projects"
          placeholder="Search this client's projects"
          className="pl-9"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {!shown.length && (
        <Card>
          <Empty title="No projects match">Try another state or search.</Empty>
        </Card>
      )}
      <div className="space-y-8">
        {ORDER.map((l) => {
          const own = shown.filter((p) => p.lifecycle === l);
          if (!own.length) return null;
          return (
            <section key={l} aria-labelledby={`state-${l}`}>
              <div className="mb-3 flex items-center gap-3">
                <IconTile icon={STATES[l].icon} tint={STATES[l].tint} size="sm" />
                <h2 id={`state-${l}`} className="text-base font-bold">
                  {lifecycleLabel(l)} <span className="font-medium text-muted tabular-nums">({own.length})</span>
                </h2>
              </div>
              <ul aria-labelledby={`state-${l}`} className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {own.map((p, i) => (
                  <ProjectTile key={p.id} p={p} delay={Math.min(i, 8) * 40} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {items.length < total && (
        <p className="mt-4 text-xs text-muted">
          The {items.length} most recently updated of {total} projects are listed. Search in the Project Execution
          Centre to find the others.
        </p>
      )}
    </>
  );
}
