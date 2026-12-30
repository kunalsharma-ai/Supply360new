'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';
import { MODULES, PAGE_TABS } from '@/lib/modules';
import { useSession } from '../session';

/** Links that look like tabs: each one is a page with its own address. */
export function LinkTabs({ label, tabs }: { label: string; tabs: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="mb-7 flex flex-wrap gap-x-7 border-b border-border">
      {tabs.map((t) => {
        const on = path === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? 'page' : undefined}
            className={cn(
              '-mb-px inline-flex h-11 items-center border-b-[3px] text-base transition-colors',
              on
                ? 'border-accent font-semibold text-accent'
                : 'border-transparent font-medium text-muted hover:border-border hover:text-text',
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** The tabs of the page that is open, when it shares its menu entry with others. */
export function PageTabs() {
  const path = usePathname();
  const { permissions } = useSession();
  const group = PAGE_TABS.find((g) => g.tabs.some((t) => t.href === path));
  if (!group) return null;
  const tabs = group.tabs.filter((t) => permissions.includes(MODULES.find((m) => m.href === t.href)!.permission));
  return tabs.length > 1 ? <LinkTabs label={group.label} tabs={tabs} /> : null;
}
