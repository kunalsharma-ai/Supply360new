import type { Off } from './mount';

/** Finds questions while you type. */
export function faq(root: ParentNode): Off {
  const box = root.querySelector<HTMLInputElement>('[data-search]');
  if (!box) return;
  const say = root.querySelector('[data-found]')!;
  const items = [...root.querySelectorAll<HTMLElement>('[data-list] details, [data-list] [data-word]')];
  const groups = [...root.querySelectorAll<HTMLElement>('[data-group]')];
  const run = () => {
    const words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    for (const d of items) {
      const hit = words.every((w) => d.textContent!.toLowerCase().includes(w));
      d.hidden = !hit;
      n += Number(hit);
    }
    for (const g of groups) g.hidden = !g.querySelector('details:not([hidden]), [data-word]:not([hidden])');
    say.textContent = !words.length ? '' : n ? `${n} found` : 'Nothing found. Try another word, or write to us.';
  };
  box.closest<HTMLElement>('[hidden]')?.removeAttribute('hidden');
  box.addEventListener('input', run);
  return () => box.removeEventListener('input', run);
}
