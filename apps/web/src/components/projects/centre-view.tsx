'use client';
import { SOURCE_NAMES } from '@s360/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useCan, useHas } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import {
  centreHref,
  groupCounts,
  GROUPS,
  parseGroup,
  PROJECT_SORTS,
  sortProjects,
  type ProjectListing,
  type ProjectSort,
} from '@/lib/ingestion';
import { Panel, SearchBox, StatusTabs } from './parts';
import { ProjectTable } from './project-table';

/** Rows drawn at once. Drawing all of them made typing in the search slow. */
const PAGE = 25;

/** Every project on one page. The status is in the URL, so Back returns to it. */
export function CentreView() {
  const canRead = useCan('projects.read');
  const hasRequests = useHas('sample_requests');
  const router = useRouter();
  const group = parseGroup(useSearchParams().get('state'));
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<ProjectSort>('recent');
  const states = GROUPS.find((g) => g.key === group)?.states.join(',');
  const text = q.trim();
  const [page, setPage] = useState({ of: '', at: 0 });
  const listing = (state: string, search: string) => ({
    queryKey: ['projects', state, search],
    queryFn: () =>
      api<ProjectListing>(
        `/projects?${new URLSearchParams({ ...(state ? { lifecycle: state } : {}), ...(search ? { q: search } : {}) })}`,
      ),
    enabled: canRead,
  });
  const list = useQuery({ ...listing(states ?? '', text), placeholderData: keepPreviousData });
  if (!canRead) return <NoPermission permission="projects.read" />;

  const counts = list.data && groupCounts(list.data.counts);
  const items = list.data?.items ?? [];
  // Another status, search or order starts at the first page again.
  const of = `${group}|${text}|${sort}`;
  const pages = Math.max(1, Math.ceil(items.length / PAGE));
  const at = page.of === of ? Math.min(page.at, pages - 1) : 0;

  return (
    <>
      <PageHeader
        title="Projects"
        description={`Projects arrive from ${Object.values(SOURCE_NAMES).join(' and ')} by themselves. Open one to see its next step.`}
        actions={
          hasRequests && (
            <Button asChild>
              <Link href="/sample-requests">Sample requests</Link>
            </Button>
          )
        }
      />
      <div className="space-y-5">
        <Panel aria-label="All projects">
          <div className="space-y-4 border-b border-border px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SearchBox label="Search topic or project code" value={q} onChange={setQ} className="sm:max-w-md" />
              <Select
                aria-label="Sort by"
                className="w-full sm:w-52"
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
            <ProjectTable items={sortProjects(items, sort).slice(at * PAGE, (at + 1) * PAGE)} />
          ) : (
            <Empty title={group || text ? 'No projects match' : 'No projects yet'}>
              {group || text
                ? 'Try another status or search.'
                : 'Connect a source in Settings, then projects arrive here by themselves.'}
            </Empty>
          )}
          {items.length > PAGE && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm text-muted">
              <p className="tabular-nums" role="status">
                {at * PAGE + 1} to {Math.min((at + 1) * PAGE, items.length)} of {items.length}
              </p>
              <div className="flex gap-2">
                <Button size="sm" disabled={!at} onClick={() => setPage({ of, at: at - 1 })} aria-label="Page before">
                  <ChevronLeft /> Back
                </Button>
                <Button
                  size="sm"
                  disabled={at >= pages - 1}
                  onClick={() => setPage({ of, at: at + 1 })}
                  aria-label="Next page"
                >
                  Next <ChevronRight />
                </Button>
              </div>
            </div>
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
