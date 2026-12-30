'use client';
import { useQuery } from '@tanstack/react-query';
import { Bell, Bot, ChevronRight, CircleHelp, LogOut, Menu, Palette, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DropdownMenu, Popover } from 'radix-ui';
import { ROLE_LABELS } from '@s360/contracts';
import { api } from '@/lib/api';
import { moduleForPath } from '@/lib/modules';
import { cn } from '@/lib/cn';
import { useSession } from '../session';
import { Button } from '../ui/button';

interface NotificationList {
  items: { id: string; title: string; body: string; severity: string; createdAt: string; readAt: string | null }[];
  unread: number;
}

export function Topbar({
  onOpenPalette,
  onOpenCopilot,
  onOpenHelp,
  onOpenMobileNav,
  onSignOut,
}: {
  onOpenPalette: () => void;
  onOpenCopilot: () => void;
  onOpenHelp: () => void;
  onOpenMobileNav: () => void;
  onSignOut: () => void;
}) {
  const path = usePathname();
  const me = useSession();
  const mod = moduleForPath(path);
  const notes = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<NotificationList>('/notifications'),
    refetchInterval: 60_000,
  });
  const menu = 'z-50 min-w-56 rounded-xl border border-border bg-surface p-1.5 shadow-xl';
  const mi =
    'flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm text-muted outline-none data-[highlighted]:bg-surface-2 data-[highlighted]:text-text';
  return (
    <header className="sticky top-0 z-30 flex h-[4.5rem] items-center gap-1.5 sm:gap-2 border-b border-border bg-bg/80 px-4 backdrop-blur md:px-8">
      <Button variant="ghost" size="icon" className="md:hidden" onClick={onOpenMobileNav} aria-label="Open navigation">
        <Menu />
      </Button>
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
        <Link href="/" className="truncate text-muted hover:text-text">
          {me.tenant.name}
        </Link>
        {mod && mod.href !== '/' && (
          <>
            {mod.under === 'settings' && (
              <>
                <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden />
                <Link href="/settings" className="text-muted hover:text-text">
                  Settings
                </Link>
              </>
            )}
            <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden />
            <span className="truncate font-medium" aria-current="page">
              {mod.name}
            </span>
          </>
        )}
      </nav>
      <button
        onClick={onOpenPalette}
        className="ml-auto mr-2 hidden h-11 w-72 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm text-muted hover:text-text lg:flex"
      >
        <Search className="size-4" /> Search pages
        <kbd className="ml-auto rounded border border-border px-1.5 font-mono text-xs">⌘K</kbd>
      </button>
      <Button variant="ghost" size="icon" className="lg:hidden ml-auto" onClick={onOpenPalette} aria-label="Search">
        <Search />
      </Button>

      <Button variant="secondary" className="px-3 xl:px-4" onClick={onOpenHelp} aria-label="How it works">
        <CircleHelp className="text-accent" /> <span className="hidden xl:inline">How it works</span>
      </Button>

      <Popover.Root>
        <Popover.Trigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Notifications${notes.data?.unread ? `, ${notes.data.unread} unread` : ''}`}
            className="relative"
          >
            <Bell />
            {!!notes.data?.unread && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent" />}
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="end"
            sideOffset={8}
            className="z-50 w-80 rounded-lg border border-border bg-surface shadow-xl"
          >
            <div className="border-b border-border px-4 py-3 text-sm font-semibold">Notifications</div>
            <ul className="max-h-96 overflow-y-auto">
              {notes.data?.items.length ? (
                notes.data.items.map((n) => (
                  <li key={n.id} className="border-b border-border px-4 py-3 last:border-0">
                    <p className={cn('text-sm', !n.readAt && 'font-medium')}>{n.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{n.body}</p>
                  </li>
                ))
              ) : (
                <li className="px-4 py-6 text-center text-sm text-muted">No notifications.</li>
              )}
            </ul>
            <Link
              href="/notifications"
              className="block border-t border-border px-4 py-2.5 text-center text-xs text-accent hover:underline"
            >
              See all notifications
            </Link>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      <Button variant="ghost" size="icon" onClick={onOpenCopilot} aria-label="Open Copilot" title="Ask Copilot">
        <Bot />
      </Button>

      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button className="flex items-center gap-2 rounded-full" aria-label="Account menu">
            <span className="grid size-10 place-items-center rounded-full bg-accent text-sm font-bold text-accent-contrast">
              {me.user.name
                .split(' ')
                .map((p) => p[0])
                .slice(0, 2)
                .join('')}
            </span>
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={8} className={menu}>
            <div className="px-2.5 py-2">
              <p className="text-sm font-medium">{me.user.name}</p>
              <p className="text-xs text-muted">{me.user.email}</p>
              <p className="mt-1 text-xs text-muted">{me.roles.map((r) => ROLE_LABELS[r]).join(', ')}</p>
            </div>
            <DropdownMenu.Separator className="my-1 h-px bg-border" />
            <DropdownMenu.Item className={mi} asChild>
              <Link href="/settings#look">
                <Palette className="size-4" /> Colours and motion
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Item className={mi} onSelect={onSignOut}>
              <LogOut className="size-4" /> Sign out
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </header>
  );
}
