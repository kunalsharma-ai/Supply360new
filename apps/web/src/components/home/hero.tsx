'use client';
import type { TrendDay } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { fmtN, type ProjectListing } from '@/lib/ingestion';
import { useScene, type Shot } from '../dots/scene';
import { Slab } from '../page-header';
import { useTodo } from '../projects/home-panels';
import { useCan } from '../session';
import { Button } from '../ui/button';
import { Title } from '../ui/title';

/** What the big board of Home shows: only numbers that are on this page too. */
function useHomeScene(d: ProjectListing | undefined) {
  const trend = useQuery({
    queryKey: ['fieldwork', 'trend'],
    queryFn: () => api<{ timezone: string; days: TrendDay[] }>('/fieldwork/trend'),
    enabled: useCan('projects.read') && !!d?.items.length,
  });
  const days = trend.data?.days ?? [];
  const top = Math.max(0, ...days.map((x) => x.completes));
  const live = d?.items.filter((p) => p.lifecycle === 'live').length ?? 0;
  const done = d?.totals.vendorCompletes ?? 0;
  const shots: Shot[] = [{ map: true, say: 'Find people for a survey, anywhere in the world.' }];
  if (done) shots.push({ text: fmtN(done), say: 'Completes so far.' });
  if (top) shots.push({ bars: days.map((x) => x.completes / top), say: 'Completes on each of the last 14 days.' });
  if (live) shots.push({ text: String(live), say: live === 1 ? 'Project live now.' : 'Projects live now.' });
  useScene(d ? shots : null);
}

/** Where things stand in one sentence. The work itself is right below it. */
export function HomeHero({ name, data }: { name: string; data: ProjectListing | undefined }) {
  useHomeScene(data);
  const todo = useTodo(data?.items ?? []);
  const live = data?.items.filter((p) => p.lifecycle === 'live').length ?? 0;
  return (
    <section className="mb-7" aria-labelledby="home-title">
      <Slab />
      <p className="text-lg font-semibold text-muted">Hello {name}</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-80">
          <Title big id="home-title">
            {!data
              ? 'Your projects at a glance'
              : todo.length
                ? `${todo.length} ${todo.length === 1 ? 'project waits' : 'projects wait'} for you`
                : data.items.length
                  ? 'Nothing waits for you'
                  : 'Let us bring in your first project'}
          </Title>
          {data && !todo.length && (
            <p className="mt-3 max-w-xl text-lg text-muted">
              {live
                ? `${live} ${live === 1 ? 'project is' : 'projects are'} running by themselves.`
                : data.items.length
                  ? 'You will see it here as soon as something needs a decision.'
                  : 'Connect a source below and projects arrive by themselves.'}
            </p>
          )}
        </div>
        <Button asChild size="lg">
          <Link href="/projects">
            See all projects <ArrowRight />
          </Link>
        </Button>
      </div>
    </section>
  );
}
