import { cn } from '@/lib/cn';
import type { ArtName } from '@/lib/sections';

/** One of the 3D pictures. Always decoration: what it shows is also said in words next to it. */
export function Art({ name, className, eager }: { name: ArtName; className?: string; eager?: boolean }) {
  return (
    <img
      src={`/art/${name}.webp`}
      alt=""
      width={1000}
      height={840}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      className={cn('pointer-events-none select-none', className)}
    />
  );
}
