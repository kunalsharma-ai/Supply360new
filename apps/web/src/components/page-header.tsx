'use client';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { MENU, moduleForPath } from '@/lib/modules';
import { visit } from '@/lib/nav-memory';
import type { ArtName } from '@/lib/sections';
import { Art } from './art/art';
import { HeroPattern } from './art/hero-pattern';
import { usePlace } from './section';
import { ModuleIcon } from './shell/icons';

/**
 * The top of a page. The page a menu entry opens has the full banner of its section; the pages below it have a quiet
 * header with the section's colour, so a banner always means "you are at the start of a section".
 */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  art,
  lead,
  aside,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  art?: ArtName;
  /** Stands before the title, such as a project's picture. */
  lead?: ReactNode;
  /** Something to know at a glance, in place of the picture. */
  aside?: ReactNode;
}) {
  const place = usePlace();
  const path = usePathname();
  const mod = moduleForPath(path);
  const key = mod?.key ?? 'command-centre';
  useEffect(() => visit({ href: path, title, key }), [path, title, key]);

  const words = (big: boolean) => (
    <div className="min-w-0 flex-1 basis-64">
      {eyebrow && <div className="mb-1.5">{eyebrow}</div>}
      <h1
        className={
          big
            ? 'text-3xl font-extrabold tracking-tight break-words md:text-[2.1rem]'
            : 'text-2xl font-extrabold tracking-tight break-words md:text-[1.7rem]'
        }
      >
        {title}
      </h1>
      {description && (
        <div
          className={big ? 'mt-1.5 max-w-2xl text-base text-pretty text-muted' : 'mt-1 max-w-3xl text-sm text-muted'}
        >
          {description}
        </div>
      )}
    </div>
  );

  if (path === mod?.href && (key === 'help' || MENU.includes(mod)))
    return (
      <div className="hero mb-6 rounded-3xl" data-header="section">
        <HeroPattern section={place.section} />
        <div className="flex min-h-36 items-center gap-6 px-5 py-5 sm:px-8">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-4">
              {lead}
              {words(true)}
            </div>
            {actions && <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
          {aside ?? <Art name={art ?? place.art} className="hidden h-auto w-36 shrink-0 sm:block lg:w-44" />}
        </div>
      </div>
    );
  return (
    <div
      className="page-top mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl px-4 py-4 sm:px-5"
      data-header="page"
    >
      {lead ?? (
        <span aria-hidden className="tile-m grid size-12 shrink-0 place-items-center rounded-2xl text-white">
          <ModuleIcon k={key} className="size-6" />
        </span>
      )}
      {words(false)}
      {aside}
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
