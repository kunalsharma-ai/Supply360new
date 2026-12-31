import {
  BellRing,
  Blocks,
  Cable,
  ChartNoAxesColumnIncreasing,
  CircleCheckBig,
  Inbox,
  LifeBuoy,
  MessagesSquare,
  Radio,
  Rocket,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Unplug,
  UsersRound,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { useId, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { ArtName } from '@/lib/sections';

/** The colours of the section the picture stands in, with navy and white to rest the eye. */
const C = {
  y: 'var(--m3, #a9bdf5)',
  p: 'var(--m2, #4a6fe8)',
  v: 'var(--m1, #2448c8)',
  b: 'var(--m2, #4a6fe8)',
  t: 'color-mix(in oklab, var(--m3, #a9bdf5) 55%, #fff)',
  n: '#141b3d',
  w: '#ffffff',
} as const;
type Colour = keyof typeof C;

/** What a small tile shows, drawn on 100 by 100. Those in `TURNS` turn a quarter at a time. */
const SHAPES: Record<string, (c: string) => ReactNode> = {
  quarter: (c) => <path d="M0 100A100 100 0 0 1 100 0V100Z" fill={c} />,
  leaf: (c) => <path d="M0 100A100 100 0 0 1 100 0A100 100 0 0 1 0 100Z" fill={c} />,
  half: (c) => <path d="M0 50A50 50 0 0 1 100 50Z M0 100A50 50 0 0 1 100 100Z" fill={c} />,
  arcs: (c) => (
    <path
      d="M22 100A78 78 0 0 1 100 22M50 100A50 50 0 0 1 100 50M78 100A22 22 0 0 1 100 78"
      fill="none"
      stroke={c}
      strokeWidth="13"
    />
  ),
  ring: (c) => <circle cx="50" cy="50" r="26" fill="none" stroke={c} strokeWidth="17" className="tile-beat" />,
  dots: (c) =>
    [22, 50, 78].flatMap((y, j) =>
      [22, 50, 78].map((x, i) => (
        <circle
          key={`${x} ${y}`}
          cx={x}
          cy={y}
          r="8.5"
          fill={c}
          className="tile-blink"
          style={{ '--k': i + j } as CSSProperties}
        />
      )),
    ),
  person: (c) => (
    <g fill={c} className="tile-nod">
      <circle cx="50" cy="37" r="18" />
      <path d="M14 104a36 36 0 0 1 72 0z" />
    </g>
  ),
  bars: (c) =>
    [38, 56, 76].map((h, i) => (
      <rect
        key={h}
        x={15 + i * 26}
        y={92 - h}
        width="18"
        height={h}
        rx="5"
        fill={c}
        className="tile-grow"
        style={{ '--k': i } as CSSProperties}
      />
    )),
};
const TURNS = ['quarter', 'leaf', 'half', 'arcs'];

/** One picture: its symbol, the column and row of the large tile, and the eight small ones as shape, back and front. */
const ART: Record<ArtName, { icon: LucideIcon; at: [number, number]; tiles: string }> = {
  live: { icon: Radio, at: [1, 0], tiles: 'arcs-np person-yn ring-vw quarter-bw dots-pw leaf-nw person-wv quarter-pn' },
  home: {
    icon: Blocks,
    at: [1, 0],
    tiles: 'person-yn quarter-pw arcs-nt leaf-vy bars-wb quarter-nw person-pw ring-by',
  },
  projects: {
    icon: Rocket,
    at: [2, 0],
    tiles: 'quarter-pw dots-ny arcs-bw bars-yn leaf-vw ring-nw quarter-wp half-ny',
  },
  people: {
    icon: UsersRound,
    at: [1, 1],
    tiles: 'person-pw quarter-yn person-nw leaf-bw ring-ny person-vy person-wb person-yp',
  },
  questions: {
    icon: MessagesSquare,
    at: [0, 0],
    tiles: 'half-yn dots-wv leaf-pw person-tn arcs-by quarter-np ring-yw half-nw',
  },
  automation: {
    icon: Workflow,
    at: [1, 0],
    tiles: 'arcs-yn quarter-nw ring-pw arcs-nt half-vy quarter-wp arcs-bw leaf-yp',
  },
  reports: {
    icon: ChartNoAxesColumnIncreasing,
    at: [0, 1],
    tiles: 'dots-ny quarter-yp leaf-nw bars-wv bars-pw ring-bw arcs-nw bars-ny',
  },
  settings: {
    icon: SlidersHorizontal,
    at: [2, 1],
    tiles: 'ring-yn arcs-pw dots-wb quarter-nw half-ny ring-vw leaf-by ring-wp',
  },
  help: {
    icon: LifeBuoy,
    at: [2, 0],
    tiles: 'person-yn half-pw leaf-wn ring-bw quarter-ny arcs-vw person-nw dots-yp',
  },
  security: {
    icon: ShieldCheck,
    at: [1, 1],
    tiles: 'quarter-bw ring-yn quarter-pw half-nw dots-nt leaf-wv person-vw arcs-np',
  },
  invitations: {
    icon: Send,
    at: [2, 0],
    tiles: 'person-nw arcs-yn quarter-pw arcs-vw leaf-ny dots-wp person-by ring-nw',
  },
  connect: { icon: Cable, at: [1, 0], tiles: 'half-pw half-nw leaf-ny leaf-bw arcs-yn dots-wv ring-pw quarter-vy' },
  empty: { icon: Inbox, at: [1, 0], tiles: 'quarter-yw leaf-nw ring-bw arcs-pw quarter-vw dots-ny half-nw leaf-yp' },
  success: {
    icon: CircleCheckBig,
    at: [1, 0],
    tiles: 'leaf-yp dots-nw quarter-pw arcs-ny ring-vw half-by leaf-nw quarter-yn',
  },
  bell: { icon: BellRing, at: [1, 0], tiles: 'arcs-pw arcs-yn dots-nt quarter-nw ring-bw leaf-vy half-wp quarter-by' },
  trouble: {
    icon: Unplug,
    at: [1, 1],
    tiles: 'quarter-pw half-ny dots-wp leaf-yn ring-bw arcs-vw quarter-nw person-pw',
  },
};

const STEP = 104;

/**
 * The picture of a section: a flat mosaic in the colours of its section, whose tiles turn one after another. `small` keeps
 * only the large tile, for places with no room. Always decoration: what it shows is also said in words next to it.
 */
export function Art({ name, className, small }: { name: ArtName; className?: string; small?: boolean }) {
  const id = `art${useId().replace(/\W/g, '')}`;
  const { icon: Icon, at, tiles } = ART[name];
  const [col, row] = small ? [0, 0] : at;
  const free = Array.from({ length: 12 }, (_, i) => [i % 4, Math.floor(i / 4)] as const).filter(
    ([x, y]) => x < col || x > col + 1 || y < row || y > row + 1,
  );
  return (
    <svg
      viewBox={small ? '0 0 204 204' : '0 0 412 308'}
      className={cn('pointer-events-none select-none', className)}
      data-art={name}
      aria-hidden
    >
      <defs>
        <clipPath id={id}>
          <rect width="100" height="100" rx="20" />
        </clipPath>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={C.n} />
          <stop offset="1" stopColor={C.v} />
        </linearGradient>
      </defs>
      {!small &&
        free.map(([x, y], i) => {
          const [shape, colours] = tiles.split(' ')[i]!.split('-') as [string, string];
          return (
            <g key={i} transform={`translate(${x * STEP} ${y * STEP})`}>
              <g className="tile" style={{ '--i': x + y, '--n': i } as CSSProperties}>
                <g clipPath={`url(#${id})`}>
                  <rect width="100" height="100" fill={C[colours[0] as Colour]} />
                  <g className={TURNS.includes(shape) ? 'tile-turn' : undefined}>
                    {SHAPES[shape]!(C[colours[1] as Colour])}
                  </g>
                </g>
                {/* Keeps a white tile visible on a white page. */}
                <rect
                  x=".75"
                  y=".75"
                  width="98.5"
                  height="98.5"
                  rx="19.5"
                  fill="none"
                  stroke="#1a1f5c"
                  strokeOpacity=".14"
                  strokeWidth="1.5"
                />
              </g>
            </g>
          );
        })}
      <g transform={`translate(${col * STEP} ${row * STEP})`}>
        <g className="tile tile-big" style={{ '--i': 0 } as CSSProperties}>
          <rect width="204" height="204" rx="40" fill={`url(#${id}g)`} />
          <g className="tile-icon">
            <Icon x={47} y={47} width={110} height={110} color="#fff" strokeWidth={1.7} />
          </g>
        </g>
      </g>
    </svg>
  );
}
