import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

const badge = cva('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', {
  variants: {
    tone: {
      neutral: 'bg-surface-3 text-muted',
      accent: 'bg-accent/15 text-accent',
      success: 'bg-success/15 text-success',
      warning: 'bg-amber-400/20 text-warning',
      danger: 'bg-danger/15 text-danger',
      demo: 'bg-amber-400/20 text-warning ring-1 ring-amber-500/50',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

/** Written like a sentence: a value such as "sent" gets its capital here. */
export function Badge({
  className,
  tone,
  children,
  ...p
}: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) {
  return (
    <span className={cn(badge({ tone }), className)} {...p}>
      {typeof children === 'string' ? children.charAt(0).toUpperCase() + children.slice(1) : children}
    </span>
  );
}
