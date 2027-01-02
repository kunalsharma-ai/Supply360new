import { calculator } from './calculator';
import { consent } from './consent';
import { dots, story } from './dots';
import { faq } from './faq';
import { film } from './film';
import { form } from './form';
import { globe, reveal, tabs } from './motion';
import { tour } from './tour';
import { zoom } from './zoom';

export type Off = (() => void) | void;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Brings a page to life. Returns what puts it to sleep again. */
export function mount(root: ParentNode) {
  const offs: Off[] = [];
  // One broken part must not take the others with it.
  for (const f of [dots, story, tabs, film, zoom, tour, calculator, faq, form, consent, globe, reveal, menu])
    try {
      offs.push(f(root));
    } catch (e) {
      console.error(e);
    }
  return () => offs.forEach((f) => f?.());
}

function menu(root: ParentNode): Off {
  const m = root.querySelector<HTMLDetailsElement>('[data-menu]');
  if (!m) return;
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && m.open) {
      m.open = false;
      m.querySelector('summary')?.focus();
    }
  };
  const out = (e: MouseEvent) => {
    if (m.open && (!m.contains(e.target as Node) || (e.target as Element).closest('a'))) m.open = false;
  };
  const lock = () => document.documentElement.classList.toggle('menu-open', m.open);
  document.addEventListener('keydown', key);
  document.addEventListener('click', out);
  m.addEventListener('toggle', lock);
  return () => {
    document.removeEventListener('keydown', key);
    document.removeEventListener('click', out);
    m.removeEventListener('toggle', lock);
    document.documentElement.classList.remove('menu-open');
  };
}
