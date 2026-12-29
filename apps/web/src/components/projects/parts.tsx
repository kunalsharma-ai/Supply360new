'use client';
import { Search } from 'lucide-react';
import { useState, type HTMLAttributes } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import {
  clientInitials,
  clientTint,
  fmtN,
  groupOf,
  GROUPS,
  logoHref,
  type Group,
  type ProjectSummary,
} from '@/lib/ingestion';

export const NO_CLIENT = 'No client in SampTrek';

/** A calm surface for lists and dashboards: it does not lift on hover, because the rows inside are what you press. */
export function Panel({ className, ...p }: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn(
        'rounded-2xl border border-border bg-surface shadow-[0_1px_2px_rgb(29_20_66/0.05),0_16px_40px_-28px_rgb(76_29_149/0.35)]',
        className,
      )}
      {...p}
    />
  );
}

const LOGO_SIZE = {
  sm: 'size-8 rounded-[10px] text-[11px]',
  md: 'size-11 rounded-[13px] text-sm',
  lg: 'size-16 rounded-2xl text-xl',
} as const;

/** The client's logo from SampTrek, or its initials when there is none. The name is always written beside it. */
export function ClientLogo({
  name,
  logo,
  size = 'md',
}: {
  name: string | null;
  logo: string | null | undefined;
  size?: keyof typeof LOGO_SIZE;
}) {
  const src = logoHref(name, logo);
  const [broken, setBroken] = useState<string | null>(null);
  if (src && broken !== src)
    return (
      <span
        className={cn('grid shrink-0 place-items-center border border-border bg-white p-1', LOGO_SIZE[size])}
        data-testid="client-logo"
      >
        {/* A small private picture from our own API; the image optimiser has no session to fetch it with. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="size-full object-contain" onError={() => setBroken(src)} />
      </span>
    );
  return (
    <span
      aria-hidden
      className={cn(
        'grid shrink-0 place-items-center bg-gradient-to-br font-bold tracking-tight text-white',
        LOGO_SIZE[size],
        clientTint(name),
      )}
    >
      {clientInitials(name)}
    </span>
  );
}

export const LOOK: Record<Group, { dot: string; color: string; pill: string }> = {
  live: { dot: 'bg-emerald-500', color: '#10b981', pill: 'bg-emerald-500/12 text-success' },
  new: { dot: 'bg-violet-500', color: '#8b5cf6', pill: 'bg-violet-500/12 text-accent' },
  paused: { dot: 'bg-amber-500', color: '#f59e0b', pill: 'bg-amber-500/15 text-warning' },
  hold: { dot: 'bg-rose-500', color: '#f43f5e', pill: 'bg-rose-500/12 text-danger' },
  closed: { dot: 'bg-slate-400', color: '#94a3b8', pill: 'bg-surface-3 text-muted' },
};

export function StatusPill({ p }: { p: Pick<ProjectSummary, 'lifecycle'> }) {
  const g = groupOf(p.lifecycle);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
        LOOK[g.key].pill,
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', LOOK[g.key].dot)} />
      {g.label}
    </span>
  );
}

export function Progress({ done, target }: { done: number; target: number }) {
  if (!target) return <span className="text-xs text-muted">No target yet</span>;
  const pct = Math.min(100, Math.round((done / target) * 100));
  return (
    <div>
      <p className="flex items-baseline justify-between gap-2 text-xs text-muted tabular-nums">
        <span className="truncate">
          <span className="text-sm font-semibold text-text">{fmtN(done)}</span> of {fmtN(target)}
        </span>
        {pct}%
      </p>
      <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div
          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/** One row of states with their counts; pressing one shows only those. */
export function StatusTabs({
  value,
  counts,
  onChange,
}: {
  value: Group | '';
  counts: Record<Group | '', number> | undefined;
  onChange: (g: Group | '') => void;
}) {
  return (
    <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
      {([{ key: '', label: 'All' }, ...GROUPS] as const).map((g) => {
        const active = value === g.key;
        return (
          <button
            key={g.key || 'all'}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(g.key)}
            className={cn(
              'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors',
              active
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-border bg-surface text-muted hover:bg-surface-2 hover:text-text',
            )}
          >
            {g.key && <span aria-hidden className={cn('size-2 rounded-full', LOOK[g.key].dot)} />}
            {g.label}
            <span className="font-semibold tabular-nums">{counts ? counts[g.key] : '–'}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SearchBox({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <div className={cn('relative w-full max-w-sm', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <Input
        aria-label={label}
        placeholder={label}
        className="pl-9"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/** Looks like a small button inside a row whose link covers the whole row. */
export function RowAction({ children, strong }: { children: string; strong?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex h-8 items-center justify-center rounded-lg border px-3 text-xs font-semibold whitespace-nowrap',
        strong ? 'border-accent bg-accent/10 text-accent' : 'border-border bg-surface-2 text-text',
      )}
    >
      {children}
    </span>
  );
}
/** Makes a link cover its row. The row needs `relative`. */
export const ROW_LINK =
  'after:absolute after:inset-0 hover:text-accent focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring';
export const TH = 'px-3 py-3 text-xs font-medium text-muted';
