import type { Off } from './mount';

const WRONG = 'This did not reach us. Please try again in a minute.';
/** The contact form: says what is missing at the field, sends, and says that it arrived. */
export function form(root: ParentNode): Off {
  const f = root.querySelector<HTMLFormElement>('[data-enquiry]');
  if (!f) return;
  const say = f.querySelector<HTMLElement>('[data-say]')!;
  const fields = () => [...f.querySelectorAll<HTMLInputElement>('input, select, textarea')];
  const mark = (name: string, text: string) => {
    const el = f.elements.namedItem(name) as HTMLInputElement | null;
    const note = f.querySelector(`#e-${name}`);
    if (note) note.textContent = text;
    el?.toggleAttribute('aria-invalid', !!text);
    if (text) el?.setAttribute('aria-invalid', 'true');
  };
  const check = (el: HTMLInputElement) => {
    const v = el.value.trim();
    const t =
      el.name === 'name' && v.length < 2
        ? 'Enter your name'
        : el.name === 'email' && !/^\S+@\S+\.\S{2,}$/.test(v)
          ? 'Enter a full e-mail address'
          : el.name === 'message' && v.length < 10
            ? 'Tell a little more, at least 10 characters'
            : '';
    mark(el.name, t);
    return !t;
  };
  const leave = (e: Event) => {
    const el = e.target as HTMLInputElement;
    if (el.value || el.hasAttribute('aria-invalid')) check(el);
  };
  // A message goes as soon as the words are right. If it waited until the field is left, pressing Send would move the
  // button away under the finger.
  const type = (e: Event) => {
    const el = e.target as HTMLInputElement;
    if (el.hasAttribute('aria-invalid')) check(el);
  };
  const send = async (e: Event) => {
    e.preventDefault();
    const bad = fields().filter((el) => !check(el));
    if (bad.length) return bad[0]!.focus();
    const button = f.querySelector<HTMLButtonElement>('button[type=submit]')!;
    button.disabled = true;
    say.textContent = 'Sending';
    say.className = '';
    try {
      const r = await fetch(f.action, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-s360-csrf': '1' },
        body: JSON.stringify({ ...Object.fromEntries(new FormData(f)), page: location.pathname }),
      });
      if (r.ok) {
        f.classList.add('sent');
        say.textContent = 'Thank you, it has arrived. We answer by mail.';
        say.className = 'good';
        f.reset();
        say.focus();
      } else {
        const b = (await r.json().catch(() => ({}))) as { detail?: string };
        say.textContent =
          r.status === 429
            ? 'That was a lot of messages. Please wait a few minutes.'
            : r.status < 500 && b.detail
              ? b.detail
              : WRONG;
        say.className = 'bad';
      }
    } catch {
      say.textContent = WRONG;
      say.className = 'bad';
    }
    button.disabled = false;
  };
  f.noValidate = true;
  f.addEventListener('submit', send);
  f.addEventListener('focusout', leave);
  f.addEventListener('input', type);
  return () => {
    f.removeEventListener('submit', send);
    f.removeEventListener('focusout', leave);
    f.removeEventListener('input', type);
  };
}
