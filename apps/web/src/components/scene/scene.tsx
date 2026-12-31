'use client';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import type { ArtName } from '@/lib/sections';
import { useFunMotion } from '../fun/use-fun-motion';
import type { Stage } from './engine';

/**
 * A 3D model that really moves and turns towards the mouse. The still picture of the same model shows first, and it
 * stays when motion is off, on a device without a graphics chip, and if the 3D part cannot load. Always decoration.
 */
export function Scene({
  name,
  className,
  bleed,
  particles,
  wait = 0,
}: {
  name: ArtName;
  className?: string;
  bleed?: number;
  particles?: number;
  /** Milliseconds before it starts, for a page that has something else to say first. */
  wait?: number;
}) {
  const move = useFunMotion();
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const wanted = useRef(name);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!move) return;
    let gone = false;
    const t = setTimeout(() => {
      import('./engine')
        .then((e) => {
          if (gone || !host.current) return;
          stage.current = e.mount(host.current, {
            name: wanted.current,
            bleed,
            particles,
            onReady: () => setReady(true),
            onTired: () => {
              stage.current?.destroy();
              stage.current = null;
              setReady(false);
            },
          });
        })
        .catch(() => {});
    }, wait);
    return () => {
      gone = true;
      clearTimeout(t);
      stage.current?.destroy();
      stage.current = null;
      setReady(false);
    };
  }, [move, bleed, particles, wait]);

  useEffect(() => {
    wanted.current = name;
    stage.current?.show(name);
  }, [name]);

  return (
    <div ref={host} aria-hidden data-model={name} className={cn('pointer-events-none relative', className)}>
      <img
        key={name}
        src={`/art/${name}.webp`}
        alt=""
        width={1000}
        height={840}
        decoding="async"
        draggable={false}
        className={cn(
          'size-full object-contain transition-opacity duration-300 select-none',
          ready ? 'opacity-0' : 'art-in',
        )}
      />
    </div>
  );
}
