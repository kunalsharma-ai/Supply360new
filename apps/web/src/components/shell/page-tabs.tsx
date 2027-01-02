'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { mayOpen, moduleForPath, PAGE_TABS, pagesUnder } from '@/lib/modules';
import { usePrices } from '../prices/use-prices';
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
  return (
    <nav aria-label={label} className={cn('mb-6 flex max-w-full flex-wrap gap-1.5', className)}>
      {tabs.map((t) => {
        const on = (current ?? path) === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? 'page' : undefined}
            className={cn(
              'tab-link relative inline-flex h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition-colors',
              on ? 'text-white' : 'bg-surface text-muted hover:text-text',
            )}
          >
            <span className="relative">{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** The other pages of the section that is open, in one line: the few of a group, or everything under Settings. */
export function PageTabs() {
  const path = usePathname();
  const me = useSession();
  const box = useRef<HTMLDivElement>(null);
  const mod = moduleForPath(path);
  const pages =
    mod && mod.href === path && path !== '/settings' && mod.under !== 'topbar' ? pagesUnder(mod.under ?? mod.key) : [];
  // Nobody could answer while the Console is off, so the page is offered only while it is on.
  const prices = usePrices(pages.some((m) => m.key === 'prices'));
  const open = pages.filter((m) => mayOpen(m, me) && (m.key !== 'prices' || m.href === path || prices.data?.open));
  // Settings has more pages than fit beside each other: the open one is brought into view.
  useEffect(() => {
    const el = box.current;
    const here = el?.querySelector<HTMLElement>('[aria-current]');
    if (el && here) el.scrollLeft = here.offsetLeft - (el.clientWidth - here.offsetWidth) / 2;
  }, [path]);
  if (open.length < 2) return null;
  const group = PAGE_TABS.find((g) => g.tabs.some((t) => t.href === path));
  return (
    <div ref={box} className="strip relative mb-6 overflow-x-auto">
      <LinkTabs
        label={group?.label ?? 'Settings'}
        tabs={open.map((m) => ({
          href: m.href,
          label: group?.tabs.find((t) => t.href === m.href)?.label ?? m.name,
        }))}
        className={cn(
          'mb-0',
          group ? 'max-sm:w-max max-sm:max-w-none max-sm:flex-nowrap' : 'w-max max-w-none flex-nowrap',
        )}
      />
    </div>
  );
}
