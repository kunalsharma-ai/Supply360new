import { type Board, createBoard, type Shape, type Travel } from '@s360/brand/engine';
import { ICONS, type IconName } from '@s360/brand/icons';
import { calm, type Off } from './mount';

const shape = (s: string | { icon?: IconName; text?: string; bars?: number[] }): Shape =>
  typeof s === 'string'
    ? { kind: s as 'map' | 'rings' }
    : s.icon
      ? { kind: 'path', path: new Path2D(ICONS[s.icon]) }
      : s.bars
        ? { kind: 'bars', bars: s.bars }
        : { kind: 'text', text: s.text ?? '' };

/** Boards start when they come near the screen, and after the first paint, so they never hold up the page. */
export function dots(root: ParentNode): Off {
  const boards: Board[] = [];
  const near = new IntersectionObserver(
    (all) => {
      for (const e of all) {
        if (!e.isIntersecting) continue;
        near.unobserve(e.target);
        const cv = e.target as HTMLCanvasElement;
        const b = createBoard(cv, { still: calm(), hold: Number(cv.dataset.hold), rounds: 3 });
        b.show((JSON.parse(cv.dataset.dots!) as []).map(shape), cv.dataset.way as Travel);
        boards.push(b);
      }
    },
    { rootMargin: '120px' },
  );
  root.querySelectorAll<HTMLCanvasElement>('canvas[data-dots]').forEach((c) => near.observe(c));
  return () => {
    near.disconnect();
    boards.forEach((b) => b.stop());
  };
}

/** One project's way: the step in the middle of the screen decides what the dots show and which colour the page has. */
export function story(root: ParentNode): Off {
  const box = root.querySelector<HTMLElement>('[data-story]');
  const cv = box?.querySelector('canvas');
  if (!box || !cv) return;
  const wide = matchMedia('(min-width: 1000px)');
  const steps = [...box.querySelectorAll<HTMLElement>('[data-step]')];
  const marks = [...box.querySelectorAll('[data-mark]')];
  const ways: Travel[] = ['fly', 'rain', 'swirl', 'burst', 'wave', 'march'];
  let board: Board | undefined;
  let at = -1;
  const go = (i: number) => {
    if (i === at || !wide.matches) return;
    at = i;
    const s = steps[i]!;
    box.dataset.hue = s.dataset.step;
    board ??= createBoard(cv, { still: calm(), hold: 1e9, rounds: 1 });
    board.show([{ kind: 'path', path: new Path2D(ICONS[s.dataset.icon as IconName]) }], ways[i % ways.length]!);
    steps.forEach((x, k) => x.classList.toggle('now', k === i));
    marks.forEach((x, k) => x.classList.toggle('now', k === i));
  };
  const look = new IntersectionObserver(
    (all) => {
      for (const e of all) if (e.isIntersecting) go(steps.indexOf(e.target as HTMLElement));
    },
    { rootMargin: '-45% 0px -45% 0px' },
  );
  steps.forEach((s) => look.observe(s));
  return () => {
    look.disconnect();
    board?.stop();
  };
}
