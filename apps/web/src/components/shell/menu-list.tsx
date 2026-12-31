'use client';
import { Pin } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';
import { mayOpen, MENU, moduleForPath } from '@/lib/modules';
import { usePlaces } from '@/lib/nav-memory';
import { useSession } from '../session';
import { Tooltip } from '../ui/tooltip';
import { ModuleIcon } from './icons';

/** The seven words of the menu: on the panel, as icons when the panel is small, and across a whole phone. */
export function MenuList({ small, big, onGo }: { small?: boolean; big?: boolean; onGo?: () => void }) {
  const path = usePathname();
  const { permissions } = useSession();
  const active = moduleForPath(path);
  return (
    <ul className={cn('words', small && 'space-y-1')}>
      {MENU.filter((m) => mayOpen(m, permissions)).map((m) => {
        const on = active?.key === m.key || active?.under === m.key;
        const link = {
          href: m.href,
          onClick: onGo,
          'aria-current': on ? (path === m.href ? ('page' as const) : ('true' as const)) : undefined,
          'data-testid': 'menu-entry',
        };
        return (
          <li key={m.key}>
            {small ? (
              <Tooltip label={m.name} side="right">
                <Link {...link} aria-label={m.name} className="word-icon">
                  <ModuleIcon k={m.key} />
                </Link>
              </Tooltip>
            ) : (
              <Link {...link} className={cn('word', big && 'word-big')}>
                <span>{m.name}</span>
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Pages a person pinned, below the menu. */
export function Pins({ onGo }: { onGo?: () => void }) {
  const { pins } = usePlaces();
  if (!pins.length) return null;
  return (
    <section aria-label="Pinned pages" className="mt-3 border-t border-border pt-2.5">
      <h2 className="sr-only">Pinned</h2>
      <ul>
        {pins.map((p) => (
          <li key={p.href}>
            <Link
              href={p.href}
              onClick={onGo}
              className="flex min-h-8 items-center gap-2 rounded-lg text-sm font-semibold text-muted hover:text-accent"
            >
              <Pin className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">{p.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
