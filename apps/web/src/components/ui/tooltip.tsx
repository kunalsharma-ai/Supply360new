'use client';
import { Tooltip as T } from 'radix-ui';
import type { ReactNode } from 'react';

/** Names a control that shows only a picture. The control keeps its own accessible name. */
export function Tooltip({
  label,
  side = 'bottom',
  off,
  children,
}: {
  label: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** For a control that shows its name already. */
  off?: boolean;
  children: ReactNode;
}) {
  if (off) return children;
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={8}
          collisionPadding={8}
          className="pop-in pointer-events-none z-[60] rounded-lg bg-[#141b3d] px-2.5 py-1.5 text-xs font-semibold text-white shadow-lift ring-1 ring-white/15"
        >
          {label}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
export const TooltipProvider = ({ children }: { children: ReactNode }) => (
  <T.Provider delayDuration={350} skipDelayDuration={200}>
    {children}
  </T.Provider>
);
