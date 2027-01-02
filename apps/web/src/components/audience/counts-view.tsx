'use client';
import {
  CATEGORY_LABELS,
  DEVICE_LABELS,
  PANEL_LABELS,
  type AudienceCategory,
  type DeviceKind,
  type PanelCode,
} from '@s360/contracts';
import { Users } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useScene } from '../dots/scene';
import { useFunMotion } from '@/components/fun/use-fun-motion';
import { Badge } from '@/components/ui/badge';
import { fmtN, type Counts } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { countryName, fmtTime } from '@/lib/ingestion';
import { CATEGORY_LOOK, DEVICE_LOOK, PANEL_LOOK } from './looks';

const PLAIN_BAR = 'bg-indigo-600';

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
                  className={cn('block h-full rounded-full ', tint(r.key) ?? PLAIN_BAR)}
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
  useScene([{ text: fmtN(counts.uniquePeople), say: 'People you can reach.' }]);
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
        className="flex scroll-my-6 flex-wrap items-center gap-x-8 gap-y-4 rounded-3xl bg-(--panel) p-6 text-white sm:p-8"
      >
        <div>
          <p className="mb-2 text-lg font-bold">People you can reach</p>
          <p
            className="font-display text-6xl leading-none font-extrabold text-(--panel-hot) sm:text-7xl tabular-nums"
            data-testid="unique-people"
          >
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
        {counts.byCategory.length > 0 && (
          <Breakdown
            title="By type of person"
            rows={counts.byCategory}
            label={(k) => CATEGORY_LABELS[k as AudienceCategory] ?? k}
            tint={(k) => CATEGORY_LOOK[k as AudienceCategory]?.tint}
          />
        )}
        {counts.byDevice && (
          <Breakdown
            title="By device"
            rows={counts.byDevice}
            label={(k) => DEVICE_LABELS[k as DeviceKind] ?? k}
            tint={(k) => DEVICE_LOOK[k as DeviceKind]?.tint}
          />
        )}
        {counts.bySystem && (
          <Breakdown
            title="By operating system"
            rows={counts.bySystem}
            label={(k) => (k === 'unknown' ? 'Not known yet' : k)}
          />
        )}
      </div>
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {counts.dataMode === 'demo' ? <Badge tone="demo">DEMO population</Badge> : <Badge tone="accent">LIVE</Badge>}
        Groups under {counts.minimumCellSize} people are not shown. Panels last synced{' '}
        {fmtTime(counts.freshestSourceSyncAt)}.
      </p>
    </div>
  );
}
