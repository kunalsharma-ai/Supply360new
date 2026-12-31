import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

/** The flat, colourful dot behind an icon or initials. Give it a size, a radius and a colour. */
export const TILE = 'grid shrink-0 place-items-center bg-gradient-to-br text-white';

export function IconTile({ icon: Icon, tint, size = 'md' }: { icon: LucideIcon; tint: string; size?: 'sm' | 'md' }) {
  return (
    <span aria-hidden className={cn(TILE, size === 'sm' ? 'size-8 rounded-full' : 'size-10 rounded-full', tint)}>
      <Icon className={size === 'sm' ? 'size-4' : 'size-5'} />
    </span>
  );
}
