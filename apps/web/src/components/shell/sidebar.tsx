'use client';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MENU, moduleForPath } from '@/lib/modules';
import { cn } from '@/lib/cn';
import { useSession } from '../session';
import { ModuleIcon } from './icons';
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
        'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 md:flex',
        collapsed ? 'w-16' : 'w-64',
      )}
    >
      <div className="flex h-14 items-center gap-2 border-b border-border px-3">
        <Logo compact={collapsed} />
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        <ul className="space-y-1">
          {visible.map((m) => {
            const on = active?.key === m.key || active?.under === m.key;
            return (
              <li key={m.key}>
                <Link
                  href={m.href}
                  title={collapsed ? m.name : undefined}
                  aria-current={on ? 'page' : undefined}
                  className={cn(
                    'group flex items-center gap-2.5 rounded-md px-2 py-2 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-text',
                    on && 'bg-accent/12 text-text ring-1 ring-accent/25',
                  )}
                >
                  <ModuleIcon
                    k={m.key}
                    className={cn('size-4 shrink-0', on ? 'text-accent' : 'text-muted group-hover:text-text')}
                  />
                  {!collapsed && <span className="flex-1 truncate">{m.name}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <button
        onClick={onToggle}
        className="flex h-11 items-center gap-2 border-t border-border px-4 text-xs text-muted hover:text-text"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
        {!collapsed && 'Collapse'}
        {!collapsed && <kbd className="ml-auto rounded border border-border px-1 font-mono text-[10px]">[</kbd>}
      </button>
    </aside>
  );
}
