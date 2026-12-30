'use client';
import { supplyCode } from '@s360/contracts';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { countryName, fmtDate, fmtRange, nextStep, plain, type ProjectSummary } from '@/lib/ingestion';
import { TopicTile } from './topic-tile';
import { Progress, ROW_LINK, RowAction, StatusPill, TH } from './parts';

const STEP = { launch: 'Launch', resume: 'Resume', open: 'Open' } as const;

/**
 * Projects, one per row; the whole row opens the project. Column widths are fixed and columns leave as the space gets
 * narrower, so a long name wraps in its own column and never runs into the next one.
 */
export function ProjectTable({ items }: { items: ProjectSummary[] }) {
  return (
    <div className="@container">
      <table className="w-full table-fixed text-left text-sm">
        <thead className="border-b border-border">
          <tr>
            <th className={cn(TH, 'pl-5')}>Project</th>
            <th className={cn(TH, 'hidden w-44 @3xl:table-cell')}>Who and where</th>
            <th className={cn(TH, 'hidden w-36 @6xl:table-cell')}>Survey</th>
            <th className={cn(TH, 'hidden w-40 @xl:table-cell')}>Completes</th>
            <th className={cn(TH, 'hidden w-32 @4xl:table-cell')}>Ends</th>
            <th className={cn(TH, 'w-36')}>Status</th>
            <th className={cn(TH, 'hidden w-32 pr-5 @2xl:table-cell')}>
              <span className="sr-only">Next step</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((p) => {
            const step = nextStep(p);
            const who = p.targetGroups?.length ? p.targetGroups.join(', ') : plain(p.category);
            const where = (p.markets ?? []).map(countryName).join(', ');
            return (
              <tr key={p.id} data-testid="project-row" className="relative transition-colors hover:bg-surface-2">
                <td className="py-4 pr-3 pl-5">
                  <div className="flex items-center gap-3">
                    <TopicTile name={p.name} className="hidden @md:grid" />
                    <div className="min-w-0">
                      <Link
                        href={`/projects/${p.id}`}
                        className={cn('line-clamp-2 text-base leading-snug font-semibold break-words', ROW_LINK)}
                      >
                        {p.name}
                      </Link>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        <span className="font-mono">{supplyCode(p.projectCode)}</span>
                      </p>
                    </div>
                  </div>
                </td>
                <td className="hidden px-3 py-4 @3xl:table-cell">
                  <p className="truncate" title={who}>
                    {who}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted" title={where}>
                    {where || '—'}
                  </p>
                </td>
                <td className="hidden px-3 py-4 text-sm text-muted tabular-nums @6xl:table-cell">
                  {fmtRange(p.loiMinutes, ' min')}
                  <br />
                  {fmtRange(p.irPercent, '%')} qualify
                </td>
                <td className="hidden px-3 py-4 @xl:table-cell">
                  <Progress done={p.vendorCompletes ?? 0} target={p.vendorTarget ?? 0} />
                </td>
                <td className="hidden px-3 py-4 text-muted tabular-nums @4xl:table-cell">{fmtDate(p.fieldEndAt)}</td>
                <td className="px-3 py-4">
                  <StatusPill p={p} />
                </td>
                <td className="hidden py-4 pr-5 pl-3 text-right @2xl:table-cell">
                  <RowAction strong={step !== 'open'}>{STEP[step]}</RowAction>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
