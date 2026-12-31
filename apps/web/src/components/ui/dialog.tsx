'use client';
import { X } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  size = 'md',
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** `lg` for forms that also show results. */
  size?: 'md' | 'lg';
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fade-in fixed inset-0 z-50 bg-[#050816]/65" />
        <D.Content
          className={cn(
            'fixed top-1/2 left-1/2 z-50 -translate-x-1/2 -translate-y-1/2 dialog-in max-h-[94dvh] overflow-x-hidden overflow-y-auto rounded-[1.75rem] bg-surface p-6 shadow-lift',
            size === 'lg' ? 'w-[min(94vw,960px)]' : 'w-[min(92vw,520px)]',
          )}
        >
          {/* The window opens with its name on the colour of the section. */}
          <div className="panel -mx-6 -mt-6 mb-5 flex items-start justify-between gap-4 px-6 py-5">
            <div>
              <D.Title className="text-2xl leading-tight font-extrabold">{title}</D.Title>
              {description ? (
                <D.Description className="mt-1.5 text-sm text-pretty text-text">{description}</D.Description>
              ) : (
                <D.Description className="sr-only">{title}</D.Description>
              )}
            </div>
            <D.Close
              aria-label="Close"
              className="grid size-10 shrink-0 place-items-center rounded-full border border-border hover:border-accent hover:text-accent"
            >
              <X className="size-4" />
            </D.Close>
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
