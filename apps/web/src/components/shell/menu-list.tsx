'use client';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, type CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import { sectionVars } from '@/lib/look';
import { mayOpen, MENU, moduleForPath, pagesUnder } from '@/lib/modules';
import { sectionOf } from '@/lib/sections';
import { useFunMotion } from '../fun/use-fun-motion';
import { useLook } from '../providers';
import { useSession } from '../session';
import { ModuleIcon } from './icons';

/** The menu itself, in the side bar and in the drawer of a phone. The open section lists its pages below it. */
export function MenuList({ collapsed, onGo }: { collapsed?: boolean; onGo?: () => void }) {
  const path = usePathname();
  const { permissions } = useSession();
  const { look, mode } = useLook();
  const move = useFunMotion();
  const active = moduleForPath(path);
  const spring = move ? ({ type: 'spring', stiffness: 380, damping: 34 } as const) : { duration: 0 };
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
    <ul ref={list} className="space-y-1.5">
      {MENU.filter((m) => mayOpen(m, permissions)).map((m) => {
        const on = active?.key === m.key || active?.under === m.key;
        const pages = on && !collapsed ? pagesUnder(m.key).filter((x) => mayOpen(x, permissions)) : [];
        return (
          <li key={m.key} style={sectionVars(sectionOf(m.key), look, mode) as CSSProperties}>
            <Link
              href={m.href}
              onClick={onGo}
              title={collapsed ? m.name : undefined}
              aria-label={collapsed ? m.name : undefined}
              aria-current={on ? 'page' : undefined}
              data-testid="menu-entry"
              className={cn(
                'menu-link relative flex items-center gap-3 rounded-2xl p-2 text-[0.98rem] font-semibold transition-colors',
                on ? 'text-white' : 'text-muted hover:bg-surface-2 hover:text-text',
                collapsed && 'justify-center',
              )}
            >
              {on && (
                <motion.span
                  layoutId={move ? `menu-${onGo ? 'drawer' : 'side'}` : undefined}
                  transition={spring}
                  aria-hidden
                  className="absolute inset-0 rounded-2xl shadow-[0_10px_24px_-10px_rgb(0_0_0/0.7),inset_0_1px_0_rgb(255_255_255/0.35)] [background-color:var(--hero-1)] [background-image:var(--hero)] ring-1 ring-white/25"
                />
              )}
              <span
                aria-hidden
                className={cn(
                  'menu-tile relative grid size-10 shrink-0 place-items-center rounded-xl text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.45),0_4px_10px_-4px_rgb(0_0_0/0.5)] [&_svg]:size-5',
                  on ? 'bg-white/20' : 'bg-gradient-to-br from-m1 to-m2',
                )}
              >
                <ModuleIcon k={m.key} />
              </span>
              {!collapsed && <span className="font-display relative flex-1 truncate">{m.name}</span>}
            </Link>
            <AnimatePresence initial={false}>
              {pages.length > 1 && (
                <motion.div
                  key="pages"
                  initial={move ? { height: 0, opacity: 0 } : false}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: move ? 0.28 : 0, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <ul className="mt-1.5 ml-7 space-y-0.5 border-l border-border pb-1 pl-3">
                    {pages.map((x) => {
                      const here = x.key === active?.key;
                      return (
                        <li key={x.key}>
                          <Link
                            href={x.href}
                            onClick={onGo}
                            className={cn(
                              'flex min-h-9 items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors hover:bg-surface-2 hover:text-text',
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
                </motion.div>
              )}
            </AnimatePresence>
          </li>
        );
      })}
    </ul>
  );
}
