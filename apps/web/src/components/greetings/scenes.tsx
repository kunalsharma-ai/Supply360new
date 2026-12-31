import type { Greeting, GreetingScene } from '@s360/contracts';
import type { CSSProperties, ReactNode } from 'react';
import './greetings.css';

type Vars = CSSProperties & Record<`--${string}`, string>;
const at = (ms: number, more: Record<`--${string}`, string> = {}): Vars => ({ '--d': `${ms}ms`, ...more });
type Sky = Greeting['sky'];

/** Rings that open around the logo, with people joining from every side. The logo itself stands in the middle. */
function Reveal() {
  const people = [
    [52, 120, 88],
    [92, 48, 60],
    [200, 14, 40],
    [312, 50, 70],
    [348, 122, 50],
    [306, 194, 90],
    [198, 226, 60],
    [90, 190, 45],
  ];
  return (
    <>
      {[60, 88, 118].map((r, i) => (
        <circle
          key={r}
          className="g-ring"
          style={at(i * 220)}
          cx="200"
          cy="120"
          r={r}
          fill="none"
          stroke="#fff"
          strokeWidth="1.5"
          strokeDasharray={i === 1 ? '3 7' : undefined}
        />
      ))}
      {people.map(([x, y, s], i) => (
        <g
          key={x}
          className="g-from"
          style={at(350 + i * 90, { '--x': `${(x! - 200) * 1.1}px`, '--y': `${(y! - 120) * 1.1}px` })}
        >
          <circle cx={x} cy={y} r={11 + s! / 30} fill={i % 3 === 0 ? 'var(--gold)' : '#fff'} />
          <circle cx={x} cy={y! - 3.5} r="3.6" fill="var(--s2)" />
          <path d={`M${x! - 6.5} ${y! + 7.5}a6.5 6 0 0 1 13 0z`} fill="var(--s2)" />
        </g>
      ))}
    </>
  );
}

/** A sun that comes up behind the hills; in the evening and at night a moon with stars. */
function Sunrise({ sky }: { sky: Sky }) {
  const night = sky === 'night' || sky === 'evening';
  return (
    <>
      {night &&
        [
          [40, 40],
          [96, 74],
          [142, 26],
          [262, 34],
          [318, 78],
          [366, 30],
          [-60, 66],
          [450, 60],
        ].map(([x, y], i) => (
          <path
            key={x}
            className="g-twinkle"
            style={at(i * 170)}
            d={`M${x} ${y! - 6}l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6z`}
            fill="#fff"
          />
        ))}
      <g className="g-sun">
        <circle cx="200" cy="116" r="76" fill="var(--gold)" opacity=".16" />
        <circle cx="200" cy="116" r="58" fill="var(--gold)" opacity=".28" />
        <circle cx="200" cy="116" r="41" fill="var(--gold)" />
        {night && <circle cx="218" cy="104" r="35" fill="var(--s2)" />}
      </g>
      {!night && (
        <>
          <path
            className="g-drift"
            style={at(0, { '--x': '-60px' })}
            d="M58 82a14 14 0 0 1 27-6 11 11 0 0 1 17 9 9 9 0 0 1-2 17H58a10 10 0 0 1 0-20z"
            fill="#fff"
            opacity=".9"
          />
          <path
            className="g-drift"
            style={at(0, { '--x': '50px' })}
            d="M298 54a11 11 0 0 1 21-5 9 9 0 0 1 14 7 7 7 0 0 1-2 14h-33a8 8 0 0 1 0-16z"
            fill="#fff"
            opacity=".75"
          />
        </>
      )}
      <path d="M-700 240V190Q-300 130 0 172T260 164T520 150T1100 190V240z" fill="var(--s2)" />
      <path d="M-700 240V214Q-260 176 60 206T400 192T1100 214V240z" fill="var(--s1)" />
    </>
  );
}

/** The way back: a path that draws itself past its stops up to a flag. */
function Path() {
  const stops = [
    [36, 188],
    [122, 150],
    [206, 164],
    [286, 104],
  ];
  return (
    <>
      <path
        d="M-60 206C10 206 6 188 36 188S86 150 122 150s50 22 84 14 44-54 80-60 40-32 60-50"
        fill="none"
        stroke="#fff"
        strokeOpacity=".25"
        strokeWidth="9"
        strokeLinecap="round"
      />
      <path
        className="g-draw"
        style={at(100, { '--t': '1.6s' })}
        pathLength="1"
        d="M-60 206C10 206 6 188 36 188S86 150 122 150s50 22 84 14 44-54 80-60 40-32 60-50"
        fill="none"
        stroke="var(--gold)"
        strokeWidth="5"
        strokeLinecap="round"
      />
      {stops.map(([x, y], i) => (
        <g key={x} className="g-pop" style={at(350 + i * 300)}>
          <circle cx={x} cy={y} r="13" fill="#fff" />
          <path
            d={`M${x! - 5} ${y}l3.6 3.8 6.6-7.4`}
            fill="none"
            stroke="var(--s2)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ))}
      <g className="g-pop" style={at(1600)}>
        <path d="M346 56V-6" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        <path d="M348-6h44l-11 15 11 15h-44z" fill="var(--gold)" />
        <circle cx="346" cy="56" r="7" fill="#fff" />
      </g>
    </>
  );
}

/** A cup, and paper that flies out behind it. */
function Confetti() {
  const paper = Array.from({ length: 30 }, (_, i) => {
    const a = (i / 30) * Math.PI * 2;
    const far = 92 + ((i * 37) % 60);
    return { x: Math.round(200 + Math.cos(a) * far * 1.35), y: Math.round(112 + Math.sin(a) * far * 0.8), i };
  });
  const fills = ['var(--gold)', '#fff', '#8fb0ff', '#ffb59e'];
  return (
    <>
      {paper.map(({ x, y, i }) => (
        <g
          key={i}
          className="g-from"
          style={at(250 + (i % 6) * 50, {
            '--x': `${200 - x}px`,
            '--y': `${112 - y}px`,
            '--r': `${(i * 67) % 360}deg`,
          })}
        >
          <g transform={`rotate(${(i * 53) % 180} ${x} ${y})`}>
            {i % 3 ? (
              <rect x={x - 4} y={y - 2.5} width="9" height="5" rx="1.2" fill={fills[i % 4]} />
            ) : (
              <circle cx={x} cy={y} r="3.2" fill={fills[i % 4]} />
            )}
          </g>
        </g>
      ))}
      <g className="g-pop">
        <path
          d="M160 74h-22c0 30 12 42 30 44M240 74h22c0 30-12 42-30 44"
          fill="none"
          stroke="var(--gold)"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path d="M156 60h88c0 52-14 82-44 86-30-4-44-34-44-86z" fill="var(--gold)" />
        <path d="M172 60h16c-2 40 2 66 10 85-26-6-38-36-42-85z" fill="#fff" opacity=".35" />
        <path d="M193 144h14v18h-14zM172 162h56a4 4 0 0 1 4 4v12h-64v-12a4 4 0 0 1 4-4z" fill="#fff" />
      </g>
      <path
        className="g-draw"
        style={at(550, { '--t': '.5s' })}
        pathLength="1"
        d="M183 98l12 12 23-25"
        fill="none"
        stroke="var(--s1)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  );
}

/** A cake with its candles lit, between balloons that rise. */
function Cake() {
  const balloons: [number, number, number, string][] = [
    [70, 84, 25, 'var(--gold)'],
    [112, 42, 21, '#fff'],
    [30, 34, 18, '#8fb0ff'],
    [330, 80, 25, '#8fb0ff'],
    [290, 36, 21, 'var(--gold)'],
    [372, 38, 18, '#fff'],
  ];
  const paper = [
    [150, 24],
    [178, 50],
    [226, 22],
    [252, 56],
    [138, 74],
    [264, 90],
  ];
  return (
    <>
      {balloons.map(([x, y, r, fill], i) => (
        <g key={x} className="g-float" style={at(i * 110)}>
          <path
            d={`M${x} ${y + r + 4}q${i % 2 ? 9 : -9} 34 0 72`}
            fill="none"
            stroke="#fff"
            strokeOpacity=".55"
            strokeWidth="1.6"
          />
          <ellipse cx={x} cy={y} rx={r * 0.86} ry={r} fill={fill} />
          <path d={`M${x} ${y + r - 1}l-4.5 6h9z`} fill={fill} />
          <ellipse cx={x - r * 0.3} cy={y - r * 0.4} rx={r * 0.16} ry={r * 0.26} fill="#fff" opacity=".6" />
        </g>
      ))}
      {paper.map(([x, y], i) => (
        <rect
          key={x}
          className="g-from"
          style={at(700 + i * 70, { '--y': '70px', '--r': '160deg' })}
          x={x}
          y={y}
          width="9"
          height="5"
          rx="1.2"
          fill={i % 2 ? '#fff' : 'var(--gold)'}
        />
      ))}
      <g className="g-pop">
        <rect x="118" y="212" width="164" height="9" rx="4.5" fill="#fff" />
        <rect x="132" y="160" width="136" height="52" rx="9" fill="#fff" />
        <path
          d="M132 176v-7a9 9 0 0 1 9-9h118a9 9 0 0 1 9 9v7c-6 12-15 12-20 1-6 13-16 13-22 0-6 12-16 12-22 0-6 13-16 13-22 0-6 12-16 12-22 0-5 11-22 11-28-1z"
          fill="var(--gold)"
        />
        <rect x="152" y="122" width="96" height="38" rx="8" fill="#fff" />
        <path
          d="M152 134v-4a8 8 0 0 1 8-8h80a8 8 0 0 1 8 8v4c-5 10-12 10-16 0-5 11-12 11-16 0-5 10-12 10-16 0-5 11-12 11-16 0-5 10-12 10-16 0-4 10-11 10-16 0z"
          fill="#8fb0ff"
        />
      </g>
      {[176, 200, 224].map((x, i) => (
        <g key={x}>
          <rect className="g-pop" style={at(400 + i * 120)} x={x - 3} y="98" width="6" height="24" rx="2" fill="#fff" />
          <g className="g-pop" style={at(800 + i * 160)}>
            <circle cx={x} cy="87" r="15" fill="var(--gold)" opacity=".25" />
            <path
              className="g-flame"
              style={at(i * 90)}
              d={`M${x} 76c7 8 6 17 0 19-6-2-7-11 0-19z`}
              fill="var(--gold)"
            />
          </g>
        </g>
      ))}
    </>
  );
}

/** Strings of lamps across the whole width, and a few sparks above. */
function Lights() {
  const rope = (x: number, y: number) => `M${x} ${y}q100 62 200 0`;
  const lamp = (x: number, i: number) => {
    const t = (x + 600) % 200;
    return { x, y: 20 + 62 * 2 * (t / 200) * (1 - t / 200), i };
  };
  const lamps = Array.from({ length: 28 }, (_, i) => lamp(-585 + i * 57, i));
  const fills = ['var(--gold)', '#fff', '#ff9a76', '#9db8ff'];
  return (
    <>
      {[
        [84, 150],
        [316, 138],
        [200, 176],
      ].map(([x, y], k) => (
        <g key={x} className="g-pop" style={at(700 + k * 380)}>
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * Math.PI * 2;
            const [c, s] = [Math.cos(a), Math.sin(a)];
            return (
              <path
                key={i}
                d={`M${x! + c * 12} ${y! + s * 12}L${x! + c * 32} ${y! + s * 32}`}
                stroke={i % 2 ? 'var(--gold)' : '#fff'}
                strokeWidth="3.4"
                strokeLinecap="round"
              />
            );
          })}
        </g>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <path key={i} d={rope(-600 + i * 200, 20)} fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2" />
      ))}
      {lamps.map(({ x, y, i }) => (
        <g key={i} className="g-swing" style={at(-(i % 5) * 260)}>
          <path d={`M${x} ${y}v9`} stroke="#fff" strokeOpacity=".7" strokeWidth="2" />
          <circle cx={x} cy={y + 20} r="19" fill={fills[i % 4]} opacity=".2" />
          <path d={`M${x} ${y + 8}c9 6 10 20 0 27-10-7-9-21 0-27z`} fill={fills[i % 4]} />
        </g>
      ))}
    </>
  );
}

/** A paper plane that takes off along its line. */
function Launch() {
  return (
    <>
      <path
        className="g-drift"
        style={at(0, { '--x': '70px' })}
        d="M44 98a16 16 0 0 1 31-7 12 12 0 0 1 19 10 10 10 0 0 1-2 20H44a11 11 0 0 1 0-23z"
        fill="#fff"
        opacity=".3"
      />
      <path
        className="g-drift"
        style={at(0, { '--x': '110px' })}
        d="M300 172a13 13 0 0 1 25-6 10 10 0 0 1 16 8 8 8 0 0 1-2 16h-39a9 9 0 0 1 0-18z"
        fill="#fff"
        opacity=".45"
      />
      <path
        className="g-draw"
        style={at(80, { '--t': '1.7s' })}
        pathLength="1"
        d="M-190 210C-60 230 40 200 110 130 130 110 160 90 196 80"
        fill="none"
        stroke="var(--gold)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <g className="g-fly">
        <path d="M-52 4 60-44 22 48-4 18z" fill="#fff" />
        <path d="M60-44-4 18-6 50 8 30z" fill="#c9d6ff" />
        <path d="M60-44-52 4-20 12z" fill="#fff" />
        <path d="M60-44-20 12-4 18z" fill="#e6ecff" />
      </g>
      {[
        [296, 40],
        [322, 88],
        [262, 132],
      ].map(([x, y], i) => (
        <circle key={x} className="g-pop" style={at(1300 + i * 130)} cx={x} cy={y} r={5 - i} fill="var(--gold)" />
      ))}
    </>
  );
}

/** A seal that is pressed on, with a ribbon and a tick. */
function Seal() {
  const edge = Array.from({ length: 32 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    const r = i % 2 ? 66 : 76;
    return `${(200 + Math.cos(a) * r).toFixed(1)} ${(104 + Math.sin(a) * r).toFixed(1)}`;
  });
  return (
    <>
      <g className="g-fade" style={at(500)}>
        <path d="M168 150l-26 76 26-10 18 22 18-66z" fill="#fff" opacity=".85" />
        <path d="M232 150l26 76-26-10-18 22-18-66z" fill="#fff" />
      </g>
      <g className="g-stamp">
        <path
          className="g-turn"
          d={`M${edge.join('L')}z`}
          fill="var(--gold)"
          strokeLinejoin="round"
          stroke="var(--gold)"
          strokeWidth="8"
        />
        <circle cx="200" cy="104" r="56" fill="var(--s1)" />
        <circle cx="200" cy="104" r="49" fill="none" stroke="var(--gold)" strokeWidth="2" strokeDasharray="2 6" />
      </g>
      <path
        className="g-draw"
        style={at(600, { '--t': '.55s' })}
        pathLength="1"
        d="M174 105l18 19 34-39"
        fill="none"
        stroke="#fff"
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {[
        [96, 60],
        [306, 48],
        [322, 150],
        [82, 150],
      ].map(([x, y], i) => (
        <path
          key={x}
          className="g-pop"
          style={at(750 + i * 110)}
          d={`M${x} ${y! - 11}l3 8 8 3-8 3-3 8-3-8-8-3 8-3z`}
          fill={i % 2 ? '#fff' : 'var(--gold)'}
        />
      ))}
    </>
  );
}

const SCENES: Record<GreetingScene, (p: { sky: Sky }) => ReactNode> = {
  reveal: Reveal,
  sunrise: Sunrise,
  path: Path,
  confetti: Confetti,
  cake: Cake,
  lights: Lights,
  launch: Launch,
  seal: Seal,
};

export function Scene({ scene, sky, className }: { scene: GreetingScene; sky: Sky; className?: string }) {
  const S = SCENES[scene];
  return (
    <svg viewBox="0 0 400 240" className={`scene ${className ?? ''}`} aria-hidden>
      <S sky={sky} />
    </svg>
  );
}
