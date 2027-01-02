'use client';
import { Bot, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Scene } from '../dots/scene';
import { useLook } from '../providers';
import { Tooltip } from '../ui/tooltip';
import { Logo } from './logo';
import { MenuList, Pins } from './menu-list';

/** The coloured side of every page: the logo, the board of dots that shows what the page is about, and the menu. */
export function Panel({
  small,
  onToggle,
  onCopilot,
}: {
  small: boolean;
  onToggle: () => void;
  /** Left out for people who may not use it. */
  onCopilot?: () => void;
}) {
  const { look } = useLook();
  const tool =
    'inline-flex h-10 items-center gap-2 rounded-full border border-border px-3.5 text-sm font-semibold transition-colors hover:border-accent hover:text-accent [&_svg]:size-4.5';
  return (
    <aside
      aria-label="Main navigation"
      className={cn(
        'panel sticky top-0 hidden h-screen flex-col overflow-hidden lg:flex',
        small ? 'items-center px-2 py-5' : 'px-6 py-6 2xl:px-8',
      )}
    >
      <Link href="/dashboard" aria-label="Samp360 DIY, go to Home" className="w-fit shrink-0 rounded-lg">
        <Logo compact={small} onDark={look.menu !== 'light' || !!look.menuColour} />
      </Link>
      {!small && <Scene className="my-5 min-h-0 w-full flex-1" />}
      <nav
        aria-label="Sections"
        className={cn('shrink-0', small ? 'mt-6 flex-1 overflow-y-auto' : 'mt-3 border-t border-border pt-3')}
      >
        <MenuList small={small} />
        {!small && <Pins />}
      </nav>
      <div className={cn('mt-4 flex shrink-0 gap-2', small && 'flex-col')}>
        {onCopilot && (
          <Tooltip label="Ask Copilot" side="right" off={!small}>
            <button
              onClick={onCopilot}
              className={cn(tool, small && 'w-10 justify-center px-0')}
              aria-label="Open Copilot"
            >
              <Bot /> {!small && 'Copilot'}
            </button>
          </Tooltip>
        )}
        <Tooltip label={small ? 'Open the menu' : 'Make the menu small'} side="right">
          <button
            onClick={onToggle}
            className={cn(tool, 'w-10 justify-center px-0')}
            aria-label={small ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {small ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </Tooltip>
      </div>
    </aside>
  );
}
