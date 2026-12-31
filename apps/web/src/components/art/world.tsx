'use client';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { useFunMotion } from '../fun/use-fun-motion';
import land from './land.json';

type P = [number, number, number];
const at = (la: number, lo: number): P => {
  const [a, b] = [(la * Math.PI) / 180, (lo * Math.PI) / 180];
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
};
const DOTS = (land as [number, number][]).map(([la, lo]) => at(la, lo));
const HUB = at(28.6, 77.2);
const CITIES: P[] = [
  at(51.5, 0),
  at(40.7, -74),
  at(1.3, 103.8),
  at(-23.5, -46.6),
  at(35.7, 139.7),
  at(-26.2, 28),
  at(52.5, 13.4),
  at(-33.9, 151.2),
  at(34, -118.2),
];
/** Points of the way between two places, lifted off the ground in the middle. */
const way = (a: P, b: P) =>
  Array.from({ length: 33 }, (_, i): P => {
    const t = i / 32;
    const p = a.map((v, k) => v * (1 - t) + b[k]! * t) as P;
    const n = Math.hypot(...p) || 1;
    const h = 1 + Math.sin(Math.PI * t) * 0.24;
    return p.map((v) => (v / n) * h) as P;
  });
const WAYS = CITIES.map((c) => way(HUB, c));

/**
 * A turning globe with projects and answers travelling between places. A picture of the idea, not of data. Drawn on
 * one canvas with no library, only while it is on the screen, and standing still when motion is off.
 */
export function World({
  className,
  land: landColour = '#ffffff',
  routes,
}: {
  className?: string;
  land?: string;
  routes: readonly [string, string];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const move = useFunMotion();
  const [r1, r2] = routes;
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    let raf = 0;
    let seen = true;
    let size = 0;
    const fit = () => {
      size = c.clientWidth;
      const k = Math.min(window.devicePixelRatio || 1, 2);
      c.width = c.height = Math.round(size * k);
      g.setTransform(k, 0, 0, k, 0, 0);
    };
    const tilt = 0.36;
    const draw = (time: number) => {
      const R = size * 0.39;
      const m = size / 2;
      const spin = -1.0 + time * 0.00013;
      const [cs, sn, ct, st] = [Math.cos(spin), Math.sin(spin), Math.cos(tilt), Math.sin(tilt)];
      const turn = ([x, y, z]: P): P => {
        const [x1, z1] = [x * cs + z * sn, -x * sn + z * cs];
        return [m + x1 * R, m - (y * ct - z1 * st) * R, y * st + z1 * ct];
      };
      g.clearRect(0, 0, size, size);
      const ball = g.createRadialGradient(m - R * 0.35, m - R * 0.45, R * 0.1, m, m, R);
      ball.addColorStop(0, 'rgb(255 255 255 / 0.3)');
      ball.addColorStop(0.55, 'rgb(255 255 255 / 0.1)');
      ball.addColorStop(1, 'rgb(255 255 255 / 0.03)');
      g.fillStyle = ball;
      g.beginPath();
      g.arc(m, m, R, 0, 7);
      g.fill();
      g.strokeStyle = 'rgb(255 255 255 / 0.35)';
      g.lineWidth = 1.2;
      g.stroke();
      g.fillStyle = landColour;
      for (const d of DOTS) {
        const [x, y, z] = turn(d);
        g.globalAlpha = z > 0 ? 0.35 + z * 0.65 : 0.08;
        const s = z > 0 ? R * 0.0125 : R * 0.008;
        g.beginPath();
        g.arc(x, y, s, 0, 7);
        g.fill();
      }
      WAYS.forEach((w, i) => {
        const pts = w.map(turn);
        const colour = i % 2 ? r1 : r2;
        g.strokeStyle = colour;
        g.lineWidth = Math.max(1.4, R * 0.009);
        for (let k = 1; k < pts.length; k++) {
          const [a, b] = [pts[k - 1]!, pts[k]!];
          g.globalAlpha = b[2] > -0.1 ? 0.75 : 0.08;
          g.beginPath();
          g.moveTo(a[0], a[1]);
          g.lineTo(b[0], b[1]);
          g.stroke();
        }
        const t = (time * 0.00028 + i * 0.137) % 1;
        const p = pts[Math.round((i % 2 ? t : 1 - t) * 32)]!;
        const e = pts[32]!;
        g.fillStyle = colour;
        g.globalAlpha = e[2] > 0 ? 1 : 0.1;
        g.beginPath();
        g.arc(e[0], e[1], R * 0.022, 0, 7);
        g.fill();
        if (p[2] > -0.1) {
          g.globalAlpha = 0.3;
          g.fillStyle = '#fff';
          g.beginPath();
          g.arc(p[0], p[1], R * 0.045, 0, 7);
          g.fill();
          g.globalAlpha = 1;
          g.beginPath();
          g.arc(p[0], p[1], R * 0.021, 0, 7);
          g.fill();
        }
      });
      g.globalAlpha = 1;
    };
    const loop = (t: number) => {
      draw(t);
      if (seen && move) raf = requestAnimationFrame(loop);
    };
    fit();
    raf = requestAnimationFrame(loop);
    const ro = new ResizeObserver(() => {
      fit();
      draw(performance.now());
    });
    ro.observe(c);
    const io = new IntersectionObserver(([e]) => {
      const was = seen;
      seen = !!e?.isIntersecting;
      if (seen && !was) raf = requestAnimationFrame(loop);
    });
    io.observe(c);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [move, landColour, r1, r2]);
  return <canvas ref={ref} aria-hidden className={cn('aspect-square w-full', className)} />;
}
