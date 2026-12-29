'use client';
import type { Lifecycle } from '@s360/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Building2, List, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { ClientGrid, ProjectList, StateTiles } from '@/components/projects/project-list';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import type { ProjectListing } from '@/lib/ingestion';

export default function ProjectsPage() {
  const canRead = useCan('projects.read');
  const canSources = useCan('integrations.read');
  const [lifecycle, setLifecycle] = useState<Lifecycle | ''>('');
  const [q, setQ] = useState('');
  const [view, setView] = useState<'clients' | 'projects'>('clients');
  const params = new URLSearchParams({ ...(lifecycle ? { lifecycle } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
  const list = useQuery({
    queryKey: ['projects', lifecycle, q.trim()],
    queryFn: () => api<ProjectListing>(`/projects?${params}`),
    placeholderData: keepPreviousData,
    enabled: canRead,
  });
  if (!canRead) return <NoPermission permission="projects.read" />;

  return (
    <>
      <PageHeader
        title="Project Execution Centre"
        description="Open a client to see everything about it: its live, paused, on hold and new projects, and what it asks for."
        actions={
          canSources && (
            <Button asChild variant="secondary">
              <Link href="/integrations/samptrek">SampTrek connection</Link>
            </Button>
          )
        }
      />
      <StateTiles value={lifecycle} counts={list.data?.counts} onChange={setLifecycle} />
      <div className="my-5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-md">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            aria-label="Search projects"
            placeholder="Search by name, code or client"
            className="pl-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div role="group" aria-label="View" className="flex gap-1 rounded-lg border border-border bg-surface p-1">
          {(
            [
              ['clients', 'Client wise', Building2],
              ['projects', 'All in one list', List],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                'inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-medium',
                view === v ? 'bg-accent text-accent-contrast' : 'text-muted hover:bg-surface-2 hover:text-text',
              )}
            >
              <Icon className="size-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
      </div>
      {list.data?.items.length ? (
        view === 'clients' ? (
          <>
            <ClientGrid clients={list.data.clients} lifecycle={lifecycle} />
            {q.trim() && (
              <section aria-labelledby="matching" className="mt-8">
                <h2 id="matching" className="mb-3 text-base font-bold">
                  Projects that match
                </h2>
                <ProjectList items={list.data.items} />
              </section>
            )}
          </>
        ) : (
          <ProjectList items={list.data.items} />
        )
      ) : (
        <Card>
          {list.isLoading ? (
            <Loading />
          ) : list.error ? (
            <ErrorState error={list.error} />
          ) : (
            <Empty title={lifecycle || q ? 'No projects match' : 'No projects yet'}>
              {lifecycle || q
                ? 'Try another filter.'
                : 'Connect SampTrek and run a backfill to import projects. FIXTURE mode loads labelled sample projects.'}
            </Empty>
          )}
        </Card>
      )}
    </>
  );
}
