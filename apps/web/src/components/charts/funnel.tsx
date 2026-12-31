import type { LucideIcon } from 'lucide-react';
import { fmtN } from '@/lib/audience';

export interface FunnelStep {
  label: string;
  value: number;
  icon: LucideIcon;
  hint?: string;
}

/**
 * The way from invited to complete. Every step is as wide as its share of the first one, and the share of the step
 * before is written between them, so the place where people are lost shows at once.
 */
export function StepFunnel({ steps, label }: { steps: FunnelStep[]; label: string }) {
  const top = Math.max(1, steps[0]?.value ?? 0);
  return (
    <ol aria-label={label} className="space-y-1">
      {steps.map((s, i) => {
        const before = steps[i - 1]?.value;
        const kept = before ? Math.round((s.value / before) * 100) : null;
        return (
          <li
            key={s.label}
            className="grid grid-cols-[2.5rem_minmax(0,1fr)_4.5rem] items-center gap-x-3.5 gap-y-0.5 py-1.5"
          >
            <span aria-hidden className="tile-m row-span-2 grid size-10 place-items-center rounded-xl">
              <s.icon className="size-4.5" />
            </span>
            <span className="text-sm font-semibold">
              {s.label}
              {kept != null && (
                <span className="block font-normal sm:ml-2 sm:inline text-muted tabular-nums">
                  {kept}% of {steps[i - 1]!.label.toLowerCase()}
                </span>
              )}
              {s.hint && <span className="ml-2 hidden font-normal text-muted sm:inline">{s.hint}</span>}
            </span>
            <span />
            <span aria-hidden className="h-3.5 overflow-hidden rounded-md bg-surface-3">
              <span
                className="grow-x block h-full rounded-md bg-gradient-to-r from-m1 to-m2"
                style={{ width: `${Math.min(100, (s.value / top) * 100)}%`, animationDelay: `${i * 90}ms` }}
              />
            </span>
            <span className="font-display text-right text-xl leading-none font-bold tabular-nums">{fmtN(s.value)}</span>
          </li>
        );
      })}
    </ol>
  );
}
