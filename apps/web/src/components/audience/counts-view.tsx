'use client';
import { CATEGORY_LABELS, PANEL_LABELS, type AudienceCategory, type PanelCode } from '@s360/contracts';
import { Users } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useFunMotion } from '@/components/fun/use-fun-motion';
import { Badge } from '@/components/ui/badge';
import { fmtN, type Counts } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { countryName, fmtTime } from '@/lib/ingestion';
import { CATEGORY_LOOK, PANEL_LOOK } from './looks';

const PLAIN_BAR = 'from-sky-500 to-indigo-600';

function Breakdown({
  title,
  rows,
  label,
  tint = () => PLAIN_BAR,
}: {
  title: string;
  rows: Counts['byPanel'];
  label: (k: string) => string;
  tint?: (k: string) => string | undefined;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {!rows.length ? (
        <p className="text-sm text-muted">Nobody</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.key}>
              <p className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate">{label(r.key)}</span>
                <span className="font-semibold tabular-nums">
                  {r.suppressed ? (
                    <span className="text-xs font-normal text-muted">too few to show</span>
                  ) : (
                    fmtN(r.value)
                  )}
                </span>
              </p>
              <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                <span
                  className={cn('block h-full rounded-full bg-gradient-to-r', tint(r.key) ?? PLAIN_BAR)}
                  style={{ width: `${((r.value ?? 0) / max) * 100}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Unique people is the number to plan with. Memberships count a person once per panel, so they are larger. */
export function CountsView({ counts }: { counts: Counts }) {
  const overlap = counts.panelMemberships - counts.uniquePeople;
  const smooth = useFunMotion();
  const total = useRef<HTMLDivElement>(null);
  // The total sits under the form; bring it into view when an answer arrives.
  useEffect(() => {
    total.current?.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counts]);
  return (
    <div className="@container space-y-4">
      <div
        ref={total}
        className="flex scroll-my-6 flex-wrap items-center gap-x-8 gap-y-4 rounded-2xl bg-accent p-5 text-accent-contrast"
      >
        <span aria-hidden className="grid size-14 place-items-center rounded-2xl bg-white/20">
          <Users className="size-7" />
        </span>
        <div>
          <p className="text-sm font-medium">People you can reach</p>
          <p className="text-4xl leading-tight font-extrabold tabular-nums" data-testid="unique-people">
            {fmtN(counts.uniquePeople)}
          </p>
        </div>
        {overlap > 0 && (
          <p className="max-w-md text-sm">
            Each person is counted once. {fmtN(overlap)} extra memberships belong to people who are in more than one
            panel, so the panel split adds up to {fmtN(counts.panelMemberships)}.
          </p>
        )}
      </div>
      <div className="grid gap-4 @2xl:grid-cols-3">
        <Breakdown
          title="By panel"
          rows={counts.byPanel}
          label={(k) => PANEL_LABELS[k as PanelCode] ?? k}
          tint={(k) => PANEL_LOOK[k as PanelCode]?.tint}
        />
        <Breakdown
          title={counts.byCountry.length > 6 ? 'Top 6 countries' : 'By country'}
          rows={counts.byCountry.slice(0, 6)}
          label={countryName}
        />
        <Breakdown
          title="By type of person"
          rows={counts.byCategory}
          label={(k) => CATEGORY_LABELS[k as AudienceCategory] ?? k}
          tint={(k) => CATEGORY_LOOK[k as AudienceCategory]?.tint}
        />
      </div>
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {counts.dataMode === 'demo' ? <Badge tone="demo">DEMO population</Badge> : <Badge tone="accent">LIVE</Badge>}
        Groups under {counts.minimumCellSize} people are not shown. Panels last synced{' '}
        {fmtTime(counts.freshestSourceSyncAt)}.
      </p>
    </div>
  );
}
