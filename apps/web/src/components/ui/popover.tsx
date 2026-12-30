'use client';
import { Popover as P } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const PopoverTrigger = P.Trigger;

/** Modal, so its list also scrolls when the popover is opened from inside a dialog. */
export function Popover(p: ComponentProps<typeof P.Root>) {
  return <P.Root modal {...p} />;
}
/** A small window over the page: it never pushes the content below it. Give it an `aria-label`. */
export function PopoverContent({ className, ...p }: ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        align="start"
        sideOffset={8}
        collisionPadding={16}
        className={cn(
          'z-50 flex max-h-[min(var(--radix-popover-content-available-height),26rem)] w-[min(92vw,34rem)] flex-col rounded-2xl border border-border bg-surface shadow-2xl focus-visible:outline-none',
          className,
        )}
        {...p}
      />
    </P.Portal>
  );
}
