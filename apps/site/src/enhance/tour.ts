import type { Off } from './mount';

/** The guided demo: one stop at a time, with the part of the screen that matters lit up. */
export function tour(root: ParentNode): Off {
  const box = root.querySelector<HTMLElement>('[data-tour]');
  if (!box) return;
  const stops = [...box.querySelectorAll<HTMLElement>('[data-stop]')];
  const marks = [...box.querySelectorAll<HTMLButtonElement>('[data-go]')];
  const [back, next] = [
    box.querySelector<HTMLButtonElement>('[data-back]')!,
    box.querySelector<HTMLButtonElement>('[data-next]')!,
  ];
  let now = 0;
  const show = (i: number) => {
    now = Math.max(0, Math.min(stops.length - 1, i));
    stops.forEach((s, k) => {
      s.classList.toggle('on', k === now);
      s.inert = k !== now;
    });
    marks.forEach((m, k) => (k === now ? m.setAttribute('aria-current', 'step') : m.removeAttribute('aria-current')));
    back.disabled = now === 0;
    next.textContent = now === stops.length - 1 ? 'Start again' : 'Next';
    // The next picture is there before it is asked for.
    stops[now + 1]?.querySelector('img')?.setAttribute('loading', 'eager');
  };
  box.classList.add('live');
  const click = (e: Event) => {
    const b = (e.target as Element).closest('button');
    if (b === back) show(now - 1);
    else if (b === next) show(now === stops.length - 1 ? 0 : now + 1);
    else if (b?.dataset.go) show(Number(b.dataset.go));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') show(now + 1);
    if (e.key === 'ArrowLeft') show(now - 1);
  };
  box.addEventListener('click', click);
  box.addEventListener('keydown', key);
  show(0);
  return () => {
    box.removeEventListener('click', click);
    box.removeEventListener('keydown', key);
  };
}
