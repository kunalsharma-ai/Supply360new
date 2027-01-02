'use client';
import { SOURCE_NAMES } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, FolderKanban } from 'lucide-react';
import Link from 'next/link';
import { StatesPanel, TimelinePanel, TrendPanel } from '@/components/home/charts';
import { Connections } from '@/components/home/connections';
import { HomeHero } from '@/components/home/hero';
import { HomeTiles } from '@/components/home/tiles';
import { AttentionPanel, UpdatesPanel } from '@/components/projects/home-panels';
import { Panel } from '@/components/projects/parts';
import { useCan, useSession } from '@/components/session';
import { SetupGuide } from '@/components/setup/setup-guide';
import { Button } from '@/components/ui/button';
import { Block, Empty, ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api';
import type { ProjectListing } from '@/lib/ingestion';

/** Home answers two questions: what do I do now, and how is everything going? */
export default function HomePage() {
  const me = useSession();
  const canProjects = useCan('projects.read');
  const projects = useQuery({
    queryKey: ['projects', '', ''],
    queryFn: () => api<ProjectListing>('/projects'),
    enabled: canProjects,
  });
  const d = projects.data;
  return (
    <>
      <HomeHero name={me.user.name.split(' ')[0] ?? ''} data={d} />
      {!canProjects ? (
        <Panel className="mb-10">
          <Empty title="Projects are not available for your role">Ask an admin if you need them.</Empty>
        </Panel>
      ) : projects.isLoading ? (
        <div className="space-y-2.5" role="status" aria-label="Loading">
          {[1, 2, 3, 4].map((i) => (
            <Block key={i} className="h-24 rounded-3xl" />
          ))}
        </div>
      ) : projects.error || !d ? (
        <ErrorState error={projects.error} />
      ) : d.items.length ? (
        <>
          <AttentionPanel items={d.items} />
          <HomeTiles d={d} />
          <TimelinePanel items={d.items} />
          <TrendPanel />
        </>
      ) : (
        <Panel className="mb-10">
          <Empty
            title="No projects yet"
            art="projects"
            action={
              <Button asChild variant="primary">
                <Link href="/settings">
                  <FolderKanban /> Connect a source <ArrowRight />
                </Link>
              </Button>
            }
          >
            Projects come from {Object.values(SOURCE_NAMES).join(' and ')} by themselves once they are connected.
          </Empty>
        </Panel>
      )}
      {/* Only once the part above has its height, so nothing here is pushed down. */}
      {!projects.isLoading && (
        <div className="mt-6 grid grid-cols-1 items-start gap-6 md:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
          {d && d.items.length > 0 && <StatesPanel d={d} />}
          <SetupGuide projects={d?.items} />
          <Connections />
          {d && d.items.length > 0 && <UpdatesPanel />}
        </div>
      )}
    </>
  );
}
