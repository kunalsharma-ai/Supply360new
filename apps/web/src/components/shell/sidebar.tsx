'use client';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MENU, moduleForPath } from '@/lib/modules';
import { cn } from '@/lib/cn';
import { useSession } from '../session';
import { ModuleTile } from './icons';
import { Logo } from './logo';

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const path = usePathname();
  const { permissions } = useSession();
  const active = moduleForPath(path);
  const visible = MENU.filter((m) => permissions.includes(m.permission));
  return (
    <aside
      aria-label="Main navigation"
      className={cn(
        'shell-nav sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 md:flex',
        collapsed ? 'w-[4.5rem]' : 'w-64',
      )}
    >
      <div className="flex h-[4.5rem] items-center gap-2 px-5">
        <Logo compact={collapsed} />
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-2">
        <ul className="space-y-1.5">
          {visible.map((m) => {
            const on = active?.key === m.key || active?.under === m.key;
            return (
              <li key={m.key}>
                <Link
                  href={m.href}
                  title={collapsed ? m.name : undefined}
                  aria-current={on ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-2 py-2 text-base font-medium text-muted transition-colors hover:bg-surface-2 hover:text-text',
                    on && 'bg-accent/12 font-semibold text-text',
                  )}
                >
                  <ModuleTile k={m.key} />
                  {!collapsed && <span className="flex-1 truncate">{m.name}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <button
        onClick={onToggle}
        className="flex h-12 items-center gap-2 border-t border-border px-5 text-sm text-muted hover:text-text"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
        {!collapsed && 'Collapse'}
      </button>
    </aside>
  );
}
