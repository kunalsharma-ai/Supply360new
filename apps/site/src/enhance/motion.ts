import { linesPath, sPath } from '@s360/brand/logo-shapes';
import { calm, type Off } from './mount';

/** What lies below the screen comes in once it is reached. Nothing that is already visible is ever hidden. */
export function reveal(root: ParentNode): Off {
  if (calm()) return;
  const all = [...root.querySelectorAll<HTMLElement>('[data-in]')].filter(
    (e) => e.getBoundingClientRect().top > innerHeight,
  );
  all.forEach((e) => e.classList.add('wait'));
  const look = new IntersectionObserver(
    (es) => {
      for (const e of es)
        if (e.isIntersecting || e.boundingClientRect.top < 0) {
          e.target.classList.remove('wait');
          look.unobserve(e.target);
        }
    },
    { rootMargin: '0px 0px -12% 0px' },
  );
  all.forEach((e) => look.observe(e));
  return () => {
    look.disconnect();
    all.forEach((e) => e.classList.remove('wait'));
  };
}

/** The globe of the logo turns once when the page opens and when the mouse comes by. */
export function globe(root: ParentNode): Off {
  if (calm()) return;
  const ball = root.querySelector('.top [data-globe]');
  if (!ball) return;
  const [lines, front, behind] = ball.children;
  let frame = 0;
  const turn = () => {
    if (frame) return;
    const from = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, now - from) / 1700);
      const spin = (1 - (1 - k) ** 3) * Math.PI * 2;
      lines!.setAttribute('d', linesPath(spin));
      front!.setAttribute('d', sPath(spin));
      behind!.setAttribute('d', sPath(spin + Math.PI));
      frame = k < 1 ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
  };
  const logo = ball.closest('a')!;
  logo.addEventListener('pointerenter', turn);
  const first = setTimeout(turn, 900);
  return () => {
    clearTimeout(first);
    cancelAnimationFrame(frame);
    logo.removeEventListener('pointerenter', turn);
  };
}

/** Tabs with arrow keys. With data-auto they move on by themselves until somebody touches them. */
export function tabs(root: ParentNode): Off {
  const offs = [...root.querySelectorAll<HTMLElement>('[data-tabs]')].map((box) => {
    const list = [...box.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    const panels = list.map((t) => document.getElementById(t.getAttribute('aria-controls')!)!);
    let now = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    const show = (i: number, focus?: boolean) => {
      now = (i + list.length) % list.length;
      list.forEach((t, k) => {
        t.setAttribute('aria-selected', String(k === now));
        t.tabIndex = k === now ? 0 : -1;
        panels[k]!.classList.toggle('on', k === now);
        panels[k]!.inert = k !== now;
      });
      const t = list[now]!;
      if (focus) t.focus({ preventScroll: true });
      const strip = t.parentElement!;
      if (strip.scrollWidth > strip.clientWidth)
        strip.scrollTo({ left: t.offsetLeft - strip.clientWidth / 2 + t.offsetWidth / 2, behavior: 'smooth' });
    };
    const stop = () => {
      clearInterval(timer);
      box.classList.remove('auto');
    };
    const click = (e: Event) => {
      const i = list.indexOf((e.target as Element).closest('button')!);
      if (i >= 0) show(i);
    };
    const key = (e: KeyboardEvent) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d || !list.includes(e.target as HTMLButtonElement)) return;
      e.preventDefault();
      show(now + d, true);
    };
    box.addEventListener('click', click);
    box.addEventListener('keydown', key);
    for (const ev of ['pointerdown', 'keydown', 'focusin'] as const) box.addEventListener(ev, stop);
    show(0);
    let seen: IntersectionObserver | undefined;
    if (box.dataset.auto && !calm()) {
      box.classList.add('auto');
      let visible = false;
      seen = new IntersectionObserver(([e]) => (visible = e!.isIntersecting), { threshold: 0.3 });
      seen.observe(box);
      timer = setInterval(() => visible && !document.hidden && !box.matches(':hover') && show(now + 1), 5000);
    }
    return () => {
      stop();
      seen?.disconnect();
      box.removeEventListener('click', click);
      box.removeEventListener('keydown', key);
    };
  });
  return () => offs.forEach((f) => f());
}
