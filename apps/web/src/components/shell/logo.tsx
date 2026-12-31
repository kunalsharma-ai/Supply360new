import { useId } from 'react';
import { cn } from '@/lib/cn';

/** Half of the S. The other half is the same line turned by 180 degrees. */
const HALF = 'M43 18.5C40.4 13 36.2 10.6 31.4 10.6 24.6 10.6 19.6 14.8 19.6 20.6 19.6 27.4 25.8 29.6 32 32';
const TILT = 'translate(32 25) rotate(-24)';
const BACK = 'M-29 0A29 9 0 0 1 29 0';
const FRONT = 'M-29 0A29 9 0 0 0 29 0';

/**
 * The mark: an S made of two halves that meet, projects and people, with an orbit of 360 degrees around it and a
 * point that travels it, behind the S and in front of it again. The colours belong to the brand and stay the same in
 * every theme; `onDark` puts the mark on its own tile, so it also reads on a coloured menu. The point always moves
 * quietly. `live` is for real waiting: the S turns as well.
 *
 * The same drawing without movement is in src/app/icon.svg (browser tab), from which art/icons.mjs makes the PNGs.
 */
export function LogoMark({ className, live, onDark }: { className?: string; live?: boolean; onDark?: boolean }) {
  // Each mark has its own fills: one that points at a hidden mark's fill would not be painted.
  const id = `lm${useId().replace(/\W/g, '')}`;
  const url = (k: string) => `url(#${id}${k})`;
  const point = (side: 'back' | 'front') => (
    <g transform={TILT}>
      <g className={`logo-${side}`}>
        <g className="logo-x" transform="translate(25.4 0)">
          <g className="logo-y" transform="translate(0 4.3)">
            <circle r="4.3" fill="#ffc531" />
            <circle cx="-1.3" cy="-1.4" r="1.3" fill="#fff" fillOpacity=".9" />
          </g>
        </g>
      </g>
    </g>
  );
  const mark = (
    <>
      <path
        d={BACK}
        transform={TILT}
        fill="none"
        stroke={url('o')}
        strokeWidth="2.8"
        strokeOpacity={onDark ? 0.7 : 0.5}
      />
      {point('back')}
      <g mask={url('m')}>
        <g className="logo-s" fill="none" strokeWidth="9.5" strokeLinecap="round">
          <path className="logo-half" d={HALF} transform="rotate(180 32 32)" stroke={url('c')} />
          <path className="logo-half" d={HALF} stroke={url('w')} />
          <path
            d="M39.6 14.2C37.4 11.2 34.6 9.4 31 9.2"
            stroke="#fff"
            strokeOpacity=".5"
            strokeWidth="1.7"
            className="logo-shine"
          />
        </g>
      </g>
      <path d={FRONT} transform={TILT} fill="none" stroke={url('o')} strokeWidth="2.8" strokeLinecap="round" />
      {point('front')}
    </>
  );
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn('logo-mark size-10 shrink-0 overflow-visible', live && 'logo-live', className)}
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}w`} gradientUnits="userSpaceOnUse" x1="43" y1="13" x2="22" y2="32">
          <stop offset="0" stopColor="#ffb020" />
          <stop offset=".45" stopColor="#ff4d6d" />
          <stop offset="1" stopColor="#b5179e" />
        </linearGradient>
        <linearGradient id={`${id}c`} gradientUnits="userSpaceOnUse" x1="43" y1="13" x2="22" y2="32">
          <stop offset="0" stopColor="#19d3a2" />
          <stop offset=".5" stopColor="#0ea5e9" />
          <stop offset="1" stopColor={onDark ? '#6366f1' : '#4f46e5'} />
        </linearGradient>
        <linearGradient id={`${id}o`} gradientUnits="userSpaceOnUse" x1="-29" y1="0" x2="29" y2="0">
          <stop offset="0" stopColor="#22c7ee" />
          <stop offset=".5" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#ff9a3d" />
        </linearGradient>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2b2f94" />
          <stop offset="1" stopColor="#0a0f33" />
        </linearGradient>
        {/* The S leaves room where the orbit passes in front of it. */}
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#fff" />
          <path d={FRONT} transform={TILT} fill="none" stroke="#000" strokeWidth="6" />
        </mask>
      </defs>
      {onDark ? (
        <>
          <rect width="64" height="64" rx="17" fill={url('t')} />
          <g transform="translate(32 32) scale(.8) translate(-32 -31.5)">{mark}</g>
        </>
      ) : (
        mark
      )}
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
