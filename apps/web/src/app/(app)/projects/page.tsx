'use client';
import type { Lifecycle } from '@s360/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { ProjectList, StateTiles } from '@/components/projects/project-list';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import type { ProjectSummary } from '@/lib/ingestion';

export default function ProjectsPage() {
  const canRead = useCan('projects.read');
  const canSources = useCan('integrations.read');
  const [lifecycle, setLifecycle] = useState<Lifecycle | ''>('');
  const [q, setQ] = useState('');
  const params = new URLSearchParams({ ...(lifecycle ? { lifecycle } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
  const list = useQuery({
    queryKey: ['projects', lifecycle, q.trim()],
    queryFn: () => api<{ items: ProjectSummary[]; counts: Partial<Record<Lifecycle, number>> }>(`/projects?${params}`),
    placeholderData: keepPreviousData,
    enabled: canRead,
  });
  if (!canRead) return <NoPermission permission="projects.read" />;

  return (
    <>
      <PageHeader
        title="Project Execution Centre"
        description="Every client project from SampTrek: who it is for, what they need and how far it is. Open one to launch it."
        actions={
          canSources && (
            <Button asChild variant="secondary">
              <Link href="/integrations/samptrek">SampTrek connection</Link>
            </Button>
          )
        }
      />
      <StateTiles value={lifecycle} counts={list.data?.counts} onChange={setLifecycle} />
      <div className="relative my-5 w-full max-w-md">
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
      {list.data?.items.length ? (
        <ProjectList items={list.data.items} />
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
