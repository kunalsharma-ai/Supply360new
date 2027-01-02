import { sitePage } from '@s360/contracts';

/** Home, then every page above this one. */
export function crumbs(path: string) {
  const out = [{ path: '/', name: 'Home' }];
  const bits = path.split('/').filter(Boolean);
  bits.forEach((_, i) => {
    const p = sitePage('/' + bits.slice(0, i + 1).join('/'));
    if (p) out.push({ path: p.path, name: p.name });
  });
  return out;
}
