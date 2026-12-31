'use client';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { MENU, moduleForPath } from '@/lib/modules';
import { visit } from '@/lib/nav-memory';
import { Scene } from './dots/scene';
import { Title } from './ui/title';

/**
 * The top of a page: its name in very large letters where a section starts, smaller on the pages below it, and one line
 * of dots in the section's colour. On a phone, where the panel is not there, the section's scene stands above it.
 */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  lead,
  aside,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  /** Stands before the title, such as a project's picture. */
  lead?: ReactNode;
  /** Something to know at a glance. */
  aside?: ReactNode;
}) {
  const path = usePathname();
  const mod = moduleForPath(path);
  const key = mod?.key ?? 'command-centre';
  useEffect(() => visit({ href: path, title, key }), [path, title, key]);
  const big = path === mod?.href && (key === 'help' || MENU.includes(mod));
  return (
    <header className="mb-6" data-header={big ? 'section' : 'page'}>
      {big && <Slab />}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-4">
          {lead}
          <div className="min-w-0 flex-1">
            {eyebrow && <div className="mb-1.5">{eyebrow}</div>}
            <Title big={big}>{title}</Title>
            {description && (
              <div className={big ? 'mt-3 max-w-2xl text-lg text-pretty text-muted' : 'mt-1.5 max-w-3xl text-muted'}>
                {description}
              </div>
            )}
          </div>
        </div>
        {aside}
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div aria-hidden className="dot-rule mt-5" />
    </header>
  );
}

/** The scene of the section, where there is no panel to show it. It joins the bar above it. */
export function Slab() {
  return (
    <div aria-hidden className="slab -mx-4 -mt-5 mb-6 px-4 pb-5 md:-mx-7 md:-mt-6 md:px-7 lg:hidden">
      <Scene words={false} className="h-40 w-full sm:h-52" />
    </div>
  );
}
