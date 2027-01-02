import { completesFor, invitesFor, type Sure } from '@/lib/sample';
import type { Off } from './mount';

export function calculator(root: ParentNode): Off {
  const offs = [...root.querySelectorAll<HTMLFormElement>('[data-calc]')].map((f) => {
    const say = (k: string, v: string) => {
      const o = f.querySelector(`[data-out="${k}"]`);
      if (o) o.textContent = v;
    };
    const run = () => {
      const d = new FormData(f);
      const v = (k: string) => Number(d.get(k));
      const completes = completesFor(v('margin'), v('sure') as Sure);
      const r = invitesFor(completes, v('ir'), v('finish'), v('respond'));
      for (const k of ['margin', 'ir', 'finish', 'respond']) say(k, `${v(k)} %`);
      say('fit', String(v('ir')));
      say('completes', completes.toLocaleString('en-US'));
      say('start', r.start.toLocaleString('en-US'));
      say('invite', r.invite.toLocaleString('en-US'));
      f.querySelectorAll('.hundred i').forEach((i, k) => i.classList.toggle('on', k < v('ir')));
    };
    const stay = (e: Event) => e.preventDefault();
    f.addEventListener('input', run);
    f.addEventListener('submit', stay);
    run();
    return () => {
      f.removeEventListener('input', run);
      f.removeEventListener('submit', stay);
    };
  });
  return () => offs.forEach((x) => x());
}
