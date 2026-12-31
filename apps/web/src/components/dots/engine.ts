import { WORLD } from './world';

/** What the dots can turn into. */
export type Shape =
  | { kind: 'text'; text: string }
  | { kind: 'map' }
  /** Bars from left to right, each 0 to 1; the last one is in the bright colour. */
  | { kind: 'bars'; bars: number[] }
  /** A line drawing on a square of 24, such as an icon of the menu. */
  | { kind: 'path'; path: Path2D }
  /** Rings that turn, 360 degrees. */
  | { kind: 'rings' };

/** How the dots travel to their next shape. Each section has its own way. */
export type Travel = 'fly' | 'rain' | 'swirl' | 'burst' | 'wave' | 'march' | 'magnet';

interface Dot {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  tr: number;
  hot: boolean;
  /** Its colour in the shape it is on its way to. */
  next: boolean;
  wait: number;
}
type Point = [x: number, y: number, r: number, hot: boolean];

const TAU = Math.PI * 2;
const STEP = 1000 / 60;

function world(W: number, H: number): Point[] {
  const g = Math.min(W / WORLD.w, H / WORLD.h) * 0.98;
  const [ox, oy] = [(W - WORLD.w * g) / 2, (H - WORLD.h * g) / 2];
  const out: Point[] = [];
  WORLD.rows.forEach((row, j) => {
    let i = 0;
    row.split('.').forEach((n, k) => {
      const len = parseInt(n, 36);
      if (k % 2) for (let c = 0; c < len; c++) out.push([ox + (i + c) * g, oy + j * g, g * 0.4, false]);
      i += len;
    });
  });
  return out;
}

function bars(W: number, H: number, v: number[]): Point[] {
  const n = v.length;
  const rows = 20;
  const g = Math.min(W / (n * 4 - 1), H / (rows + 2));
  const ox = (W - (n * 4 - 1) * g) / 2 + g / 2;
  const base = (H + rows * g) / 2 - g / 2;
  return v.flatMap((x, b) =>
    Array.from({ length: Math.max(1, Math.round(x * rows)) }, (_, j) =>
      [0, 1, 2].map((i): Point => [ox + (b * 4 + i) * g, base - j * g, g * 0.38, b === n - 1]),
    ).flat(),
  );
}

function rings(W: number, H: number): Point[] {
  const R = Math.min(W, H) * 0.47;
  const out: Point[] = [];
  for (let k = 1; k <= 9; k++) {
    const r = (R * k) / 9;
    const n = Math.round(k * 9);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      out.push([
        W / 2 + Math.cos(a) * r,
        H / 2 + Math.sin(a) * r,
        R * (0.018 + (k % 3) * 0.006),
        (i + k * 2) % 9 === 0,
      ]);
    }
  }
  return out;
}

/** Whatever can be drawn becomes dots on a grid, like a scoreboard. */
function board(W: number, H: number, want: number, draw: (c: CanvasRenderingContext2D) => void): Point[] {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(W);
  cv.height = Math.ceil(H);
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.fillStyle = c.strokeStyle = '#000';
  draw(c);
  const px = c.getImageData(0, 0, cv.width, cv.height).data;
  let out: Point[] = [];
  // Not finer than an eye can tell apart, or a small sign on a large board would look solid.
  for (let g = 16; g > Math.max(2.4, Math.min(W, H) / 64); g *= 0.94) {
    out = [];
    for (let y = g / 2; y < H; y += g)
      for (let x = g / 2; x < W; x += g)
        if (px[((y | 0) * cv.width + (x | 0)) * 4 + 3]! > 130) out.push([x, y, g * 0.42, false]);
    if (out.length >= want) break;
  }
  return out;
}

function points(s: Shape, W: number, H: number, want: number, font: string): Point[] {
  if (s.kind === 'map') return world(W, H);
  if (s.kind === 'bars') return bars(W, H, s.bars);
  if (s.kind === 'rings') return rings(W, H);
  if (s.kind === 'path')
    return board(W, H, want * 0.8, (c) => {
      const k = (Math.min(W, H) * 0.96) / 24;
      c.translate((W - 24 * k) / 2, (H - 24 * k) / 2);
      c.scale(k, k);
      c.lineWidth = 2.5;
      c.lineCap = c.lineJoin = 'round';
      c.stroke(s.path);
    });
  return board(W, H, want * 0.8, (c) => {
    let f = H * 0.95;
    const set = () => (c.font = `900 ${f}px ${font}`);
    try {
      c.fontStretch = 'expanded';
    } catch {
      /* an older browser keeps the normal width */
    }
    set();
    f *= Math.min(1, (W * 0.94) / c.measureText(s.text).width);
    set();
    const m = c.measureText(s.text);
    c.fillText(s.text, (W - m.width) / 2, (H + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  });
}

export interface Board {
  show: (shapes: Shape[], travel: Travel) => void;
  stop: () => void;
}

/**
 * A board of dots on one canvas. It draws while dots move and for a few rounds through its shapes, and then rests on the
 * first one, so that a page left open costs nothing. The mouse wakes it. `still` draws one picture and never moves.
 */
export function createBoard(
  cv: HTMLCanvasElement,
  opt: { still: boolean; hold: number; rounds: number; onShape?: (i: number) => void },
): Board {
  const x = cv.getContext('2d')!;
  let [W, H, D] = [0, 0, 1];
  let dots: Dot[] = [];
  let shapes: Shape[] = [];
  let travel: Travel = 'fly';
  let [k, turns, frame, seen] = [0, 0, 0, true];
  let [since, last, left] = [0, 0, 0];
  let resting = false;
  let mouse: [number, number] | null = null;

  const paint = (now: number) => {
    const css = getComputedStyle(cv);
    x.setTransform(D, 0, 0, D, 0, 0);
    x.clearRect(0, 0, W, H);
    for (const hot of [false, true]) {
      x.fillStyle = hot ? css.getPropertyValue('--hot') || css.color : css.color;
      x.beginPath();
      for (const p of dots) {
        if (p.hot !== hot || p.r < 0.15) continue;
        const r = p.r * (opt.still ? 1 : 1 + 0.13 * Math.sin(now / 640 + p.tx * 0.024));
        x.moveTo(p.x + r, p.y);
        x.arc(p.x, p.y, r, 0, TAU);
      }
      x.fill();
    }
  };

  const move = (now: number) => {
    const age = now - since;
    for (const p of dots) {
      if (age > p.wait) {
        p.hot = p.next;
        p.vx += (p.tx - p.x) * 0.05;
        p.vy += (p.ty - p.y) * 0.05;
        p.r += (p.tr - p.r) * 0.1;
      }
      if (mouse) {
        const [dx, dy] = [p.x - mouse[0], p.y - mouse[1]];
        const q = dx * dx + dy * dy;
        if (q < 4900) {
          const l = Math.sqrt(q) || 1;
          const f = ((4900 - q) / 4900) * 1.9;
          p.vx += (dx / l) * f;
          p.vy += (dy / l) * f;
        }
      }
      p.vx *= 0.77;
      p.vy *= 0.77;
      p.x += p.vx;
      p.y += p.vy;
    }
  };

  /** Gives every dot its place in the shape, and the push of this section's way of travelling. */
  const aim = (now: number) => {
    const s = shapes[k];
    if (!s || !W || !H) return;
    const want = Math.max(220, Math.min(1300, Math.round((W * H) / 130)));
    let to = points(s, W, H, want, getComputedStyle(cv).fontFamily);
    if (to.length > 1500) to = to.filter((_, i) => i % Math.ceil(to.length / 1500) === 0);
    if (!to.length) return;
    while (dots.length < to.length) {
      const from = dots.length ? dots[Math.floor(Math.random() * dots.length)]! : null;
      dots.push({
        x: from?.x ?? Math.random() * W,
        y: from?.y ?? Math.random() * H,
        r: 0,
        vx: 0,
        vy: 0,
        tx: 0,
        ty: 0,
        tr: 0,
        hot: false,
        next: false,
        wait: 0,
      });
    }
    const n = dots.length;
    // A step that shares no factor with the number of places mixes them, so neighbours come from everywhere.
    dots.forEach((p, i) => {
      const at = to[travel === 'march' ? Math.floor((i * to.length) / n) : (i * 7919) % to.length]!;
      [p.tx, p.ty] = at;
      // More dots than places: the spare ones wait, too small to see, for a bigger shape.
      p.tr = i < to.length || to.length % 7919 === 0 ? at[2] : 0;
      p.next = at[3] || (s.kind === 'map' && i % 47 === 0);
      const [fx, fy] = [p.tx / W, p.ty / H];
      const [cx, cy] = [p.x - W / 2, p.y - H / 2];
      if (travel === 'fly') p.wait = fx * 420 + Math.random() * 160;
      else if (travel === 'rain') {
        p.wait = Math.random() * 620;
        p.vy += 6 + Math.random() * 14;
      } else if (travel === 'swirl') {
        p.wait = 240 + Math.random() * 200;
        p.vx += -cy * 0.17;
        p.vy += cx * 0.17;
      } else if (travel === 'burst') {
        p.wait = 160 + Math.random() * 120;
        const l = Math.hypot(cx, cy) || 1;
        p.vx += (cx / l) * (9 + Math.random() * 16);
        p.vy += (cy / l) * (9 + Math.random() * 16);
      } else if (travel === 'wave') {
        p.wait = (fx + fy) * 330;
        p.vy += Math.sin(fx * 9) * 13;
      } else if (travel === 'march') p.wait = (i / n) * 720;
      else p.wait = Math.hypot(fx - 0.5, fy - 0.5) * 900;
    });
    since = now;
    if (opt.still) {
      for (const p of dots) [p.x, p.y, p.r, p.hot] = [p.tx, p.ty, p.tr, p.next];
      paint(now);
    }
    opt.onShape?.(k);
  };

  const tick = (now: number) => {
    frame = 0;
    if (!seen || document.hidden) return;
    left = Math.min(left + now - last, 50);
    last = now;
    for (; left >= STEP; left -= STEP) move(now);
    paint(now);
    if (now - since > opt.hold) {
      if (shapes.length > 1 && (turns < opt.rounds * shapes.length || k !== 0)) {
        turns++;
        k = (k + 1) % shapes.length;
        aim(now);
      } else if (!mouse) {
        resting = true;
        return;
      } else since = now;
    }
    frame = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (opt.still || frame) return;
    last = performance.now();
    left = 0;
    resting = false;
    frame = requestAnimationFrame(tick);
  };

  const fit = () => {
    const [w, h] = [cv.clientWidth, cv.clientHeight];
    if (!w || !h || (w === W && h === H)) return;
    // Dots already on the board stretch along with it.
    for (const p of dots) [p.x, p.y] = [(p.x / W) * w, (p.y / H) * h];
    [W, H, D] = [w, h, Math.min(devicePixelRatio || 1, 2)];
    cv.width = W * D;
    cv.height = H * D;
    aim(performance.now());
    wake();
  };
  const size = new ResizeObserver(fit);
  size.observe(cv);
  const sight = new IntersectionObserver(([e]) => {
    seen = e!.isIntersecting;
    if (seen && !resting) wake();
  });
  sight.observe(cv);
  const now = () => performance.now();
  const over = (e: PointerEvent) => {
    const b = cv.getBoundingClientRect();
    mouse = [e.clientX - b.left, e.clientY - b.top];
    if (!frame) since = now();
    wake();
  };
  const out = () => {
    mouse = null;
  };
  const back = () => !document.hidden && !resting && wake();
  if (!opt.still) {
    cv.addEventListener('pointermove', over, { passive: true });
    cv.addEventListener('pointerleave', out);
    document.addEventListener('visibilitychange', back);
  }

  return {
    show(next, way) {
      shapes = next;
      travel = way;
      [k, turns] = [0, 0];
      aim(now());
      wake();
    },
    stop() {
      cancelAnimationFrame(frame);
      size.disconnect();
      sight.disconnect();
      cv.removeEventListener('pointermove', over);
      cv.removeEventListener('pointerleave', out);
      document.removeEventListener('visibilitychange', back);
    },
  };
}
