import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

/** The raised, colourful square behind an icon or initials. Give it a size, a radius and gradient stops. */
export const TILE =
  'grid shrink-0 place-items-center bg-gradient-to-br text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.4),0_3px_0_rgb(0_0_0/0.15)]';

export function IconTile({ icon: Icon, tint, size = 'md' }: { icon: LucideIcon; tint: string; size?: 'sm' | 'md' }) {
  return (
    <span aria-hidden className={cn(TILE, size === 'sm' ? 'size-8 rounded-lg' : 'size-10 rounded-xl', tint)}>
      <Icon className={size === 'sm' ? 'size-4' : 'size-5'} />
    </span>
  );
}
