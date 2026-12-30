'use client';
import { supplyCode } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { StatusPill } from '@/components/projects/parts';
import { TopicTile } from '@/components/projects/topic-tile';
import { useCan } from '@/components/session';
import { LinkTabs } from '@/components/shell/page-tabs';
import { Badge } from '@/components/ui/badge';
import { ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import { sourceName, type ProjectDetail } from '@/lib/ingestion';

/** What the source says about it, read as "Open at SampTrek". */
const WHERE: Record<string, string> = {
  LIVE: 'Open at',
  HOLD: 'On hold at',
  CLOSED: 'Closed at',
  TEST: 'In testing at',
  DRAFT: 'Draft at',
  INVOICED: 'Invoiced at',
};

/** One project: its name and state, and everything about it as tabs. */
export default function ProjectLayout({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const canRead = useCan('projects.read');
  const p = useQuery({
    queryKey: ['project', id],
    queryFn: () => api<ProjectDetail>(`/projects/${id}`),
    enabled: canRead,
  });
  if (!canRead) return <NoPermission permission="projects.read" />;
  if (p.isLoading) return <Loading />;
  if (p.error || !p.data) return <ErrorState error={p.error} />;
  const d = p.data;
  return (
    <>
      <Link
        href="/projects"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-text"
      >
        <ArrowLeft className="size-4" /> All projects
      </Link>
      <div className="mb-5 flex items-center gap-4">
        <TopicTile name={d.name} className="size-14 rounded-2xl [&_svg]:size-7" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="text-2xl font-extrabold tracking-tight break-words md:text-3xl">{d.name}</h1>
            <StatusPill p={d} />
            {d.sourceMode === 'fixture' && <Badge tone="demo">Demo data</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted">
            <span className="font-mono">{supplyCode(d.projectCode)}</span> · {WHERE[d.sourceStatus] ?? d.sourceStatus}{' '}
            {sourceName(d)}
            {d.lifecycle === 'live' && !d.dispatchAllowed && ' · Sending is stopped'}
          </p>
        </div>
      </div>
      <LinkTabs
        label="This project"
        tabs={[
          { href: `/projects/${id}`, label: 'Overview' },
          { href: `/projects/${id}/audience`, label: 'People' },
          { href: `/projects/${id}/results`, label: 'Results' },
          { href: `/projects/${id}/quality`, label: 'Quality and rewards' },
        ]}
      />
      {children}
    </>
  );
}
