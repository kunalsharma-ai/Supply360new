'use client';
import { usePathname } from 'next/navigation';
import { useMemo, type CSSProperties } from 'react';
import { placeOf } from '@/lib/sections';
import { sectionVars, type Section } from '@/lib/look';
import { useLook } from './providers';

/** The colours of a section as a style, for a part of the page that stands for it. */
export function useSectionStyle(section: Section): CSSProperties {
  const { look, mode } = useLook();
  return useMemo(() => sectionVars(section, look, mode) as CSSProperties, [section, look, mode]);
}
export const usePlace = () => placeOf(usePathname());
