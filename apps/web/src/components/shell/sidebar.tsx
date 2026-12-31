'use client';
import { Bot, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Tooltip } from '../ui/tooltip';
import { MenuList } from './menu-list';

export function Sidebar({
  collapsed,
  onToggle,
  onCopilot,
}: {
  collapsed: boolean;
  onToggle: () => void;
  /** Left out for people who may not use it. */
  onCopilot?: () => void;
}) {
  const foot =
    'flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-text';
  return (
    <aside
      aria-label="Main navigation"
      className={cn(
        'shell-nav sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 flex-col overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:flex',
        collapsed ? 'w-[4.75rem]' : 'w-[17rem]',
      )}
    >
      <nav aria-label="Sections" className="flex-1 overflow-x-hidden overflow-y-auto px-2.5 pt-4 pb-2">
        <MenuList collapsed={collapsed} />
      </nav>
      <div className="space-y-1 border-t border-border p-2.5">
        {onCopilot && (
          <Tooltip label="Ask Copilot" side="right" off={!collapsed}>
            <button onClick={onCopilot} className={cn(foot, collapsed && 'justify-center')} aria-label="Open Copilot">
              <Bot className="size-5 shrink-0" />
              {!collapsed && 'Ask Copilot'}
            </button>
          </Tooltip>
        )}
        <button
          onClick={onToggle}
          className={cn(foot, collapsed && 'justify-center')}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronsRight className="size-5 shrink-0" /> : <ChevronsLeft className="size-5 shrink-0" />}
          {!collapsed && 'Make the menu small'}
        </button>
      </div>
    </aside>
  );
}
