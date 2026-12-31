'use client';
import { useQuery } from '@tanstack/react-query';
import { Bell, BookOpen, CircleHelp, LifeBuoy, LogOut, Menu, Palette, Search, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DropdownMenu, Popover } from 'radix-ui';
import type { ReactNode } from 'react';
import { ROLE_LABELS } from '@s360/contracts';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ago } from '@/lib/ingestion';
import { moduleForPath } from '@/lib/modules';
import { Art } from '../art/art';
import { useSession } from '../session';
import { ModuleIcon } from './icons';
import { Logo } from './logo';

interface NotificationList {
  items: {
    id: string;
    title: string;
    body: string;
    severity: string;
    link: string | null;
    createdAt: string;
    readAt: string | null;
  }[];
  unread: number;
}

const round =
  'relative grid size-10 shrink-0 place-items-center rounded-xl text-muted transition-[background-color,color,transform] hover:-translate-y-px hover:bg-surface-3 hover:text-text data-[state=open]:bg-surface-3 data-[state=open]:text-text [&_svg]:size-5';
const panel = 'floating pop-in z-50 rounded-2xl p-1.5';
const row =
  'flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-text outline-none data-[highlighted]:bg-surface-3 [&_svg]:size-4 [&_svg]:text-accent';

function HelpMenu({ onHow }: { onHow: () => void }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={cn(round, 'hidden sm:grid')} aria-label="Help and support">
        <CircleHelp />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={10} className={cn(panel, 'min-w-60')}>
          <HelpItems onHow={onHow} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
const HelpItems = ({ onHow }: { onHow: () => void }) => (
  <>
    <DropdownMenu.Item className={row} onSelect={onHow}>
      <Sparkles /> How it works
    </DropdownMenu.Item>
    <DropdownMenu.Item className={row} asChild>
      <Link href="/help">
        <BookOpen /> Answers and guides
      </Link>
    </DropdownMenu.Item>
    <DropdownMenu.Item className={row} asChild>
      <Link href="/help?view=requests">
        <LifeBuoy /> Ask for support
      </Link>
    </DropdownMenu.Item>
  </>
);

function Notifications() {
  const notes = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<NotificationList>('/notifications'),
    refetchInterval: 60_000,
  });
  const unread = notes.data?.unread ?? 0;
  return (
    <Popover.Root>
      <Popover.Trigger className={round} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
        <Bell />
        {unread > 0 && (
          <span className="fun-pop absolute top-1 right-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-[#c8102e] px-1 text-[0.68rem] leading-none font-bold text-white tabular-nums">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={10}
          collisionPadding={12}
          aria-label="Notifications"
          className={cn(panel, 'w-[min(92vw,23rem)] overflow-hidden p-0')}
        >
          <p className="font-display px-5 pt-4 pb-3 text-lg font-bold">Notifications</p>
          <ul className="max-h-96 overflow-y-auto border-t border-border">
            {notes.data?.items.length ? (
              notes.data.items.slice(0, 12).map((n) => (
                <li
                  key={n.id}
                  className="relative flex gap-3 border-b border-border px-5 py-3 last:border-0 hover:bg-surface-2"
                >
                  <span
                    aria-hidden
                    className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-surface-3' : 'bg-accent')}
                  />
                  <div className="min-w-0">
                    <p className={cn('text-sm', !n.readAt && 'font-semibold')}>
                      {n.link ? (
                        <Link href={n.link} className="after:absolute after:inset-0">
                          {n.title}
                        </Link>
                      ) : (
                        n.title
                      )}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted">{n.body}</p>
                    <p className="mt-1 text-xs text-muted">{ago(n.createdAt)}</p>
                  </div>
                </li>
              ))
            ) : (
              <li className="px-5 py-6 text-center text-sm text-muted">
                <Art small name="bell" className="mx-auto mb-2 size-14" /> No notifications.
              </li>
            )}
          </ul>
          <Link
            href="/notifications"
            className="block border-t border-border py-3 text-center text-sm font-semibold text-accent hover:underline"
          >
            See all notifications
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Account({ onLook, onHow, onSignOut }: { onLook: () => void; onHow: () => void; onSignOut: () => void }) {
  const me = useSession();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="btn-primary ml-1 grid size-10 shrink-0 place-items-center overflow-hidden rounded-full text-sm font-bold ring-2 ring-surface transition-transform hover:scale-105"
        aria-label="Account menu"
      >
        {me.user.name
          .split(' ')
          .map((p) => p[0])
          .slice(0, 2)
          .join('')}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={10} collisionPadding={12} className={cn(panel, 'w-72')}>
          <div className="rounded-xl bg-surface-2 px-3.5 py-3">
            <p className="font-display truncate text-base font-bold">{me.user.name}</p>
            <p className="truncate text-xs text-muted">{me.user.email}</p>
            <p className="mt-1.5 text-xs text-muted">
              {me.roles.map((r) => ROLE_LABELS[r]).join(', ')} · {me.tenant.name}
            </p>
          </div>
          <div className="mt-1.5">
            <DropdownMenu.Item className={row} onSelect={onLook}>
              <Palette /> Colours and style
            </DropdownMenu.Item>
            <div className="sm:hidden">
              <HelpItems onHow={onHow} />
            </div>
            <DropdownMenu.Item className={row} onSelect={onSignOut}>
              <LogOut /> Sign out
            </DropdownMenu.Item>
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function Topbar({
  onOpenPalette,
  onOpenHow,
  onOpenLook,
  onOpenMobileNav,
  onSignOut,
}: {
  onOpenPalette: () => void;
  onOpenHow: () => void;
  onOpenLook: () => void;
  onOpenMobileNav: () => void;
  onSignOut: () => void;
}): ReactNode {
  const mod = moduleForPath(usePathname());
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-1 border-b border-border px-3 backdrop-blur-xl [background:var(--header)] sm:gap-1.5 sm:px-5">
      <button className={cn(round, 'md:hidden')} onClick={onOpenMobileNav} aria-label="Open navigation">
        <Menu />
      </button>
      <Link
        href="/"
        aria-label="Samp360 DIY, go to Home"
        className="shrink-0 rounded-lg transition-transform hover:scale-[1.03] md:w-[14.6rem]"
      >
        <Logo compact className="sm:hidden" />
        <Logo className="hidden sm:flex" />
      </Link>
      {mod && (
        <p className="hidden min-w-0 items-center gap-2 text-sm font-semibold sm:flex" data-testid="where">
          <ModuleIcon k={mod.key} className="size-4.5 shrink-0 text-accent" />
          <span className="truncate">{mod.name}</span>
        </p>
      )}
      <button
        onClick={onOpenPalette}
        className="mr-1 ml-auto hidden h-10 w-64 items-center gap-2.5 rounded-xl border border-border bg-surface px-3.5 text-sm text-muted transition-[border-color,box-shadow] hover:border-accent/50 hover:shadow-glow lg:flex xl:w-80"
      >
        <Search className="size-4" /> Search pages
        <kbd className="ml-auto rounded-md border border-border px-1.5 font-mono text-xs">⌘K</kbd>
      </button>
      <button className={cn(round, 'ml-auto lg:hidden')} onClick={onOpenPalette} aria-label="Search">
        <Search />
      </button>
      <Notifications />
      <HelpMenu onHow={onOpenHow} />
      <button className={cn(round, 'hidden sm:grid')} onClick={onOpenLook} aria-label="Colours and style">
        <Palette />
      </button>
      <Account onLook={onOpenLook} onHow={onOpenHow} onSignOut={onSignOut} />
    </header>
  );
}
