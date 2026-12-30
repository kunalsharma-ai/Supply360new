import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

const button = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-[background-color,border-color,color,transform] active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-accent-contrast hover:bg-accent-strong shadow-glow',
        secondary: 'border border-border bg-surface text-text hover:border-accent/50 hover:bg-surface-2',
        /** The quieter of two buttons. It keeps its outline, so it never reads as plain text. */
        ghost: 'border border-border text-muted hover:text-text hover:bg-surface-2',
        danger: 'bg-danger/10 text-danger border border-danger/30 hover:bg-danger/20',
      },
      size: { sm: 'h-9 px-3.5', md: 'h-10 px-4', lg: 'h-12 px-6 text-base', icon: 'size-10 [&_svg]:size-5' },
    },
    compoundVariants: [{ variant: 'ghost', size: 'icon', className: 'border-transparent' }],
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof button> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const C = asChild ? Slot.Root : 'button';
  return <C className={cn(button({ variant, size }), className)} {...props} />;
}
