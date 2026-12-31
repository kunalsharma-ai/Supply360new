'use client';
import { usePathname } from 'next/navigation';
import type { CSSProperties } from 'react';
import { placeOf } from '@/lib/sections';
import { sectionVars, type Section } from '@/lib/look';
import { useLook } from './providers';

/** The colours of a section as a style, for a part of the page that stands for it. */
export function useSectionStyle(section: Section): CSSProperties {
  const { look, mode } = useLook();
  return sectionVars(section, look, mode) as CSSProperties;
}
export const usePlace = () => placeOf(usePathname());
