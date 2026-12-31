'use client';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { moduleForPath, startsSection } from '@/lib/modules';
import { visit } from '@/lib/nav-memory';
import { Title } from './ui/title';

/**
 * The top of a page: its name in very large letters where a section starts, smaller on the pages below it, and one line
 * of dots in the section's colour. On a phone, where the panel is not there, the frame puts the section's scene above it.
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
  const big = startsSection(path);
  return (
    <header className="mb-6" data-header={big ? 'section' : 'page'}>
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
