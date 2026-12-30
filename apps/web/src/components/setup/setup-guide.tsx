'use client';
import { SOURCE_NAMES, type SourceKind, type UserSummary } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import { Panel } from '@/components/projects/parts';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import type { AudienceConnection } from '@/lib/audience';
import { cn } from '@/lib/cn';
import type { Connection, ProjectSummary } from '@/lib/ingestion';

export const useSources = () =>
  useQuery({
    queryKey: ['sources'],
    queryFn: () => api<{ items: Connection[] }>('/sources'),
    enabled: useCan('integrations.read'),
  });
export const useMadp = () =>
  useQuery({
    queryKey: ['audience-connections'],
    queryFn: () => api<{ items: AudienceConnection[]; activeId: string | null }>('/audience/connections'),
    enabled: useCan('integrations.read'),
  });

/** 'demo' is a connection to labelled sample data: it works, but nothing real comes through it. */
type State = 'done' | 'demo' | 'todo';
const stateOf = (on: { mode: 'fixture' | 'live' }[]): State =>
  on.some((c) => c.mode === 'live') ? 'done' : on.length ? 'demo' : 'todo';

/** The one-time work before the first launch, in order. It leaves the page once everything is done. */
export function SetupGuide({ projects }: { projects: ProjectSummary[] | undefined }) {
  const canManage = useCan('integrations.manage');
  const canUsers = useCan('users.read');
  const sources = useSources();
  const madp = useMadp();
  const users = useQuery({
    queryKey: ['users'],
    queryFn: () => api<{ items: UserSummary[] }>('/users?limit=200'),
    enabled: canUsers,
  });
  if (!canManage || !sources.data || !madp.data || !projects || (canUsers && !users.data)) return null;
  const kinds = Object.keys(SOURCE_NAMES) as SourceKind[];
  const steps: { title: string; text: string; state: State; links: { href: string; label: string }[] }[] = [
    {
      title: 'Connect where projects come from',
      text: 'New projects then arrive here by themselves.',
      state: stateOf(sources.data.items.filter((c) => c.enabled)),
      links: kinds.map((k) => ({ href: `/integrations/${k}`, label: SOURCE_NAMES[k] })),
    },
    {
      title: 'Connect the people',
      text: 'MADP holds the panel members and sends the mails.',
      state: stateOf(madp.data.items.filter((c) => c.enabled)),
      links: [{ href: '/integrations/madp', label: 'MADP' }],
    },
    {
      title: 'Launch your first project',
      text: 'Open a project and press Launch.',
      state: projects.some((p) => p.lifecycle === 'live' || p.lifecycle === 'paused' || p.lifecycle === 'closed')
        ? 'done'
        : 'todo',
      links: [{ href: '/projects?state=new', label: 'Choose a project' }],
    },
    ...(users.data
      ? [
          {
            title: 'Add your team',
            text: 'Give each person their own sign-in.',
            state: users.data.items.length > 1 ? ('done' as const) : ('todo' as const),
            links: [{ href: '/users', label: 'Add people' }],
          },
        ]
      : []),
  ];
  const done = steps.filter((s) => s.state === 'done').length;
  if (done === steps.length) return null;
  const now = steps.findIndex((s) => s.state !== 'done');
  return (
    <Panel aria-labelledby="setup" data-testid="setup-guide" className="overflow-hidden">
      <div className="px-5 pt-5 pb-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id="setup" className="text-lg font-bold tracking-tight">
            Get set up
          </h2>
          <p className="text-sm font-semibold text-muted tabular-nums">
            {done} of {steps.length} done
          </p>
        </div>
        <div aria-hidden className="mt-3 flex gap-1.5">
          {steps.map((s) => (
            <span
              key={s.title}
              className={cn(
                'h-2 flex-1 rounded-full',
                s.state === 'done' ? 'bg-emerald-500' : s.state === 'demo' ? 'bg-amber-400' : 'bg-surface-3',
              )}
            />
          ))}
        </div>
      </div>
      <ol className="divide-y divide-border border-t border-border">
        {steps.map((s, i) => (
          <li key={s.title} className={cn('flex gap-3.5 px-5 py-4', i === now && 'bg-accent/5')}>
            <span
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold',
                s.state === 'done'
                  ? 'bg-emerald-700 text-white'
                  : i === now
                    ? 'bg-accent text-accent-contrast'
                    : 'border border-border text-muted',
              )}
            >
              {s.state === 'done' ? <Check className="size-4" aria-label="Done" /> : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
                {s.title}
                {s.state === 'demo' && <Badge tone="demo">Demo data only</Badge>}
              </p>
              <p className="mt-0.5 text-sm text-muted">{s.text}</p>
              {s.state !== 'done' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {s.links.map((l) => (
                    <Button key={l.href} asChild size="sm" variant={i === now ? 'primary' : 'secondary'}>
                      <Link href={l.href}>
                        {l.label} <ArrowRight />
                      </Link>
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
