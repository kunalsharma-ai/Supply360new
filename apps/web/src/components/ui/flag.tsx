import { hasFlag } from 'country-flag-icons';
import { cn } from '@/lib/cn';

/** A country's flag as a small picture (emoji flags don't show on Windows). Shows the code when there is no flag. */
export function Flag({ code, className }: { code: string; className?: string }) {
  const cc = code.toUpperCase();
  if (!hasFlag(cc))
    return (
      <span
        className={cn(
          'inline-grid h-3.5 w-5 place-items-center rounded-[3px] bg-surface-3 text-[8px] font-bold',
          className,
        )}
      >
        {code}
      </span>
    );
  return (
    <img
      src={`/flags/${cc}.svg`}
      alt=""
      width={20}
      height={14}
      loading="lazy"
      decoding="async"
      className={cn('inline-block h-3.5 w-5 shrink-0 rounded-[3px] shadow-sm ring-1 ring-black/10', className)}
    />
  );
}
