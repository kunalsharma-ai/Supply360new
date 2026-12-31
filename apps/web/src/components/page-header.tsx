'use client';
import type { ReactNode } from 'react';
import type { ArtName } from '@/lib/sections';
import { Art } from './art/art';
import { HeroPattern } from './art/hero-pattern';
import { usePlace } from './section';

/** The banner of a page: what it is for, what can be done here, and the picture of its section. */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  art,
  lead,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  art?: ArtName;
  /** Stands before the title, such as a project's picture. */
  lead?: ReactNode;
}) {
  const place = usePlace();
  return (
    <div className="hero mb-6 rounded-3xl">
      <HeroPattern section={place.section} />
      <div className="flex min-h-40 items-center gap-6 px-5 py-6 sm:px-8">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-3">
          {lead}
          <div className="min-w-0 flex-1 basis-60">
            {eyebrow && <div className="mb-1.5">{eyebrow}</div>}
            <h1 className="text-3xl font-extrabold tracking-tight break-words md:text-4xl">{title}</h1>
            {description && <div className="mt-2 max-w-2xl text-base text-pretty text-muted">{description}</div>}
            {actions && <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        </div>
        <Art
          name={art ?? place.art}
          eager
          className="art-in -my-3 hidden h-auto w-44 shrink-0 drop-shadow-2xl sm:block lg:w-56"
        />
      </div>
    </div>
  );
}
