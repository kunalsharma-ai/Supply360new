import * as Flags from 'country-flag-icons/react/3x2';
import type { ComponentType, SVGProps } from 'react';
import { cn } from '@/lib/cn';

const ALL = Flags as unknown as Record<string, ComponentType<SVGProps<SVGSVGElement> & { title?: string }>>;

/** A country's flag as a small picture (emoji flags don't show on Windows). Shows the code when there is no flag. */
export function Flag({ code, className }: { code: string; className?: string }) {
  const F = ALL[code.toUpperCase()];
  if (!F)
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
    <F
      aria-hidden
      className={cn('inline-block h-3.5 w-5 shrink-0 rounded-[3px] shadow-sm ring-1 ring-black/10', className)}
    />
  );
}
