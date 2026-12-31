'use client';
import type { LucideIcon } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface TabItem<K extends string> {
  key: K;
  label: string;
  icon?: LucideIcon;
  /** Shown after the name, such as a count. */
  extra?: ReactNode;
}

/** Tabs that change a part of the page. Tabs with an address of their own are LinkTabs. */
export function Tabs<K extends string>({
  label,
  items,
  value,
  onChange,
  className,
}: {
  label: string;
  items: TabItem<K>[];
  value: K;
  onChange: (k: K) => void;
  className?: string;
}) {
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const at = items.findIndex((t) => t.key === value);
    const to = (at + step + items.length) % items.length;
    onChange(items[to]!.key);
    (e.currentTarget.children[to] as HTMLElement).focus();
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={keys}
      className={cn('card mb-6 flex w-fit max-w-full flex-wrap gap-1 rounded-2xl p-1.5', className)}
    >
      {items.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={value === t.key}
          tabIndex={value === t.key ? 0 : -1}
          onClick={() => onChange(t.key)}
          className={cn(
            'tab-link relative inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold transition-colors',
            value === t.key ? 'text-white' : 'text-muted hover:bg-surface-2 hover:text-text',
          )}
        >
          <span className="relative inline-flex items-center gap-2">
            {t.icon && <t.icon className="size-4" aria-hidden />}
            {t.label}
            {t.extra}
          </span>
        </button>
      ))}
    </div>
  );
}
