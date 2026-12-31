import { useId } from 'react';
import { cn } from '@/lib/cn';

/** The digits of the name: outline, its two colours, width of the line. */
const DIGITS = {
  three: ['M-4.5 -7.2A5 5 0 1 1 0 0A5.4 5.4 0 1 1 -5 7.4', '#ff4d6d', '#c81fc0', 4.7],
  six: ['M4.6 -9.6C-1.5 -8.6 -5.6 -3.6 -5.6 3.6A5.6 5.6 0 1 0 0 -2A5.6 5.6 0 0 0 -5.6 3.6', '#7a3cf5', '#1d9bf8', 5],
  zero: ['M0 -6A6 6 0 1 1 -.01 -6', '#ffc42e', '#ff7a2f', 5.4],
} as const;

/**
 * The mark: the 3, the 6 and the 0 of Samp360 come together as one person. The 3 turns into the raised arms, the 6 is
 * the body and the 0 the head. Numbers become people. It stands as the person, waves now and then and shows the number
 * for a moment. The colours belong to the brand and stay the same in every theme; `onDark` puts the mark on its own
 * tile, so it also reads on a coloured menu. `live` is for real waiting: it changes all the time.
 *
 * The same drawing without movement is in src/app/icon.svg (browser tab), from which art/icons.mjs makes the PNGs.
 */
export function LogoMark({ className, live, onDark }: { className?: string; live?: boolean; onDark?: boolean }) {
  // Each mark has its own fills: one that points at a hidden mark's fill would not be painted.
  const id = `lm${useId().replace(/\W/g, '')}`;
  const digit = (k: keyof typeof DIGITS) => {
    const [d, , , w] = DIGITS[k];
    return (
      <>
        <path d={d} stroke={`url(#${id}${k})`} strokeWidth={w} />
        <path d={d} stroke="#fff" strokeOpacity=".5" strokeWidth={w * 0.17} transform="translate(-.75 -.95)" />
      </>
    );
  };
  return (
    <svg
      viewBox="-34 -34 68 68"
      className={cn('logo-mark size-10 shrink-0 overflow-visible', live && 'logo-live', className)}
      aria-hidden
    >
      <defs>
        {Object.entries(DIGITS).map(([k, [, from, to]]) => (
          <linearGradient key={k} id={id + k} gradientUnits="userSpaceOnUse" x1="-6" y1="-10" x2="6" y2="11">
            <stop stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        ))}
      </defs>
      {onDark && <rect x="-34" y="-34" width="68" height="68" rx="18" fill="#12163f" />}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" transform={onDark ? 'scale(.84)' : undefined}>
        <g className="logo-man">
          <g className="logo-zero">{digit('zero')}</g>
          <g className="logo-three">
            <g className="logo-wave">{digit('three')}</g>
          </g>
          <g className="logo-six">{digit('six')}</g>
        </g>
      </g>
    </svg>
  );
}

export function Logo({
  compact = false,
  onDark,
  live,
  className,
}: {
  compact?: boolean;
  onDark?: boolean;
  live?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('logo flex items-center gap-2', className)}>
      <LogoMark onDark={onDark} live={live} />
      {!compact && (
        <span className="font-display text-xl font-extrabold tracking-tight">
          Samp<span className={onDark ? 'text-white' : 'logo-360'}>360</span>
          <span className="logo-diy">DIY</span>
        </span>
      )}
    </span>
  );
}
