'use client';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useFunMotion } from '../fun/use-fun-motion';
import { createBoard, type Board, type Shape, type Travel } from '@s360/brand/engine';

/** What a page asks for: a word or number, the world, bars, rings, or an icon. */
export type Picture =
  { text: string } | { map: true } | { bars: number[] } | { rings: true } | { icon: ReactNode; id: string };

const attr = (el: Element, k: string) => Number(el.getAttribute(k) ?? 0);
/** The lines of an icon as one path, read from the icon itself, so every icon of the app can be a picture of dots. */
function pathOf(svg: Element): Path2D {
  const p = new Path2D();
  for (const el of svg.children) {
    const t = el.tagName;
    if (t === 'path') p.addPath(new Path2D(el.getAttribute('d') ?? ''));
    else if (t === 'circle') {
      const [cx, cy, r] = [attr(el, 'cx'), attr(el, 'cy'), attr(el, 'r')];
      p.moveTo(cx + r, cy);
      p.arc(cx, cy, r, 0, Math.PI * 2);
    } else if (t === 'ellipse') {
      const [cx, cy, rx] = [attr(el, 'cx'), attr(el, 'cy'), attr(el, 'rx')];
      p.moveTo(cx + rx, cy);
      p.ellipse(cx, cy, rx, attr(el, 'ry'), 0, 0, Math.PI * 2);
    } else if (t === 'rect')
      p.roundRect(attr(el, 'x'), attr(el, 'y'), attr(el, 'width'), attr(el, 'height'), attr(el, 'rx'));
    else if (t === 'line') {
      p.moveTo(attr(el, 'x1'), attr(el, 'y1'));
      p.lineTo(attr(el, 'x2'), attr(el, 'y2'));
    } else if (t === 'polyline' || t === 'polygon') p.addPath(new Path2D(`M${el.getAttribute('points') ?? ''}`));
  }
  return p;
}
const keyOf = (p: Picture) => ('icon' in p ? { icon: p.id } : p);

/**
 * A picture made of dots that move from one shape to the next. It is decoration: whatever it shows also stands on the
 * page as text. Its colours are the text colour and `--hot`.
 */
export function Dots({
  pictures,
  travel = 'fly',
  hold = 3600,
  rounds = 2,
  className,
  style,
  onShape,
}: {
  pictures: Picture[];
  travel?: Travel;
  /** How long a shape stays, in milliseconds. */
  hold?: number;
  /** How often it goes through its shapes before it rests. */
  rounds?: number;
  className?: string;
  style?: CSSProperties;
  onShape?: (i: number) => void;
}) {
  const move = useFunMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const icons = useRef<HTMLSpanElement>(null);
  const board = useRef<Board>(null);
  const said = useRef(onShape);
  said.current = onShape;

  useEffect(() => {
    const b = createBoard(canvas.current!, { still: !move, hold, rounds, onShape: (i) => said.current?.(i) });
    board.current = b;
    return () => b.stop();
  }, [move, hold, rounds]);

  const key = JSON.stringify(pictures.map(keyOf));
  useEffect(() => {
    let on = true;
    const drawn = icons.current?.querySelectorAll('svg') ?? [];
    let i = 0;
    const shapes = pictures.map((p): Shape => {
      if ('text' in p) return { kind: 'text', text: p.text };
      if ('bars' in p) return { kind: 'bars', bars: p.bars };
      if ('map' in p) return { kind: 'map' };
      if ('rings' in p) return { kind: 'rings' };
      return { kind: 'path', path: pathOf(drawn[i++]!) };
    });
    // Letters need the page's own font; the wait is over at once when it is there already.
    const ready = shapes.some((s) => s.kind === 'text') ? document.fonts.ready : null;
    if (ready) void ready.then(() => on && board.current?.show(shapes, travel));
    else board.current?.show(shapes, travel);
    return () => {
      on = false;
    };
    // `key` says everything about the pictures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, travel, move, hold, rounds]);

  return (
    <div aria-hidden className={cn('relative', className)} style={style}>
      <canvas ref={canvas} className="dots absolute inset-0 size-full" />
      <span ref={icons} hidden>
        {pictures.map((p) => ('icon' in p ? <span key={p.id}>{p.icon}</span> : null))}
      </span>
    </div>
  );
}
