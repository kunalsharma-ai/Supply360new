'use client';
import { axis } from '../charts/trend-chart';

const name = (m: string, month: 'short' | 'long') =>
  new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month, timeZone: 'UTC' });

/** One bar for each month, with its number above it. */
export function MonthBars({ months }: { months: { month: string; n: number }[] }) {
  const top = axis(Math.max(...months.map((m) => m.n))).at(-1)!;
  return (
    <ol className="flex h-52 items-stretch gap-1.5 sm:gap-2.5" aria-label="New workspaces for each month">
      {months.map((m) => (
        <li
          key={m.month}
          className="group flex min-w-0 flex-1 flex-col text-center"
          title={`${name(m.month, 'long')} ${m.month.slice(0, 4)}: ${m.n}`}
        >
          <span className="sr-only">
            {name(m.month, 'long')} {m.month.slice(0, 4)}: {m.n}
          </span>
          <span aria-hidden className="flex flex-1 flex-col justify-end border-b border-border">
            {m.n > 0 && <span className="mb-1 text-sm font-semibold tabular-nums">{m.n}</span>}
            <span
              className="mx-auto w-full max-w-9 rounded-t-[4px] bg-chart-1 transition-opacity group-hover:opacity-80"
              style={{ height: `${(m.n / top) * 82}%` }}
            />
          </span>
          <span aria-hidden className="mt-1.5 truncate text-xs text-muted">
            {name(m.month, 'short')}
          </span>
        </li>
      ))}
    </ol>
  );
}
