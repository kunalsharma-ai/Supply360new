'use client';
import type { TrendDay } from '@s360/contracts';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { fmtN } from '@/lib/ingestion';

const SERIES = [
  { key: 'invited', label: 'Invited', colour: 'var(--chart-1)' },
  { key: 'started', label: 'Started', colour: 'var(--chart-2)' },
  { key: 'completes', label: 'Completes', colour: 'var(--chart-3)' },
] as const;
type Key = (typeof SERIES)[number]['key'];
const H = 250;
const PAD = { l: 44, r: 14, t: 14, b: 30 };
const dayOf = (d: string, long = false) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: long ? 'long' : 'short',
    timeZone: 'UTC',
  });
/** Round steps for the axis: 1, 2 or 5 times a power of ten, whole numbers only. */
export function axis(max: number): number[] {
  const raw = Math.max(1, max) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(
    1,
    [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)!,
  );
  return Array.from({ length: Math.ceil(Math.max(1, max) / step) + 1 }, (_, i) => i * step);
}

/** Invitations, starts and completes per day on one scale. Point at a day, or use the arrow keys, to read it. */
export function TrendChart({ days }: { days: TrendDay[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const [off, setOff] = useState<Key[]>([]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shown = SERIES.filter((s) => !off.includes(s.key));
  const ticks = axis(Math.max(0, ...days.flatMap((d) => shown.map((s) => d[s.key]))));
  const top = ticks.at(-1)!;
  const x = (i: number) => PAD.l + (i * (w - PAD.l - PAD.r)) / Math.max(1, days.length - 1);
  const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
  const every = w < 480 ? 4 : w < 760 ? 2 : 1;
  const point = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const i = Math.round(((clientX - r.left - PAD.l) / (w - PAD.l - PAD.r)) * (days.length - 1));
    setAt(Math.max(0, Math.min(days.length - 1, i)));
  };
  const here = at === null ? null : days[at];
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Lines shown">
        {SERIES.map((s) => {
          const on = !off.includes(s.key);
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              onClick={() => setOff(on ? (off.length < 2 ? [...off, s.key] : off) : off.filter((k) => k !== s.key))}
              className={cn(
                'inline-flex h-9 items-center gap-2 rounded-full border border-border px-3 text-sm font-medium transition-colors hover:bg-surface-2',
                on ? 'bg-surface text-text' : 'text-muted line-through',
              )}
            >
              <span
                aria-hidden
                className="h-1 w-4 rounded-full"
                style={{ background: on ? s.colour : 'var(--surface-3)' }}
              />
              {s.label}
            </button>
          );
        })}
      </div>
      <div
        ref={box}
        className="relative overflow-x-clip"
        style={{ height: H }}
        onPointerMove={(e) => point(e.clientX)}
        onPointerDown={(e) => point(e.clientX)}
        onPointerLeave={() => setAt(null)}
      >
        {w > 0 && (
          <svg
            width={w}
            height={H}
            role="img"
            tabIndex={0}
            aria-label="Invitations, starts and completes on each of the last 14 days. Use the arrow keys to read each day."
            onBlur={() => setAt(null)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              setAt((i) =>
                Math.max(0, Math.min(days.length - 1, (i ?? days.length) + (e.key === 'ArrowLeft' ? -1 : 1))),
              );
            }}
            className="rounded-lg"
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.l} x2={w - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
                <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" fontSize={12} fill="var(--text-muted)">
                  {fmtN(t)}
                </text>
              </g>
            ))}
            {days.map((d, i) =>
              (days.length - 1 - i) % every ? null : (
                <text
                  key={d.day}
                  x={x(i)}
                  y={H - 8}
                  textAnchor={i === days.length - 1 ? 'end' : 'middle'}
                  fontSize={12}
                  fill="var(--text-muted)"
                >
                  {dayOf(d.day)}
                </text>
              ),
            )}
            {at !== null && (
              <line x1={x(at)} x2={x(at)} y1={PAD.t} y2={H - PAD.b} stroke="var(--text-muted)" strokeWidth={1} />
            )}
            <g key={off.join()} className="chart-in">
              {shown.map((s) => {
                const line = days.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d[s.key])}`).join('');
                return (
                  <g key={s.key}>
                    <path d={`${line}L${x(days.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={s.colour} opacity={0.1} />
                    <path
                      d={line}
                      fill="none"
                      stroke={s.colour}
                      strokeWidth={2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}
            </g>
            {here &&
              shown.map((s) => (
                <circle
                  key={s.key}
                  cx={x(at!)}
                  cy={y(here[s.key])}
                  r={5}
                  fill={s.colour}
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              ))}
          </svg>
        )}
        {here && (
          <div
            role="status"
            className="floating pointer-events-none absolute top-2 z-10 w-44 rounded-xl p-3 text-sm"
            style={{ left: x(at!) > w / 2 ? x(at!) - 176 - 12 : x(at!) + 12 }}
          >
            <p className="mb-1.5 font-semibold">{dayOf(here.day, true)}</p>
            {shown.map((s) => (
              <p key={s.key} className="flex items-center gap-2">
                <span aria-hidden className="h-1 w-3 rounded-full" style={{ background: s.colour }} />
                <span className="text-muted">{s.label}</span>
                <span className="ml-auto font-semibold tabular-nums">{fmtN(here[s.key])}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function TrendTable({ days }: { days: TrendDay[] }) {
  return (
    <div
      className="max-h-72 overflow-y-auto rounded-xl border border-border"
      tabIndex={0}
      role="region"
      aria-label="The same numbers as a table"
    >
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface-2 text-left">
          <tr>
            <th className="px-3 py-2 font-medium text-muted">Day</th>
            {SERIES.map((s) => (
              <th key={s.key} className="px-3 py-2 text-right font-medium text-muted">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {[...days].reverse().map((d) => (
            <tr key={d.day}>
              <td className="px-3 py-2">{dayOf(d.day)}</td>
              {SERIES.map((s) => (
                <td key={s.key} className="px-3 py-2 text-right tabular-nums">
                  {fmtN(d[s.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
