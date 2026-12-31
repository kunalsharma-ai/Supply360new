import { useId } from 'react';
import { cn } from '@/lib/cn';

/** The mark: a ring of 360 degrees with its two ends joined by the S in the middle. `live` sets it in motion. */
export function LogoMark({ className, live, onDark }: { className?: string; live?: boolean; onDark?: boolean }) {
  const [a, b, c] = onDark ? ['#ffffff', 'var(--g3)', '#ffffff'] : ['var(--btn-1)', 'var(--btn-2)', 'var(--accent)'];
  // Each mark has its own fill: one that points at a hidden mark's fill would not be painted.
  const id = `lm${useId().replace(/\W/g, '')}`;
  return (
    <svg viewBox="0 0 48 48" className={cn('size-9 shrink-0', live && 'logo-live', className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      <g className="logo-ring">
        <circle
          cx="24"
          cy="24"
          r="19"
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="47 12.7"
          strokeDashoffset="-6"
        />
        <circle className="logo-dot" cx="24" cy="5" r="4" fill={c} />
        <circle className="logo-dot" cx="24" cy="43" r="4" fill={c} />
      </g>
      <path
        className="logo-s"
        d="M31 18.2C29.6 15.4 26.8 14 24 14c-4 0-7 2-7 5.1 0 6.9 14 3 14 9.8 0 3.1-3 5.1-7 5.1-2.9 0-5.7-1.4-7.1-4.2"
        fill="none"
        stroke={`url(#${id})`}
        strokeWidth="4.4"
        strokeLinecap="round"
      />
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
    <span className={cn('flex items-center gap-2.5', className)}>
      <LogoMark onDark={onDark} live={live} />
      {!compact && (
        <span className="font-display text-xl font-extrabold tracking-tight">
          Supply
          <span
            className={onDark ? 'text-white' : 'bg-clip-text text-transparent'}
            style={onDark ? undefined : { backgroundImage: 'var(--btn)' }}
          >
            360
          </span>
        </span>
      )}
    </span>
  );
}
