'use client';
import { useEffect } from 'react';
import { useFunMotion } from './use-fun-motion';

/** Cards that can be pressed lean towards the mouse, with a soft light under it. One listener serves them all. */
export function Tilt() {
  const on = useFunMotion();
  useEffect(() => {
    if (!on || !window.matchMedia('(hover: hover)').matches) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest?.<HTMLElement>('.card-lift');
      if (!card) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const b = card.getBoundingClientRect();
        const x = (e.clientX - b.left) / b.width;
        const y = (e.clientY - b.top) / b.height;
        // Wide cards lean less, or their far ends would move too much.
        const k = Math.min(9, 2200 / b.width);
        card.style.setProperty('--px', `${x * 100}%`);
        card.style.setProperty('--py', `${y * 100}%`);
        card.style.setProperty('--rx', `${(0.5 - y) * k}deg`);
        card.style.setProperty('--ry', `${(x - 0.5) * k}deg`);
      });
    };
    document.addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('pointermove', move);
    };
  }, [on]);
  return null;
}
