import { cn } from '@/lib/cn';

/** The seven blades of the lens: colour, the corner it turns around, outline. */
const BLADES = [
  ['#ffb020', '32.00 4.50', 'M32.00 4.50A27.5 27.5 0 0 1 53.50 14.85L44.46 31.00L38.99 21.64Z'],
  ['#ff6b4a', '53.50 14.85', 'M53.50 14.85A27.5 27.5 0 0 1 58.81 38.12L40.55 41.12L44.46 31.00Z'],
  ['#f72585', '58.81 38.12', 'M58.81 38.12A27.5 27.5 0 0 1 43.93 56.78L30.20 44.37L40.55 41.12Z'],
  ['#b5179e', '43.93 56.78', 'M43.93 56.78A27.5 27.5 0 0 1 20.07 56.78L21.21 38.30L30.20 44.37Z'],
  ['#6d3bf5', '20.07 56.78', 'M20.07 56.78A27.5 27.5 0 0 1 5.19 38.12L20.34 27.49L21.21 38.30Z'],
  ['#2196f3', '5.19 38.12', 'M5.19 38.12A27.5 27.5 0 0 1 10.50 14.85L28.26 20.07L20.34 27.49Z'],
  ['#06cfa8', '10.50 14.85', 'M10.50 14.85A27.5 27.5 0 0 1 32.00 4.50L38.99 21.64L28.26 20.07Z'],
] as const;

/**
 * The mark: a lens whose seven blades turn through 360 degrees and open on one person, the right one for the survey.
 * The colours belong to the brand and stay the same in every theme; `onDark` puts the mark on its own tile, so it
 * also reads on a coloured menu. It always moves quietly. `live` is for real waiting: it turns and opens fast.
 *
 * The same drawing without movement is in src/app/icon.svg (browser tab), from which art/icons.mjs makes the PNGs.
 */
export function LogoMark({ className, live, onDark }: { className?: string; live?: boolean; onDark?: boolean }) {
  const mark = (
    <>
      <g className="logo-lens">
        {BLADES.map(([color, corner, d]) => (
          <path
            key={color}
            className="logo-blade"
            style={{ transformOrigin: corner.replace(/(\S+) (\S+)/, '$1px $2px') }}
            d={d}
            fill={color}
            stroke={color}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
        ))}
      </g>
      <g className="logo-who" fill={onDark ? '#fff' : 'currentColor'}>
        <circle cx="32" cy="28.6" r="3.5" />
        <path d="M26 38.2C26 34.4 28.6 33.1 32 33.1S38 34.4 38 38.2Z" />
      </g>
    </>
  );
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn('logo-mark size-10 shrink-0 overflow-visible', live && 'logo-live', className)}
      aria-hidden
    >
      {onDark ? (
        <>
          <rect width="64" height="64" rx="17" fill="#12163f" />
          <g transform="translate(32 32) scale(.86) translate(-32 -32)">{mark}</g>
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
