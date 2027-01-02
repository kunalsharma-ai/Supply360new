import { BALL, LETTERS, linesPath, sPath } from '@s360/brand/logo-shapes';

/** The name as in the application: the globe is its S. enhance/logo.ts turns the globe. */
export function Logo({ dark, id }: { dark?: boolean; id: string }) {
  return (
    <svg className="logo" viewBox="-20 -870 5170 1090" role="img" aria-label="Samp360 DIY">
      <defs>
        <linearGradient id={`${id}a`} gradientUnits="userSpaceOnUse" x1="3130" y1="-700" x2="5130" y2="0">
          {(dark ? ['#f0c4ff', '#c3d2ff', '#a5f0ff'] : ['#a23df0', '#3f6bff', '#0fa9d6']).map((c, i) => (
            <stop key={c} offset={i / 2} stopColor={c} />
          ))}
        </linearGradient>
        <linearGradient id={`${id}b`} gradientUnits="userSpaceOnUse" x1="-.8" y1="-.8" x2=".8" y2=".8">
          {BALL.map((c, i) => (
            <stop key={c} offset={i / 3} stopColor={c} />
          ))}
        </linearGradient>
        <clipPath id={`${id}c`}>
          <circle r="1" />
        </clipPath>
      </defs>
      {LETTERS.map(({ x, d }, i) => (
        <path key={x} d={d} fill={i < 3 ? 'currentColor' : `url(#${id}a)`} />
      ))}
      <g transform="translate(467 -367) scale(467)">
        {dark && <circle r="1.05" fill="#fff" />}
        <circle r="1" fill={`url(#${id}b)`} />
        <g clipPath={`url(#${id}c)`} data-globe>
          <path d={linesPath(0)} fill="none" stroke="#fff" strokeOpacity=".33" strokeWidth=".04" />
          <path d={sPath(0)} fill="#fff" />
          <path d={sPath(Math.PI)} fill="#fff" />
        </g>
      </g>
    </svg>
  );
}
