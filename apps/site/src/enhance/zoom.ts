import type { Off } from './mount';

/** A window over the page. It closes with Escape, with its button and with a press beside it. */
export function overlay(className: string, label: string, inside: HTMLElement, done?: () => void) {
  const d = document.createElement('dialog');
  d.className = `over ${className}`;
  d.setAttribute('aria-label', label);
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'over-close';
  x.textContent = 'Close';
  x.addEventListener('click', () => d.close());
  d.append(x, inside);
  d.addEventListener('click', (e) => e.target === d && d.close());
  d.addEventListener('close', () => {
    done?.();
    d.remove();
  });
  document.body.append(d);
  d.showModal();
  return d;
}

/** Press a screen to see it large; on a small screen it can be pushed around. */
export function zoom(root: ParentNode): Off {
  const click = (e: Event) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-zoom]');
    if (!a || (e as MouseEvent).metaKey || (e as MouseEvent).ctrlKey) return;
    e.preventDefault();
    const small = a.querySelector('img')!;
    const box = document.createElement('div');
    box.className = 'zoom-box';
    box.tabIndex = 0;
    const img = new Image();
    img.src = a.getAttribute('href')!;
    img.alt = small.alt;
    img.width = small.width;
    img.height = small.height;
    img.style.aspectRatio = `${small.getAttribute('width')} / ${small.getAttribute('height')}`;
    const text = document.createElement('p');
    text.textContent = small.alt;
    box.append(img);
    const all = document.createElement('div');
    all.append(box, text);
    overlay('over-zoom', 'The screen, larger', all);
  };
  root.addEventListener('click', click);
  return () => root.removeEventListener('click', click);
}
