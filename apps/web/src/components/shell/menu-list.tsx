'use client';
import { Pin } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, type CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import { sectionVars } from '@/lib/look';
import { mayOpen, MENU, moduleForPath, pagesUnder } from '@/lib/modules';
import { usePlaces } from '@/lib/nav-memory';
import { sectionOf } from '@/lib/sections';
import { useFunMotion } from '../fun/use-fun-motion';
import { useLook } from '../providers';
import { useSession } from '../session';
import { Tooltip } from '../ui/tooltip';
import { ModuleIcon } from './icons';

const sub =
  'flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors hover:bg-surface-2 hover:text-text';

/** The menu itself, in the side bar and in the drawer of a phone. The open section lists its pages below it. */
export function MenuList({ collapsed, onGo }: { collapsed?: boolean; onGo?: () => void }) {
  const path = usePathname();
  const { permissions } = useSession();
  const { look, mode } = useLook();
  const { pins } = usePlaces();
  const move = useFunMotion();
  const active = moduleForPath(path);
  const list = useRef<HTMLUListElement>(null);
  // In a long section the open page may stand below the edge: move the menu, and only the menu, to it.
  useEffect(() => {
    const t = setTimeout(() => {
      const box = list.current?.closest<HTMLElement>('.overflow-y-auto');
      const here = [...(list.current?.querySelectorAll('[aria-current=page]') ?? [])].at(-1);
      if (!box || !here) return;
      const over = here.getBoundingClientRect().bottom + 12 - box.getBoundingClientRect().bottom;
      if (over > 0) box.scrollBy({ top: over, behavior: move ? 'smooth' : 'instant' });
    }, 330);
    return () => clearTimeout(t);
  }, [path, collapsed, move]);
  return (
    <>
      <ul ref={list} className="space-y-1">
        {MENU.filter((m) => mayOpen(m, permissions)).map((m) => {
          const on = active?.key === m.key || active?.under === m.key;
          const all = pagesUnder(m.key).filter((x) => mayOpen(x, permissions));
          const pages = all.length > 1 && !collapsed ? all : [];
          return (
            <li key={m.key} style={sectionVars(sectionOf(m.key), look, mode) as CSSProperties}>
              <Tooltip label={m.name} side="right" off={!collapsed}>
                <Link
                  href={m.href}
                  onClick={onGo}
                  aria-label={collapsed ? m.name : undefined}
                  aria-current={on ? (path === m.href && pages.length === 0 ? 'page' : 'true') : undefined}
                  data-testid="menu-entry"
                  className={cn('menu-link', collapsed && 'justify-center')}
                >
                  <span aria-hidden className="menu-tile">
                    <ModuleIcon k={m.key} />
                  </span>
                  {!collapsed && <span className="font-display relative flex-1 truncate">{m.name}</span>}
                </Link>
              </Tooltip>
              {pages.length > 0 && (
                <div className="menu-pages" data-open={on} inert={!on}>
                  <ul className="ml-[1.65rem] space-y-0.5 overflow-hidden border-l border-border pl-3">
                    {pages.map((x) => {
                      const here = on && x.key === active?.key;
                      return (
                        <li key={x.key} className="first:pt-1 last:pb-1.5">
                          <Link
                            href={x.href}
                            onClick={onGo}
                            aria-current={here ? 'page' : undefined}
                            className={cn(
                              sub,
                              here ? 'bg-surface-2 font-semibold text-text' : 'font-medium text-muted',
                            )}
                          >
                            <ModuleIcon k={x.key} className="size-4 shrink-0" />{' '}
                            {x.key === 'execution' ? 'All projects' : x.name}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {pins.length > 0 && !collapsed && (
        <section aria-label="Pinned pages" className="mt-4 border-t border-border pt-3">
          <h2 className="mb-1 flex items-center gap-1.5 px-2.5 text-xs font-semibold text-muted">
            <Pin className="size-3.5" aria-hidden /> Pinned
          </h2>
          <ul className="space-y-0.5">
            {pins.map((p) => (
              <li key={p.href}>
                <Link href={p.href} onClick={onGo} className={cn(sub, 'font-medium text-muted')}>
                  <ModuleIcon k={p.key} className="size-4 shrink-0" />
                  <span className="truncate">{p.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
