/**
 * A decorative picture: a rocket on its way past a sun and clouds. One small SVG, no download; hidden from assistive
 * tech, and still when motion is off.
 */
const Cloud = ({ x, y, k = 1, o = 1 }: { x: number; y: number; k?: number; o?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${k})`} fill="#fff" opacity={o}>
    <ellipse cx="40" cy="34" rx="40" ry="14" />
    <circle cx="28" cy="24" r="16" />
    <circle cx="50" cy="19" r="20" />
  </g>
);

export function LaunchScene({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 420 240" className={className} aria-hidden>
      <defs>
        <linearGradient id="ls-body" x1="0" x2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c9d5ff" />
        </linearGradient>
        <linearGradient id="ls-fin" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#ff8a5c" />
          <stop offset="1" stopColor="#e9385b" />
        </linearGradient>
        <linearGradient id="ls-flame" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset="1" stopColor="#ff7a45" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="338" cy="66" r="62" fill="#ffc53d" opacity="0.2" />
      <circle cx="338" cy="66" r="42" fill="#ffc53d" />
      <path
        d="M10 214C96 210 150 178 188 138"
        fill="none"
        stroke="#fff"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="1 13"
        opacity="0.7"
      />
      <g className="fun-float">
        <Cloud x={302} y={78} k={1.05} />
      </g>
      <g className="fun-float" style={{ animationDelay: '-3s' }}>
        <Cloud x={62} y={34} k={0.7} o={0.85} />
      </g>
      <g transform="translate(238 104) rotate(42)">
        <g className="fun-float" style={{ animationDelay: '-1.5s' }}>
          <path className="fun-flame" d="M-15 60C-13 88-5 100 0 112 5 100 13 88 15 60Z" fill="url(#ls-flame)" />
          <path d="M-24 22C-46 32-46 54-42 70L-18 54Z" fill="url(#ls-fin)" />
          <path d="M24 22C46 32 46 54 42 70L18 54Z" fill="url(#ls-fin)" />
          <path d="M0-84C32-56 34 4 21 62L-21 62C-34 4-32-56 0-84Z" fill="url(#ls-body)" />
          <path d="M0-84C14-72 22-55 26-37L-26-37C-22-55-14-72 0-84Z" fill="url(#ls-fin)" />
          <circle cy="-8" r="14" fill="#121c55" />
          <circle cy="-8" r="9.5" fill="#5cc8ff" />
          <path d="M-6-12A7 7 0 0 1 1-15" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="-13" y="58" width="26" height="9" rx="4" fill="#121c55" />
        </g>
      </g>
      <Cloud x={-14} y={196} k={1.2} />
      <Cloud x={96} y={212} k={0.95} o={0.9} />
      <Cloud x={330} y={206} k={1.25} />
      <Cloud x={236} y={222} k={0.9} o={0.9} />
    </svg>
  );
}
