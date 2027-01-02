/**
 * The film of Samp360 DIY, drawn from the time alone: `frame(t)` always gives the same picture, so render.mjs can draw
 * frames in any order and in several windows at once. The dots are its actors: they are the same ones from the first
 * second to the last.
 */
import { points, type Point, type Shape } from '/src/engine.ts';
import { ICONS, type IconName } from '/src/icons.ts';
import { BALL, LETTERS, linesPath, sPath } from '/src/logo-shapes.ts';

const [W, H] = [1920, 1080];
const N = 1700;
type Box = [x: number, y: number, w: number, h: number];
interface Scene {
  /** Ground, words and dots, and the colour of what is hot. */
  bg: string;
  ink: string;
  hot: string;
  beats: { at: number; box: Box; shape: Shape | 'one' | 'chaos' | 'none' }[];
  say: { at: number; until?: number; lines: string[] }[];
  shot?: {
    src: string;
    w: number;
    ratio: number;
    focus: [x: number, y: number, zoom: number];
    press?: [number, number];
  };
  logo?: { y: number; size: number; at: number; dark: boolean };
  long: number;
}
const icon = (n: IconName): Shape => ({ kind: 'path', path: new Path2D(ICONS[n]) });
const WIDE: Box = [210, 60, 1500, 690];
const SIDE: Box = [110, 110, 660, 470];
const INK = '#0b1038';

const SCENES: Scene[] = [
  {
    bg: '#070b22',
    ink: '#ffffff',
    hot: '#ffd23f',
    long: 5,
    beats: [
      { at: 0, box: WIDE, shape: 'one' },
      { at: 2.7, box: WIDE, shape: icon('users') },
    ],
    say: [
      { at: 0.9, until: 2.6, lines: ['Behind every good answer'] },
      { at: 2.9, lines: ['there is a person.'] },
    ],
  },
  {
    bg: '#1537f5',
    ink: '#ffffff',
    hot: '#ffd23f',
    long: 5,
    beats: [{ at: 0, box: [150, 50, 1620, 700], shape: { kind: 'map' } }],
    say: [
      { at: 0.7, until: 2.7, lines: ['The right people are out there.'] },
      { at: 2.9, lines: ['Everywhere.'] },
    ],
  },
  {
    bg: '#a3126f',
    ink: '#ffffff',
    hot: '#ffe14d',
    long: 5,
    beats: [
      { at: 0, box: WIDE, shape: icon('file-spreadsheet') },
      { at: 1.5, box: WIDE, shape: icon('mail') },
      { at: 2.8, box: WIDE, shape: icon('clock') },
      { at: 4.1, box: [0, 0, W, 760], shape: 'chaos' },
    ],
    say: [
      { at: 0.4, until: 2.4, lines: ['Finding them by hand:'] },
      { at: 2.6, lines: ['sheets, mails and waiting.'] },
    ],
  },
  {
    bg: '#ffd23f',
    ink: INK,
    hot: '#1537f5',
    long: 6,
    beats: [
      { at: 0, box: [460, 40, 1000, 790], shape: { kind: 'rings' } },
      { at: 1.1, box: [0, 0, W, H], shape: 'none' },
    ],
    say: [
      { at: 1.7, until: 3.5, lines: ['We are Samp360 DIY.'] },
      { at: 3.7, lines: ['One home for survey fieldwork.'] },
    ],
    logo: { y: 380, size: 300, at: 0.9, dark: false },
  },
  {
    bg: '#4a17c9',
    ink: '#ffffff',
    hot: '#c6ff4f',
    long: 5,
    beats: [{ at: 0, box: SIDE, shape: icon('folder-kanban') }],
    say: [{ at: 0.6, lines: ['Your projects', 'arrive by', 'themselves.'] }],
    shot: { src: 'projects', w: 1330, ratio: 0.625, focus: [0.3, 0.2, 1.06] },
  },
  {
    bg: '#00685c',
    ink: '#ffffff',
    hot: '#ffd23f',
    long: 5,
    beats: [{ at: 0, box: SIDE, shape: icon('user-search') }],
    say: [{ at: 0.6, lines: ['Say who', 'you need. See', 'who is there.'] }],
    shot: { src: 'find-people', w: 1330, ratio: 0.625, focus: [0.3, 0.4, 1.08] },
  },
  {
    bg: '#1537f5',
    ink: '#ffffff',
    hot: '#ffd23f',
    long: 5,
    beats: [{ at: 0, box: SIDE, shape: icon('rocket') }],
    say: [{ at: 0.6, lines: ['Type a number.', 'Press Launch.', 'Once.'] }],
    shot: { src: 'launch', w: 860, ratio: 1947 / 1600, focus: [0.55, 1, 1.35], press: [0.797, 0.962] },
  },
  {
    bg: '#b23006',
    ink: '#ffffff',
    hot: '#ffe27a',
    long: 5,
    beats: [
      { at: 0, box: SIDE, shape: icon('send') },
      { at: 2.4, box: SIDE, shape: icon('bell-ring') },
    ],
    say: [{ at: 0.6, lines: ['Invitations', 'and reminders', 'go by themselves.'] }],
    shot: { src: 'soft-launch', w: 1330, ratio: 0.625, focus: [0.45, 0.75, 1.1] },
  },
  {
    bg: '#0b1240',
    ink: '#ffffff',
    hot: '#5ce1ff',
    long: 5,
    beats: [
      { at: 0, box: SIDE, shape: { kind: 'bars', bars: [0.2, 0.34, 0.5, 0.62, 0.81, 1] } },
      { at: 2.5, box: SIDE, shape: { kind: 'text', text: '100%' } },
    ],
    say: [{ at: 0.6, lines: ['Watch answers', 'come in until the', 'target is full.'] }],
    shot: { src: 'home', w: 1330, ratio: 0.625, focus: [0.7, 0.9, 1.1] },
  },
  {
    bg: '#0a6b35',
    ink: '#ffffff',
    hot: '#e2ff5c',
    long: 5,
    beats: [{ at: 0, box: WIDE, shape: icon('shield-check') }],
    say: [
      { at: 0.5, until: 2.5, lines: ['Nobody is invited'] },
      { at: 2.7, lines: ['until you say so.'] },
    ],
  },
  {
    bg: '#1537f5',
    ink: '#ffffff',
    hot: '#ffd23f',
    long: 7,
    beats: [
      { at: 0, box: [150, 50, 1620, 700], shape: { kind: 'map' } },
      { at: 1.6, box: [460, -10, 1000, 790], shape: { kind: 'rings' } },
      { at: 2.5, box: [0, 0, W, H], shape: 'none' },
    ],
    say: [
      { at: 0.4, until: 2.2, lines: ['The right people.'] },
      { at: 3, lines: ['Every survey.'] },
    ],
    logo: { y: 380, size: 300, at: 2.3, dark: true },
  },
];
export const LONG = SCENES.reduce((a, s) => a + s.long, 0);

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
const out = (x: number) => 1 - (1 - x) ** 4;
const back = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const rand = (i: number, k = 1) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

type Aim = { x: number; y: number; r: number; hot: boolean };
function aim(b: Scene['beats'][number]): Aim[] {
  const [bx, by, bw, bh] = b.box;
  if (b.shape === 'one') return Array.from({ length: N }, (_, i) => ({ x: W / 2, y: 400, r: i ? 0 : 46, hot: true }));
  if (b.shape === 'none')
    return Array.from({ length: N }, (_, i) => {
      const a = rand(i) * Math.PI * 2;
      return { x: W / 2 + Math.cos(a) * 1500, y: H / 2 + Math.sin(a) * 1500, r: 5, hot: i % 9 === 0 };
    });
  if (b.shape === 'chaos')
    return Array.from({ length: N }, (_, i) => ({
      x: bx + rand(i) * bw,
      y: by + rand(i, 2) * bh,
      r: 2 + rand(i, 3) * 9,
      hot: i % 11 === 0,
    }));
  let to: Point[] = points(b.shape, bw, bh, 1250, 'Jost');
  if (to.length > N) to = to.filter((_, i) => i % Math.ceil(to.length / N) === 0);
  const map = b.shape.kind === 'map';
  return Array.from({ length: N }, (_, i) => {
    const p = to[(i * 7919) % to.length]!;
    return { x: bx + p[0], y: by + p[1], r: i < to.length ? p[2] : 0, hot: p[3] || (map && i % 31 === 0) };
  });
}

const el = <T extends HTMLElement>(tag: string, cls = '', parent: Element = document.body) => {
  const e = document.createElement(tag) as T;
  e.className = cls;
  parent.append(e);
  return e;
};
const NS = 'http://www.w3.org/2000/svg';
function logo(parent: Element, size: number, dark: boolean) {
  const svg = document.createElementNS(NS, 'svg');
  const id = `g${Math.round(rand(size + (dark ? 1 : 2)) * 1e6)}`;
  const ink = dark ? '#ffffff' : INK;
  const num = dark ? ['#f0c4ff', '#c3d2ff', '#a5f0ff'] : ['#7a1fd0', '#2f55f0', '#0b7fb0'];
  // The name is 5091 wide with the globe; its middle is the middle of the picture.
  svg.setAttribute('viewBox', '-20 -870 5170 1090');
  svg.setAttribute('height', String(size));
  svg.style.cssText = 'position:absolute;transform-origin:50% 50%';
  svg.innerHTML = `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="-.8" y1="-.8" x2=".8" y2=".8">${BALL.map((c, i) => `<stop offset="${i / 3}" stop-color="${c}"/>`).join('')}</linearGradient>
  <linearGradient id="${id}n" gradientUnits="userSpaceOnUse" x1="3130" y1="-700" x2="5130" y2="0">${num.map((c, i) => `<stop offset="${i / 2}" stop-color="${c}"/>`).join('')}</linearGradient><clipPath id="${id}c"><circle r="1"/></clipPath></defs>
  ${LETTERS.map((l, i) => `<path class="ch" d="${l.d}" data-x="${467 - l.x}" fill="${i < 3 ? ink : `url(#${id}n)`}"/>`).join('')}
  <g class="ball"><circle r="1.05" fill="#fff"/><circle r="1" fill="url(#${id})"/><g clip-path="url(#${id}c)"><path class="li" fill="none" stroke="#fff" stroke-opacity=".33" stroke-width=".04"/><path class="s1" fill="#fff"/><path class="s2" fill="#fff"/></g></g>`;
  parent.append(svg);
  return svg;
}

await document.fonts.load('700 100px Jost');
const made = SCENES.map((s, k) => {
  const root = el('section', `scene ${s.shot ? 'split' : 'full'}`);
  root.style.background = s.bg;
  root.style.color = s.ink;
  const cv = el<HTMLCanvasElement>('canvas', '', root);
  [cv.width, cv.height] = [W, H];
  const says = s.say.map((x) => {
    const d = el('div', 'say', root);
    d.innerHTML = x.lines
      .map(
        (l) =>
          `<span class="l">${l
            .split(' ')
            .map((w) => `<span class="w">${w}</span>`)
            .join(' ')}</span>`,
      )
      .join('');
    return { ...x, words: [...d.querySelectorAll<HTMLElement>('.w')], d };
  });
  let frame: HTMLElement | null = null;
  let ring: HTMLElement | null = null;
  if (s.shot) {
    const stage = el('div', 'stage', root);
    frame = el('div', 'frame', stage);
    const img = el<HTMLImageElement>('img', '', frame);
    img.src = `/screens/${s.shot.src}.webp`;
    frame.style.width = `${s.shot.w}px`;
    frame.style.top = `${Math.max(0, (900 - s.shot.w * s.shot.ratio) / 2)}px`;
    frame.style.left = s.shot.ratio > 1 ? '50px' : '60px';
    if (s.shot.press) {
      ring = el('div', '', frame);
      ring.style.cssText = `position:absolute;left:${s.shot.press[0] * 100}%;top:${s.shot.press[1] * 100}%;width:0;height:0`;
      ring.innerHTML =
        '<i style="position:absolute;left:-90px;top:-90px;width:180px;height:180px;border-radius:50%;background:#ffd23f"></i>';
    }
    const n = el('div', 'note', root);
    n.textContent = 'Real screen, demo data';
  }
  const lg = s.logo ? logo(root, s.logo.size, s.logo.dark) : null;
  return { s, k, root, cv, says, frame, ring, lg, aims: s.beats.map(aim) };
});
await Promise.all([...document.images].map((i) => i.decode()));

/** Where the dots are `t` seconds into a beat, on their way from one aim to the next. */
function dots(x: CanvasRenderingContext2D, from: Aim[], to: Aim[], age: number, ink: string, hot: string, t: number) {
  for (const h of [false, true]) {
    x.fillStyle = h ? hot : ink;
    x.beginPath();
    for (let i = 0; i < N; i++) {
      const [a, b] = [from[i]!, to[i]!];
      const wait = (b.x / W) * 0.35 + rand(i, 5) * 0.3;
      const k = inOut(clamp((age - wait) / 0.95));
      if ((k > 0.5 ? b.hot : a.hot) !== h) continue;
      const bend = Math.sin(k * Math.PI) * (rand(i, 7) - 0.5) * 420;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const l = Math.hypot(dx, dy) || 1;
      const px = a.x + dx * k - (dy / l) * bend;
      const py = a.y + dy * k + (dx / l) * bend;
      const r = (a.r + (b.r - a.r) * k) * (1 + 0.12 * Math.sin(t * 2.6 + b.x * 0.02)) + Math.sin(k * Math.PI) * 1.6;
      if (r < 0.2) continue;
      x.moveTo(px + r, py);
      x.arc(px, py, r, 0, Math.PI * 2);
    }
    x.fill();
  }
}

const WIPE = 0.75;
function draw(t: number) {
  let start = 0;
  const at = made.map((m) => {
    const a = start;
    start += m.s.long;
    return a;
  });
  made.forEach((m, k) => {
    const age = t - at[k]!;
    // A scene stays below while the next one grows over it.
    const on = age >= 0 && age < m.s.long + WIPE;
    m.root.style.visibility = on ? 'visible' : 'hidden';
    if (!on) return;
    const w = inOut(clamp(age / WIPE));
    m.root.style.clipPath = k && w < 1 ? `circle(${w * 1150}px at 50% 42%)` : 'none';

    const x = m.cv.getContext('2d')!;
    x.clearRect(0, 0, W, H);
    let b = 0;
    m.s.beats.forEach((q, i) => age >= q.at && (b = i));
    const before = b ? m.aims[b - 1]! : k ? made[k - 1]!.aims.at(-1)! : m.aims[0]!;
    const zoom = 1 + age * 0.006;
    x.save();
    x.translate(W / 2, H * 0.4);
    x.scale(zoom, zoom);
    x.translate(-W / 2, -H * 0.4);
    if (k === 0 && b === 0) {
      const y = 400 - 520 * (1 - back(clamp(age / 0.9)));
      const r = 46 * (1 + 0.08 * Math.sin(age * 5));
      x.fillStyle = m.s.hot;
      x.beginPath();
      x.arc(W / 2, y, r, 0, Math.PI * 2);
      x.fill();
      for (const d of [1, 1.7]) {
        const q = clamp((age - d) / 1.3);
        if (q <= 0 || q >= 1) continue;
        x.globalAlpha = 1 - q;
        x.strokeStyle = m.s.hot;
        x.lineWidth = 5;
        x.beginPath();
        x.arc(W / 2, 400, 46 + q * 250, 0, Math.PI * 2);
        x.stroke();
        x.globalAlpha = 1;
      }
    } else dots(x, before, m.aims[b]!, age - m.s.beats[b]!.at, m.s.ink, m.s.hot, t);
    x.restore();

    for (const s of m.says) {
      const gone = s.until ? clamp((age - s.until) / 0.3) : 0;
      s.d.style.visibility = age >= s.at && gone < 1 ? 'visible' : 'hidden';
      s.words.forEach((e, i) => {
        const q = out(clamp((age - s.at - i * 0.085) / 0.75));
        e.style.transform = `translateY(${(1 - q) * 125 - inOut(gone) * 125}%) rotate(${(1 - q) * 7}deg)`;
      });
    }
    if (m.frame && m.s.shot) {
      const q = out(clamp((age - 0.35) / 1.25));
      const z = inOut(clamp((age - 1.9) / 2.2));
      const [fx, fy, zm] = m.s.shot.focus;
      m.frame.style.transformOrigin = `${fx * 100}% ${fy * 100}%`;
      const up = m.s.shot.ratio > 1 ? -z * 250 : 0;
      m.frame.style.transform = `translate3d(${(1 - q) * 900}px, ${(1 - q) * 240 + up}px, ${(1 - q) * -700}px) rotateY(${-34 + q * 20 + z * 7}deg) rotateX(${9 - q * 5 - z * 2}deg) scale(${1 + (zm - 1) * z})`;
      if (m.ring) {
        const p = clamp((age - 3.5) / 0.7);
        m.ring.style.transform = `scale(${p * 1.5})`;
        m.ring.style.opacity = p > 0 && p < 1 ? String(0.75 * (1 - p)) : '0';
      }
    }
    if (m.lg && m.s.logo) {
      const g = m.s.logo;
      const a = age - g.at;
      const wide = (g.size * 5170) / 1090;
      m.lg.style.left = `${W / 2 - wide / 2}px`;
      m.lg.style.top = `${g.y - g.size / 2}px`;
      m.lg.style.visibility = a > 0 ? 'inherit' : 'hidden';
      const pop = back(clamp(a / 0.6));
      const spin = inOut(clamp(a / 2)) * Math.PI * 2 + inOut(clamp((a - 2.6) / 2.2)) * Math.PI * 2;
      // The globe comes in the middle and makes room for the letters.
      const go = inOut(clamp((a - 0.45) / 0.7));
      m.lg
        .querySelector('.ball')!
        .setAttribute(
          'transform',
          `translate(${2565 + (467 - 2565) * go} -367) scale(${Math.max(0.001, pop) * 467 * (1.25 - 0.25 * go)})`,
        );
      m.lg.querySelector('.li')!.setAttribute('d', linesPath(spin));
      m.lg.querySelector('.s1')!.setAttribute('d', sPath(spin) || 'M0 0');
      m.lg.querySelector('.s2')!.setAttribute('d', sPath(spin + Math.PI) || 'M0 0');
      m.lg.querySelectorAll<SVGPathElement>('.ch').forEach((c, i) => {
        const q = back(clamp((a - 0.75 - i * 0.08) / 0.6));
        c.style.opacity = String(clamp((a - 0.75 - i * 0.08) / 0.15));
        c.setAttribute('transform', `translate(${Number(c.dataset.x) * (1 - q)} 0)`);
      });
    }
  });
}
Object.assign(window, { draw, LONG });
