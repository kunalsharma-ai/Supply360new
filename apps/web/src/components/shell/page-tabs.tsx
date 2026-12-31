'use client';
import { motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useId } from 'react';
import { cn } from '@/lib/cn';
import { mayOpen, MODULES, PAGE_TABS } from '@/lib/modules';
import { useFunMotion } from '../fun/use-fun-motion';
import { useSession } from '../session';

/** Links that look like tabs: each one is a page with its own address. */
export function LinkTabs({
  label,
  tabs,
  className,
  current,
}: {
  label: string;
  tabs: { href: string; label: string }[];
  className?: string;
  /** The address that is open, when the path alone does not tell. */
  current?: string;
}) {
  const path = usePathname();
  const id = useId();
  const move = useFunMotion();
  return (
    <nav
      aria-label={label}
      className={cn('card mb-6 flex w-fit max-w-full flex-wrap gap-1 rounded-2xl p-1.5', className)}
    >
      {tabs.map((t) => {
        const on = (current ?? path) === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? 'page' : undefined}
            className={cn(
              'relative inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold transition-colors',
              on ? 'text-white' : 'text-muted hover:bg-surface-2 hover:text-text',
            )}
          >
            {on && (
              <motion.span
                layoutId={move ? `tab-${id}` : undefined}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl [background-color:var(--hero-1)] [background-image:var(--hero)]"
              />
            )}
            <span className="relative">{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** The tabs of the page that is open. Beside an open menu they would repeat what it already lists. */
export function PageTabs() {
  const path = usePathname();
  const { permissions } = useSession();
  const group = PAGE_TABS.find((g) => g.tabs.some((t) => t.href === path));
  if (!group) return null;
  const tabs = group.tabs.filter((t) =>
    mayOpen(
      MODULES.find((m) => m.href === t.href)!,
      permissions,
    ),
  );
  return tabs.length > 1 ? (
    <LinkTabs label={group.label} tabs={tabs} className="group-data-[menu=open]/shell:md:hidden" />
  ) : null;
}
