'use client';
import { supplyCode } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { LinkTabs } from '@/components/shell/page-tabs';
import { Badge } from '@/components/ui/badge';
import { ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import { lifecycleLabel, lifecycleTone, sourceName, sourceTone, type ProjectDetail } from '@/lib/ingestion';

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
      <Link href="/projects" className="mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-text">
        <ArrowLeft className="size-3.5" /> All projects
      </Link>
      <PageHeader
        eyebrow={
          <div className="flex flex-wrap items-center gap-1.5">
            {d.sourceMode === 'fixture' && <Badge tone="demo">FIXTURE data</Badge>}
            <Badge tone={sourceTone(d.sourceStatus)}>
              {sourceName(d)} {d.sourceStatus}
            </Badge>
            <Badge tone={lifecycleTone(d.lifecycle)}>{lifecycleLabel(d.lifecycle, d.source)}</Badge>
            {d.lifecycle === 'live' && (
              <Badge tone={d.dispatchAllowed ? 'success' : 'neutral'}>
                {d.dispatchAllowed ? 'Sending allowed' : 'Sending stopped'}
              </Badge>
            )}
          </div>
        }
        title={d.name}
        description={
          <>
            <span className="font-mono">{supplyCode(d.projectCode)}</span> ·{' '}
            {/* The SC- code is made here, so SampCloud would not know it. */}
            {d.source === 'sampcloud' ? 'from SampCloud' : `${d.projectCode} in SampTrek`}
          </>
        }
      />
      <LinkTabs
        label="This project"
        tabs={[
          { href: `/projects/${id}`, label: 'Project' },
          { href: `/projects/${id}/audience`, label: 'Audience and quotas' },
          { href: `/projects/${id}/results`, label: 'Results' },
          { href: `/projects/${id}/quality`, label: 'Quality and rewards' },
        ]}
      />
      {children}
    </>
  );
}
