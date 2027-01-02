import type { Off } from './mount';

const KEY = 's360-statistics';
/** Google is asked nothing and told nothing before somebody says yes. The answer can be changed in the footer. */
export function consent(root: ParentNode): Off {
  const box = root.querySelector<HTMLElement>('[data-consent]');
  const again = root.querySelector<HTMLElement>('[data-consent-open]');
  if (!box) return;
  const load = () => {
    const w = window as unknown as { dataLayer: unknown[]; s360stats?: boolean };
    if (w.s360stats) return;
    w.s360stats = true;
    w.dataLayer ??= [];
    const { ga4, gtm } = box.dataset;
    const add = (src: string) =>
      document.head.append(Object.assign(document.createElement('script'), { async: true, src }));
    if (gtm) {
      w.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      add(`https://www.googletagmanager.com/gtm.js?id=${gtm}`);
    }
    if (ga4) {
      // gtag wants the arguments object itself, not an array.
      // eslint-disable-next-line prefer-rest-params
      const tag = function (..._: unknown[]) {
        w.dataLayer.push(arguments);
      };
      tag('js', new Date());
      tag('config', ga4);
      add(`https://www.googletagmanager.com/gtag/js?id=${ga4}`);
    }
  };
  let answer: string | null = null;
  try {
    answer = localStorage.getItem(KEY);
  } catch {}
  if (answer === 'yes') load();
  box.hidden = !!answer;
  if (again) again.hidden = false;
  const click = (e: Event) => {
    const v = (e.target as HTMLButtonElement).closest('button')?.value;
    if (!v) return;
    const before = answer;
    answer = v;
    try {
      localStorage.setItem(KEY, v);
    } catch {}
    box.hidden = true;
    if (v === 'yes') load();
    else if (before === 'yes') location.reload();
  };
  const open = () => {
    box.hidden = false;
    box.querySelector('button')?.focus();
  };
  box.addEventListener('click', click);
  again?.addEventListener('click', open);
  return () => {
    box.removeEventListener('click', click);
    again?.removeEventListener('click', open);
  };
}
