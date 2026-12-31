'use client';
import { supplyCode, type TrendDay } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { ChartLine, Table2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { centreHref, fmtDate, groupCounts, GROUPS, type ProjectListing, type ProjectSummary } from '@/lib/ingestion';
import { Art } from '../art/art';
import { Donut } from '../charts/donut';
import { TrendChart, TrendTable } from '../charts/trend-chart';
import { Panel, Progress, ROW_LINK } from '../projects/parts';
import { TopicTile } from '../projects/topic-tile';
import { Button } from '../ui/button';
import { Block, ErrorState } from '../ui/states';

export function TrendPanel() {
  const [table, setTable] = useState(false);
  const q = useQuery({
    queryKey: ['fieldwork', 'trend'],
    queryFn: () => api<{ timezone: string; days: TrendDay[] }>('/fieldwork/trend'),
  });
  const quiet = q.data?.days.every((d) => !d.invited && !d.started && !d.completes);
  return (
    <Panel aria-labelledby="trend" className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="trend" className="text-lg font-bold tracking-tight">
          Last 14 days
        </h2>
        {q.data && !quiet && (
          <Button size="sm" onClick={() => setTable(!table)}>
            {table ? <ChartLine /> : <Table2 />} {table ? 'Show the chart' : 'Show as a table'}
          </Button>
        )}
      </div>
      {q.isLoading ? (
        <Block className="h-72" />
      ) : q.error || !q.data ? (
        <ErrorState error={q.error} />
      ) : quiet ? (
        <div className="flex min-h-56 flex-wrap items-center justify-center gap-x-6 gap-y-2 text-center sm:text-left">
          <Art name="reports" className="h-auto w-40" />
          <div className="max-w-xs">
            <p className="text-base font-semibold">No invitations in these days</p>
            <p className="mt-1 text-sm text-muted">
              Once a project sends, you see invitations, starts and completes per day here.
            </p>
          </div>
        </div>
      ) : table ? (
        <TrendTable days={q.data.days} />
      ) : (
        <TrendChart days={q.data.days} />
      )}
    </Panel>
  );
}

/** The state colours are those of the status pills, so a project looks the same everywhere. */
const COLOUR = { live: '#059669', new: '#2563eb', paused: '#d97706', hold: '#e11d48', closed: '#64748b' } as const;
export function StatesPanel({ d }: { d: ProjectListing }) {
  const n = groupCounts(d.counts);
  return (
    <Panel aria-labelledby="states" className="p-5">
      <h2 id="states" className="mb-4 text-lg font-bold tracking-tight">
        Projects by state
      </h2>
      <Donut
        total={n['']}
        unit={n[''] === 1 ? 'project' : 'projects'}
        slices={GROUPS.map((g) => ({
          key: g.key,
          label: g.label,
          value: n[g.key],
          colour: COLOUR[g.key],
          href: centreHref(g.key),
        }))}
      />
    </Panel>
  );
}

const DAY = 86_400_000;
const inDays = (iso: string, now = Date.now()) => {
  const n = Math.ceil((Date.parse(iso) - now) / DAY);
  return n < 0 ? 'End date has passed' : n === 0 ? 'Ends today' : `Ends in ${n} day${n === 1 ? '' : 's'}`;
};
/** Open projects on a line in time, the first to end on top, each with how far it is. */
export function TimelinePanel({ items }: { items: ProjectSummary[] }) {
  const list = items
    .filter((p) => p.fieldEndAt && p.lifecycle !== 'closed')
    .sort((a, b) => Date.parse(a.fieldEndAt!) - Date.parse(b.fieldEndAt!))
    .slice(0, 5);
  if (!list.length) return null;
  return (
    <Panel aria-labelledby="timeline" className="p-5">
      <h2 id="timeline" className="mb-4 text-lg font-bold tracking-tight">
        Coming up
      </h2>
      <ol>
        {list.map((p, i) => {
          const late = Date.parse(p.fieldEndAt!) < Date.now();
          return (
            <li key={p.id} className="relative flex gap-4 pb-5 last:pb-0">
              {i < list.length - 1 && (
                <span aria-hidden className="absolute top-11 bottom-0 left-[1.35rem] w-0.5 rounded bg-surface-3" />
              )}
              <TopicTile name={p.name} />
              <div className="relative min-w-0 flex-1 rounded-lg">
                <Link href={`/projects/${p.id}`} className={cn('block truncate text-base font-semibold', ROW_LINK)}>
                  {p.name}
                </Link>
                <p className="mb-1.5 text-sm text-muted">
                  <span className={cn('font-medium', late ? 'text-danger' : 'text-text')}>{inDays(p.fieldEndAt!)}</span>
                  , {fmtDate(p.fieldEndAt)}
                  <span className="hidden sm:inline">
                    {' '}
                    · <span className="font-mono text-xs">{supplyCode(p.projectCode)}</span>
                  </span>
                </p>
                <Progress done={p.vendorCompletes ?? 0} target={p.vendorTarget ?? 0} />
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
