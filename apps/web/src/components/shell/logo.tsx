'use client';
import { useEffect, useId, useRef } from 'react';
import { cn } from '@/lib/cn';
import { useFunMotion } from '../fun/use-fun-motion';
import { BALL, LETTERS, linesPath, sPath } from '@s360/brand/logo-shapes';

const TURN = Math.PI * 2;
const slowDown = (x: number) => 1 - (1 - x) ** 3;
const smooth = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);

/**
 * Turns the globe: once when it appears, and then once every few seconds. While `live` (real waiting) it hardly stops.
 * It draws only during a turn, so a logo that rests costs nothing.
 */
function useTurn(live?: boolean) {
  const motion = useFunMotion();
  const ball = useRef<SVGGElement>(null);
  useEffect(() => {
    const [lines, front, behind] = ball.current?.children ?? [];
    if (!motion || !lines || !front || !behind) return;
    const draw = (spin: number) => {
      lines.setAttribute('d', linesPath(spin));
      front.setAttribute('d', sPath(spin));
      behind.setAttribute('d', sPath(spin + Math.PI));
    };
    let frame = 0;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const turn = (ms: number, ease: (x: number) => number) => {
      let from: number | undefined;
      const step = (now: number) => {
        from ??= now;
        const k = Math.min(1, (now - from) / ms);
        draw(ease(k) * TURN);
        if (k < 1) frame = requestAnimationFrame(step);
        else rest = setTimeout(() => turn(live ? 1500 : 2600, smooth), live ? 150 : 7000);
      };
      frame = requestAnimationFrame(step);
    };
    turn(1500, slowDown);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(rest);
      draw(0);
    };
  }, [motion, live]);
  return ball;
}

/** The globe with the S on it, one unit in radius round 0, 0. */
function Globe({ live, onDark }: { live?: boolean; onDark?: boolean }) {
  // Each globe has its own fills: one that points at a hidden globe's fill would not be painted.
  const id = `lg${useId().replace(/\W/g, '')}`;
  const ball = useTurn(live);
  return (
    <g className="logo-ball">
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="-.8" y1="-.8" x2=".8" y2=".8">
          {BALL.map((c, i) => (
            <stop key={c} offset={i / 3} stopColor={c} />
          ))}
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#fff" stopOpacity=".3" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <circle r="1" />
        </clipPath>
      </defs>
      {/* On a coloured menu a white edge keeps the globe apart from the colour behind it. */}
      {onDark && <circle r="1.05" fill="#fff" />}
      <circle r="1" fill={`url(#${id})`} />
      <g clipPath={`url(#${id}c)`}>
        <g ref={ball}>
          <path d={linesPath(0)} fill="none" stroke="#fff" strokeOpacity=".33" strokeWidth=".04" />
          <path d={sPath(0)} fill="#fff" />
          <path d={sPath(Math.PI)} fill="#fff" />
        </g>
        <ellipse cx="-.12" cy="-.66" rx=".85" ry=".45" transform="rotate(-14 -.12 -.66)" fill={`url(#${id}s)`} />
      </g>
    </g>
  );
}

/** The mark: the S of the name as a globe that turns. For small places, and for real waiting (`live`). */
export function LogoMark({ className, live, onDark }: { className?: string; live?: boolean; onDark?: boolean }) {
  return (
    <svg
      viewBox="-1.08 -1.08 2.16 2.16"
      className={cn('logo-mark size-10 shrink-0 overflow-visible', live && 'logo-live', className)}
      aria-hidden
    >
      <Globe live={live} onDark={onDark} />
    </svg>
  );
}

/** The whole name: the globe is its S, and `amp360` comes out of the globe. `onDark` is for a coloured menu. */
export function Logo({
  compact = false,
  onDark,
  className,
}: {
  compact?: boolean;
  onDark?: boolean;
  className?: string;
}) {
  const id = `ln${useId().replace(/\W/g, '')}`;
  if (compact)
    return (
      <span className={cn('logo flex items-center', className)}>
        <LogoMark onDark={onDark} />
      </span>
    );
  return (
    <span className={cn('logo flex items-center gap-2', onDark && 'text-white', className)}>
      <span className="sr-only">Samp360 DIY</span>
      <svg viewBox="-20 -870 5170 1090" className="h-9 w-auto shrink-0 overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="3130" y1="-700" x2="5130" y2="0">
            {(onDark ? ['#f0c4ff', '#c3d2ff', '#a5f0ff'] : ['#a23df0', '#3f6bff', '#0fa9d6']).map((c, i) => (
              <stop key={c} offset={i / 2} stopColor={c} />
            ))}
          </linearGradient>
        </defs>
        {LETTERS.map(({ ch, x, d }, i) => (
          <g key={x} className="logo-letter" style={{ '--i': i, '--from': `${467 - x}px` } as React.CSSProperties}>
            <path d={d} fill={i < 3 ? 'currentColor' : `url(#${id})`} data-letter={ch} />
          </g>
        ))}
        <g transform="translate(467 -367) scale(467)">
          <Globe onDark={onDark} />
        </g>
      </svg>
      <span className="logo-diy" aria-hidden>
        DIY
      </span>
    </span>
  );
}
