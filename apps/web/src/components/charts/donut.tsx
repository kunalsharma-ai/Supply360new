'use client';
import Link from 'next/link';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { CountUp } from '../fun/count-up';

export interface Slice {
  key: string;
  label: string;
  value: number;
  colour: string;
  href: string;
}
const R = 58;
const C = 2 * Math.PI * R;

/** Parts of a whole. The list beside it carries the names, the numbers and the links, so colour is never alone. */
export function Donut({ slices, total, unit }: { slices: Slice[]; total: number; unit: string }) {
  const [on, setOn] = useState<string | null>(null);
  const parts = slices.filter((s) => s.value > 0);
  const gap = parts.length > 1 ? 3 : 0;
  let from = 0;
  const big = parts.find((s) => s.key === on);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-4">
      <div className="relative size-44 shrink-0">
        <svg viewBox="0 0 160 160" className="size-full -rotate-90" aria-hidden>
          <circle cx="80" cy="80" r={R} fill="none" stroke="var(--surface-3)" strokeWidth="18" />
          <g className="donut-in">
            {parts.map((s) => {
              const len = (s.value / total) * C;
              const el = (
                <circle
                  key={s.key}
                  cx="80"
                  cy="80"
                  r={R}
                  fill="none"
                  stroke={s.colour}
                  strokeWidth={on === s.key ? 24 : 18}
                  strokeDasharray={`${Math.max(1, len - gap)} ${C}`}
                  strokeDashoffset={-from}
                  opacity={on && on !== s.key ? 0.45 : 1}
                  className="transition-[stroke-width,opacity] duration-200"
                  onPointerEnter={() => setOn(s.key)}
                  onPointerLeave={() => setOn(null)}
                />
              );
              from += len;
              return el;
            })}
          </g>
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <span className="font-display text-4xl leading-none font-extrabold">
            {big ? big.value : <CountUp value={total} />}
          </span>
          <span className="mt-1 text-sm text-muted">{big ? big.label : unit}</span>
        </div>
      </div>
      <ul className="min-w-44 flex-1 space-y-0.5">
        {slices.map((s) => (
          <li key={s.key} onPointerEnter={() => setOn(s.key)} onPointerLeave={() => setOn(null)}>
            <Link
              href={s.href}
              className={cn(
                'flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm hover:bg-surface-2',
                !s.value && 'text-muted',
              )}
            >
              <span aria-hidden className="size-3 rounded-[4px]" style={{ background: s.colour }} />
              {s.label}
              <span className="ml-auto font-semibold tabular-nums">{s.value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
