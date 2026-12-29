'use client';
import type { ClientUpdate, Lifecycle } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarClock, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useCan } from '@/components/session';
import { Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  ago,
  clientHref,
  countryName,
  fmtDate,
  fmtN,
  groupCounts,
  groupOf,
  GROUPS,
  needsAttention,
  parseGroup,
  plain,
  PROJECT_SORTS,
  sortProjects,
  tallyNames,
  updateText,
  type ClientSummary,
  type ProjectListing,
  type ProjectSort,
  type ProjectSummary,
} from '@/lib/ingestion';
import { ClientLogo, LOOK, NO_CLIENT, Panel, Progress, ROW_LINK, RowAction, SearchBox, StatusTabs } from './parts';
import { ProjectTable } from './project-table';

/** All clients beside the open one, so moving to another takes one press. A menu takes its place on small screens. */
function ClientSwitcher({ clients, current }: { clients: ClientSummary[]; current: string | null }) {
  const router = useRouter();
  return (
    <>
      <div className="xl:hidden">
        <Select
          aria-label="Client"
          className="max-w-sm"
          value={current ?? ''}
          onChange={(e) => router.push(clientHref(e.target.value || null))}
        >
          {clients.map((c) => (
            <option key={c.name ?? ''} value={c.name ?? ''}>
              {c.name ?? NO_CLIENT}
            </option>
          ))}
        </Select>
      </div>
      <Panel
        aria-label="Clients"
        className="sticky top-20 hidden max-h-[calc(100vh-6.5rem)] self-start overflow-y-auto p-2 xl:block"
      >
        <p className="px-3 pt-2 pb-2 text-xs font-medium text-muted">Clients</p>
        <ul className="space-y-0.5">
          {clients.map((c) => {
            const active = c.name === current;
            return (
              <li key={c.name ?? ''}>
                <Link
                  href={clientHref(c.name)}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-2 py-2 text-sm',
                    active ? 'bg-accent/10 font-semibold text-accent' : 'hover:bg-surface-2',
                  )}
                >
                  <ClientLogo name={c.name} logo={c.logo} size="sm" />
                  <span className="min-w-0 flex-1 truncate" title={c.name ?? NO_CLIENT}>
                    {c.name ?? NO_CLIENT}
                  </span>
                  <span className={cn('pr-1 text-xs tabular-nums', !active && 'text-muted')}>
                    {groupCounts(c.counts)['']}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Panel>
    </>
  );
}

/** How the client's projects are spread over the states, as a ring with its legend. */
function StatusRing({ counts }: { counts: Partial<Record<Lifecycle, number>> }) {
  const n = groupCounts(counts);
  const r = 42;
  const len = 2 * Math.PI * r;
  const shown = GROUPS.filter((g) => n[g.key]);
  const gap = shown.length > 1 ? 3 : 0;
  let at = 0;
  return (
    <div className="flex items-center gap-6">
      <div className="relative size-28 shrink-0">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
          {shown.map((g) => {
            const part = (n[g.key] / n['']) * len;
            const start = at;
            at += part;
            return (
              <circle
                key={g.key}
                cx="50"
                cy="50"
                r={r}
                fill="none"
                strokeWidth="11"
                stroke={LOOK[g.key].color}
                strokeDasharray={`${Math.max(part - gap, 1)} ${len}`}
                strokeDashoffset={-start}
              />
            );
          })}
        </svg>
        <p className="absolute inset-0 grid place-content-center text-center">
          <span className="text-2xl leading-none font-bold tabular-nums">{n['']}</span>
          <span className="mt-1 text-[11px] text-muted">project{n[''] === 1 ? '' : 's'}</span>
        </p>
      </div>
      <dl className="min-w-0 flex-1 space-y-1.5 text-sm">
        {GROUPS.map((g) => (
          <div key={g.key} className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 whitespace-nowrap text-muted">
              <span aria-hidden className={cn('size-2 rounded-full', LOOK[g.key].dot)} />
              {g.label}
            </dt>
            <dd className="font-semibold tabular-nums">{n[g.key]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const TITLE = 'text-base font-semibold';
const SHOW = 4;

function AttentionPanel({ items }: { items: ProjectSummary[] }) {
  const [all, setAll] = useState(false);
  const list = needsAttention(items);
  return (
    <Panel aria-labelledby="attention" className="overflow-hidden">
      <h2 id="attention" className={cn(TITLE, 'px-5 pt-4 pb-2')}>
        Needs your attention <span className="font-medium text-muted tabular-nums">{list.length}</span>
      </h2>
      {!list.length ? (
        <p className="flex items-center gap-2 px-5 pt-2 pb-5 text-sm text-muted">
          <CheckCircle2 className="size-4 text-success" aria-hidden /> Nothing is waiting for you.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {(all ? list : list.slice(0, SHOW)).map(({ project: p, reason, action }) => (
            <li key={p.id} className="relative flex items-center gap-3 px-5 py-3 hover:bg-surface-2">
              <span aria-hidden className={cn('size-2 shrink-0 rounded-full', LOOK[groupOf(p.lifecycle).key].dot)} />
              <div className="min-w-0 flex-1">
                <Link href={`/projects/${p.id}`} className={cn('block truncate text-sm font-medium', ROW_LINK)}>
                  {p.name}
                </Link>
                <p className="truncate text-xs text-muted">{reason}</p>
              </div>
              <RowAction strong>{action}</RowAction>
            </li>
          ))}
        </ul>
      )}
      {list.length > SHOW && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="w-full border-t border-border px-5 py-3 text-sm font-medium text-accent hover:bg-surface-2"
        >
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
    </Panel>
  );
}

function UpdatesPanel({ name }: { name: string | null }) {
  const [all, setAll] = useState(false);
  const q = useQuery({
    queryKey: ['client-updates', name],
    queryFn: () => api<{ items: ClientUpdate[] }>(`/clients/updates?${new URLSearchParams({ name: name ?? '' })}`),
  });
  const items = q.data?.items ?? [];
  return (
    <Panel aria-labelledby="updates" className="overflow-hidden">
      <h2 id="updates" className={cn(TITLE, 'px-5 pt-4 pb-2')}>
        Latest updates
      </h2>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} />
      ) : !items.length ? (
        <p className="px-5 pt-2 pb-5 text-sm text-muted">Nothing has changed yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {(all ? items : items.slice(0, SHOW)).map((u) => (
            <li key={u.id} className="relative flex items-center gap-3 px-5 py-3 hover:bg-surface-2">
              <span
                aria-hidden
                className={cn(
                  'size-2 shrink-0 rounded-full',
                  u.kind === 'state' && u.to ? LOOK[groupOf(u.to).key].dot : 'bg-sky-500',
                )}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{updateText(u)}</p>
                <Link
                  href={`/projects/${u.projectId}`}
                  className={cn('block truncate text-xs text-muted', ROW_LINK)}
                  title={u.projectName}
                >
                  {u.projectName}
                </Link>
              </div>
              <time dateTime={u.at} className="shrink-0 text-xs text-muted">
                {ago(u.at)}
              </time>
            </li>
          ))}
        </ul>
      )}
      {items.length > SHOW && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="w-full border-t border-border px-5 py-3 text-sm font-medium text-accent hover:bg-surface-2"
        >
          {all ? 'Show fewer' : 'Show more'}
        </button>
      )}
    </Panel>
  );
}

const few = (names: string[], n: number) =>
  names.length > n ? `${names.slice(0, n).join(', ')} and ${names.length - n} more` : names.join(', ');

function Dashboard({ c, items }: { c: ClientSummary; items: ProjectSummary[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const group = parseGroup(params.get('state'));
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<ProjectSort>('recent');
  const n = groupCounts(c.counts);
  const text = q.trim().toLowerCase();
  const shown = sortProjects(
    items.filter(
      (p) =>
        (!group || groupOf(p.lifecycle).key === group) &&
        (!text || p.name.toLowerCase().includes(text) || p.projectCode.toLowerCase().includes(text)),
    ),
    sort,
  );
  const names = (xs: string[][]) => tallyNames(xs).map(([x]) => x);
  const who = names(items.map((p) => (p.targetGroups?.length ? p.targetGroups : [plain(p.category)])));
  const where = names(items.map((p) => (p.markets ?? []).map(countryName)));
  const managers = names(items.map((p) => (p.projectManagerName ? [p.projectManagerName] : [])));
  const next = c.nextEndAt && items.find((p) => p.fieldEndAt && Date.parse(p.fieldEndAt) === Date.parse(c.nextEndAt!));
  const left = Math.max(0, c.vendorTarget - c.vendorCompletes);

  return (
    <div className="min-w-0 space-y-5">
      <Panel data-testid="client-summary" className="@container overflow-hidden">
        <div className="flex items-center gap-5 bg-gradient-to-r from-violet-500/10 via-fuchsia-500/8 to-transparent p-5">
          <ClientLogo name={c.name} logo={c.logo} size="lg" />
          <div className="min-w-0">
            <h1 className="text-2xl leading-tight font-bold tracking-tight break-words">{c.name ?? NO_CLIENT}</h1>
            <p className="mt-1 text-sm text-muted">
              {[few(who, 3), few(where, 3), managers.length ? `Managed by ${few(managers, 2)}` : '']
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
        <div className="grid divide-y divide-border border-t border-border @3xl:grid-cols-[1.3fr_1fr_1fr] @3xl:divide-x @3xl:divide-y-0">
          <div className="p-5">
            <StatusRing counts={c.counts} />
          </div>
          <div className="p-5">
            <h2 className="text-sm text-muted">Completes</h2>
            <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{fmtN(c.vendorCompletes)}</p>
            <div className="mt-3">
              <Progress done={c.vendorCompletes} target={c.vendorTarget} />
            </div>
            {c.vendorTarget > 0 && (
              <p className="mt-2 text-xs text-muted">{left ? `${fmtN(left)} still to go` : 'Target reached'}</p>
            )}
          </div>
          <div className="p-5">
            <h2 className="text-sm text-muted">Next to end</h2>
            {c.nextEndAt ? (
              <>
                <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{fmtDate(c.nextEndAt)}</p>
                {next && (
                  <Link
                    href={`/projects/${next.id}`}
                    className="mt-3 line-clamp-2 text-sm font-medium break-words text-accent hover:underline"
                  >
                    {next.name}
                  </Link>
                )}
              </>
            ) : (
              <p className="mt-3 flex items-start gap-2 text-sm text-muted">
                <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden /> No end dates set in SampTrek
              </p>
            )}
          </div>
        </div>
      </Panel>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <AttentionPanel items={items} />
        <UpdatesPanel name={c.name} />
      </div>

      <Panel aria-labelledby="projects">
        <div className="space-y-4 border-b border-border px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="projects" className={TITLE}>
              Projects
            </h2>
            <div className="flex flex-1 flex-wrap items-center justify-end gap-3">
              <SearchBox label="Search these projects" value={q} onChange={setQ} className="sm:w-64" />
              <Select
                aria-label="Sort by"
                className="w-52"
                value={sort}
                onChange={(e) => setSort(e.target.value as ProjectSort)}
              >
                {Object.entries(PROJECT_SORTS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <StatusTabs
            value={group}
            counts={n}
            onChange={(g) => router.replace(clientHref(c.name, g), { scroll: false })}
          />
        </div>
        {shown.length ? (
          <ProjectTable items={shown} />
        ) : (
          <Empty title="No projects match">Try another status or search.</Empty>
        )}
        {items.length < n[''] && (
          <p className="border-t border-border px-5 py-3 text-xs text-muted">
            The {items.length} most recently updated of {n['']} projects are listed. Search in the Project Execution
            Centre to find the others.
          </p>
        )}
      </Panel>
    </div>
  );
}

/** One client's dashboard, with the other clients one press away. */
export function ClientView() {
  const canRead = useCan('projects.read');
  const name = useSearchParams().get('name') || null;
  const everyone = useQuery({
    queryKey: ['projects', '', ''],
    queryFn: () => api<ProjectListing>('/projects'),
    enabled: canRead,
  });
  const own = useQuery({
    queryKey: ['projects', 'client', name],
    queryFn: () => api<ProjectListing>(`/projects?${new URLSearchParams({ client: name ?? '' })}`),
    enabled: canRead,
  });
  if (!canRead) return <NoPermission permission="projects.read" />;
  const c = own.data?.clients[0];
  return (
    <>
      <Link href="/projects" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden /> All clients
      </Link>
      <div className="grid gap-5 xl:grid-cols-[15rem_minmax(0,1fr)]">
        <ClientSwitcher clients={everyone.data?.clients ?? []} current={name} />
        {own.isLoading ? (
          <Loading />
        ) : own.error ? (
          <ErrorState error={own.error} />
        ) : c ? (
          // A new client starts with its own search and sorting.
          <Dashboard key={name ?? ''} c={c} items={own.data!.items} />
        ) : (
          <Panel>
            <Empty title="No projects for this client">SampTrek has sent nothing under this name.</Empty>
          </Panel>
        )}
      </div>
    </>
  );
}
