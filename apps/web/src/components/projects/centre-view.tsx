'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  groupCounts,
  GROUPS,
  parseGroup,
  PROJECT_SORTS,
  sortProjects,
  type ClientSummary,
  type Group,
  type ProjectListing,
  type ProjectSort,
} from '@/lib/ingestion';
import { ClientTable } from './client-table';
import { Panel, SearchBox, StatusTabs } from './parts';
import { ProjectTable } from './project-table';

const CLIENT_SORTS = { name: 'Name A to Z', projects: 'Most projects', launch: 'Most to launch' } as const;
type ClientSort = keyof typeof CLIENT_SORTS;
const total = (c: ClientSummary) => groupCounts(c.counts)[''];
const sortClients = (cs: ClientSummary[], by: ClientSort) =>
  // The API sends them by name, and sorting keeps that order between equals.
  by === 'name' ? cs : cs.toSorted((a, b) => (by === 'projects' ? total(b) - total(a) : b.toLaunch - a.toLaunch));

function SortSelect<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <Select aria-label="Sort by" className="w-52" value={value} onChange={(e) => onChange(e.target.value as T)}>
      {(Object.keys(options) as T[]).map((k) => (
        <option key={k} value={k}>
          {options[k]}
        </option>
      ))}
    </Select>
  );
}

/** The list of clients, or of all projects. The view and the status are in the URL, so Back returns to them. */
export function CentreView() {
  const canRead = useCan('projects.read');
  const canSources = useCan('integrations.read');
  const params = useSearchParams();
  const router = useRouter();
  const view = params.get('view') === 'projects' ? 'projects' : 'clients';
  const group = parseGroup(params.get('state'));
  const [q, setQ] = useState('');
  const [clientSort, setClientSort] = useState<ClientSort>('name');
  const [projectSort, setProjectSort] = useState<ProjectSort>('recent');
  const go = (v: 'clients' | 'projects', g: Group | '') => {
    const p = new URLSearchParams({ ...(v === 'projects' ? { view: v } : {}), ...(g ? { state: g } : {}) }).toString();
    router.replace(`/projects${p ? `?${p}` : ''}`, { scroll: false });
  };
  const states = GROUPS.find((g) => g.key === group)?.states.join(',');
  const text = q.trim();
  const list = useQuery({
    queryKey: ['projects', states ?? '', text],
    queryFn: () =>
      api<ProjectListing>(
        `/projects?${new URLSearchParams({ ...(states ? { lifecycle: states } : {}), ...(text ? { q: text } : {}) })}`,
      ),
    placeholderData: keepPreviousData,
    enabled: canRead,
  });
  if (!canRead) return <NoPermission permission="projects.read" />;

  const counts = list.data && groupCounts(list.data.counts);
  const clients = list.data?.clients.filter((c) => !group || groupCounts(c.counts)[group]) ?? [];
  const items = list.data?.items ?? [];
  const logos = new Map(list.data?.clients.map((c) => [c.name, c.logo]));

  return (
    <>
      <PageHeader
        title="Project Execution Centre"
        description="Choose a client to see its dashboard and every project it has with you."
        actions={
          canSources && (
            <Button asChild variant="secondary">
              <Link href="/integrations/samptrek">SampTrek connection</Link>
            </Button>
          )
        }
      />
      <Panel aria-label="Clients and projects">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 pt-4">
          <div role="group" aria-label="View" className="flex gap-6">
            {(
              [
                ['clients', 'Clients', list.data?.clients.length],
                ['projects', 'All projects', counts?.['']],
              ] as const
            ).map(([v, label, n]) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => go(v, group)}
                className={cn(
                  'border-b-2 pb-2 text-base font-semibold',
                  view === v ? 'border-accent text-text' : 'border-transparent text-muted hover:text-text',
                )}
              >
                {label} <span className="font-medium text-muted tabular-nums">{n ?? ''}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-1 flex-wrap items-center justify-end gap-3">
            <SearchBox label="Search client, project or code" value={q} onChange={setQ} className="sm:w-72" />
            {view === 'clients' ? (
              <SortSelect value={clientSort} options={CLIENT_SORTS} onChange={setClientSort} />
            ) : (
              <SortSelect value={projectSort} options={PROJECT_SORTS} onChange={setProjectSort} />
            )}
          </div>
        </div>
        <div className="border-b border-border px-5 py-4">
          <StatusTabs value={group} counts={counts} onChange={(g) => go(view, g)} />
        </div>
        {list.isLoading ? (
          <Loading />
        ) : list.error ? (
          <ErrorState error={list.error} />
        ) : !items.length ? (
          <Empty title={group || text ? 'Nothing matches' : 'No projects yet'}>
            {group || text
              ? 'Try another status or search.'
              : 'Connect SampTrek and run a backfill to import projects. FIXTURE mode loads labelled sample projects.'}
          </Empty>
        ) : view === 'clients' ? (
          <ClientTable clients={sortClients(clients, clientSort)} group={group} />
        ) : (
          <ProjectTable items={sortProjects(items, projectSort)} logos={logos} />
        )}
        {view === 'projects' && counts && items.length < counts[group] && (
          <p className="border-t border-border px-5 py-3 text-xs text-muted">
            The {items.length} most recently updated of {counts[group]} projects are listed. Search to find the others.
          </p>
        )}
      </Panel>
      {view === 'clients' && text && items.length > 0 && (
        <Panel aria-labelledby="matching" className="mt-6">
          <h2 id="matching" className="px-5 pt-4 pb-1 text-base font-semibold">
            Projects that match
          </h2>
          <ProjectTable items={sortProjects(items, 'recent')} logos={logos} />
        </Panel>
      )}
    </>
  );
}
