'use client';
import { type Lifecycle, type ProjectUpdate, supplyCode } from '@s360/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { WaitingRequests } from '@/components/marketplace/waiting-requests';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  ago,
  centreHref,
  fmtDate,
  fmtN,
  groupCounts,
  groupOf,
  GROUPS,
  needsAttention,
  parseGroup,
  PROJECT_SORTS,
  sortProjects,
  updateText,
  type ProjectListing,
  type ProjectSort,
  type ProjectSummary,
} from '@/lib/ingestion';
import { LOOK, Panel, Progress, ROW_LINK, RowAction, SearchBox, StatusTabs } from './parts';
import { ProjectTable } from './project-table';

/** How projects are spread over the states, as a ring with its legend. */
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
                <p className="truncate text-xs text-muted">
                  <span className="font-mono">{supplyCode(p.projectCode)}</span> · {reason}
                </p>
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

function UpdatesPanel() {
  const [all, setAll] = useState(false);
  const q = useQuery({
    queryKey: ['projects', 'updates'],
    queryFn: () => api<{ items: ProjectUpdate[] }>('/projects/updates'),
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
                  {u.projectName} · <span className="font-mono">{supplyCode(u.projectCode)}</span>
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

function Summary({ all }: { all: ProjectListing }) {
  const { vendorTarget: target, vendorCompletes: done, nextEndAt } = all.totals;
  const next = nextEndAt && all.items.find((p) => p.fieldEndAt && Date.parse(p.fieldEndAt) === Date.parse(nextEndAt));
  return (
    <Panel data-testid="centre-summary" className="@container overflow-hidden">
      <div className="grid divide-y divide-border bg-gradient-to-r from-violet-500/8 via-fuchsia-500/5 to-transparent @3xl:grid-cols-[1.3fr_1fr_1fr] @3xl:divide-x @3xl:divide-y-0">
        <div className="p-5">
          <StatusRing counts={all.counts} />
        </div>
        <div className="p-5">
          <h2 className="text-sm text-muted">Completes</h2>
          <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{fmtN(done)}</p>
          <div className="mt-3">
            <Progress done={done} target={target} />
          </div>
          {target > 0 && (
            <p className="mt-2 text-xs text-muted">
              {target > done ? `${fmtN(target - done)} still to go` : 'Target reached'}
            </p>
          )}
        </div>
        <div className="p-5">
          <h2 className="text-sm text-muted">Next to end</h2>
          {nextEndAt ? (
            <>
              <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{fmtDate(nextEndAt)}</p>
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
  );
}

/** Every project on one page. The status is in the URL, so Back returns to it. */
export function CentreView() {
  const canRead = useCan('projects.read');
  const canSources = useCan('integrations.read');
  const router = useRouter();
  const group = parseGroup(useSearchParams().get('state'));
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<ProjectSort>('recent');
  const states = GROUPS.find((g) => g.key === group)?.states.join(',');
  const text = q.trim();
  const listing = (state: string, search: string) => ({
    queryKey: ['projects', state, search],
    queryFn: () =>
      api<ProjectListing>(
        `/projects?${new URLSearchParams({ ...(state ? { lifecycle: state } : {}), ...(search ? { q: search } : {}) })}`,
      ),
    enabled: canRead,
  });
  const all = useQuery(listing('', ''));
  const list = useQuery({ ...listing(states ?? '', text), placeholderData: keepPreviousData });
  if (!canRead) return <NoPermission permission="projects.read" />;

  const counts = list.data && groupCounts(list.data.counts);
  const items = list.data?.items ?? [];

  return (
    <>
      <PageHeader
        title="Project Execution Centre"
        description="Every project from SampTrek. Open one and it shows the next step."
        actions={
          <>
            <Button asChild>
              <Link href="/sample-requests">Sample requests</Link>
            </Button>
            {canSources && (
              <Button asChild>
                <Link href="/integrations/samptrek">SampTrek connection</Link>
              </Button>
            )}
          </>
        }
      />
      <div className="space-y-5">
        <WaitingRequests />
        {all.data && all.data.items.length > 0 && (
          <>
            <Summary all={all.data} />
            <div className="grid items-start gap-5 lg:grid-cols-2">
              <AttentionPanel items={all.data.items} />
              <UpdatesPanel />
            </div>
          </>
        )}
        <Panel aria-labelledby="projects">
          <div className="space-y-4 border-b border-border px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="projects" className={TITLE}>
                Projects
              </h2>
              <div className="flex flex-1 flex-wrap items-center justify-end gap-3">
                <SearchBox label="Search topic or project code" value={q} onChange={setQ} className="sm:w-72" />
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
              counts={counts}
              onChange={(g) => router.replace(centreHref(g), { scroll: false })}
            />
          </div>
          {list.isLoading ? (
            <Loading />
          ) : list.error ? (
            <ErrorState error={list.error} />
          ) : items.length ? (
            <ProjectTable items={sortProjects(items, sort)} />
          ) : (
            <Empty title={group || text ? 'No projects match' : 'No projects yet'}>
              {group || text
                ? 'Try another status or search.'
                : 'Connect SampTrek and run a backfill to import projects. FIXTURE mode loads labelled sample projects.'}
            </Empty>
          )}
          {counts && items.length < counts[group] && (
            <p className="border-t border-border px-5 py-3 text-xs text-muted">
              The {items.length} most recently updated of {counts[group]} projects are listed. Search to find the
              others.
            </p>
          )}
        </Panel>
      </div>
    </>
  );
}
