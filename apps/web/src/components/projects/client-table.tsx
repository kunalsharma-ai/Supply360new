'use client';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { clientHref, fmtDate, groupCounts, GROUPS, type ClientSummary, type Group } from '@/lib/ingestion';
import { ClientLogo, LOOK, NO_CLIENT, Progress, ROW_LINK, TH } from './parts';

const COLUMNS = GROUPS.filter((g) => g.key !== 'closed');

/** Every client, one per row: how many projects are in each state and how far they are. The row opens the client. */
export function ClientTable({ clients, group }: { clients: ClientSummary[]; group: Group | '' }) {
  return (
    <div className="@container">
      <table className="w-full table-fixed text-left text-sm">
        <thead className="border-b border-border">
          <tr>
            <th className={cn(TH, 'pl-5')}>Client</th>
            {COLUMNS.map((g) => (
              <th key={g.key} className={cn(TH, 'hidden w-26 text-center @3xl:table-cell')}>
                {g.label}
              </th>
            ))}
            <th className={cn(TH, 'hidden w-48 @lg:table-cell')}>Completes</th>
            <th className={cn(TH, 'hidden w-32 @5xl:table-cell')}>Next to end</th>
            <th className={cn(TH, 'w-14')}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {clients.map((c) => {
            const n = groupCounts(c.counts);
            const name = c.name ?? NO_CLIENT;
            return (
              <tr
                key={c.name ?? ''}
                data-testid="client-row"
                className="group relative transition-colors hover:bg-surface-2"
              >
                <td className="py-4 pr-3 pl-5">
                  <div className="flex items-center gap-4">
                    <ClientLogo name={c.name} logo={c.logo} />
                    <div className="min-w-0">
                      <Link
                        href={clientHref(c.name, group)}
                        className={cn('line-clamp-2 text-base leading-snug font-semibold break-words', ROW_LINK)}
                      >
                        {name}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted">
                        {n['']} project{n[''] === 1 ? '' : 's'}
                        <span className="@3xl:hidden">
                          {COLUMNS.filter((g) => n[g.key]).map((g) => ` · ${n[g.key]} ${g.label.toLowerCase()}`)}
                        </span>
                      </p>
                    </div>
                  </div>
                </td>
                {COLUMNS.map((g) => (
                  <td key={g.key} className="hidden px-3 py-4 text-center @3xl:table-cell">
                    {n[g.key] ? (
                      <Link
                        href={clientHref(c.name, g.key)}
                        aria-label={`${name}: ${n[g.key]} ${g.label.toLowerCase()}`}
                        className={cn(
                          'relative z-10 inline-grid h-8 min-w-10 place-items-center rounded-full px-3 text-sm font-bold tabular-nums hover:outline-2 hover:outline-current',
                          LOOK[g.key].pill,
                        )}
                      >
                        {n[g.key]}
                      </Link>
                    ) : (
                      <span className="text-muted">0</span>
                    )}
                  </td>
                ))}
                <td className="hidden px-3 py-4 @lg:table-cell">
                  <Progress done={c.vendorCompletes} target={c.vendorTarget} />
                </td>
                <td className="hidden px-3 py-4 text-muted tabular-nums @5xl:table-cell">{fmtDate(c.nextEndAt)}</td>
                <td className="py-4 pr-4 pl-1">
                  <ChevronRight
                    aria-hidden
                    className="ml-auto size-5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
