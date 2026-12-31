import { cn } from '@/lib/cn';
import { statusLabel, statusTone, type Tone } from '@/lib/status';

const LOOK: Record<Tone, string> = {
  neutral: 'bg-surface-3 text-muted',
  accent: 'bg-accent/12 text-accent',
  success: 'bg-success/12 text-success',
  warning: 'bg-warning/12 text-warning',
  danger: 'bg-danger/12 text-danger',
};

/** The state of anything, always with a dot and a word: the colour alone never says it. */
export function Status({
  value,
  label,
  tone,
  count,
  className,
}: {
  value: string;
  label?: string;
  tone?: Tone;
  count?: number | string;
  className?: string;
}) {
  const t = tone ?? statusTone(value);
  return (
    <span
      data-tone={t}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-none font-semibold whitespace-nowrap',
        LOOK[t],
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-1.5 shrink-0 rounded-full bg-current',
          (value === 'live' || value === 'sending') && 'pulse',
        )}
      />
      {label ?? statusLabel(value)}
      {count != null && <span className="tabular-nums">{count}</span>}
    </span>
  );
}
