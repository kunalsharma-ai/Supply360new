// Writes src/icons.ts: the lucide icons the website and the film turn into dots, each as one path. Run after a lucide
// update: node scripts/icons.mjs
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';

const NAMES =
  `users rocket mail clock folder-kanban user-search shield-check chart-column bell-ring gift rotate-ccw-clock bot
workflow network file-spreadsheet globe heart-pulse briefcase-business building-complex check calculator radar lock send
badge-check languages book-open message-circle-question-mark hand-coins`.split(/\s+/);
const web = createRequire(new URL('../../../apps/web/package.json', import.meta.url));
const dir = `${dirname(web.resolve('lucide-react/package.json'))}/dist/esm/icons/`;
const f = (v) => Number(v ?? 0);
const shape = ([tag, a]) => {
  // A small m starts from the end of the path before it once they are joined.
  if (tag === 'path') return a.d.replace(/^m/, 'M0 0m');
  const ring = (cx, cy, rx, ry) =>
    `M${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}Z`;
  if (tag === 'circle') return ring(f(a.cx), f(a.cy), f(a.r), f(a.r));
  if (tag === 'ellipse') return ring(f(a.cx), f(a.cy), f(a.rx), f(a.ry));
  if (tag === 'line') return `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`;
  if (tag === 'rect') {
    const [x, y, w, h, r] = [f(a.x), f(a.y), f(a.width), f(a.height), f(a.rx)];
    const c = `a${r} ${r} 0 0 1`;
    return `M${x + r} ${y}h${w - 2 * r}${c} ${r} ${r}v${h - 2 * r}${c} ${-r} ${r}h${2 * r - w}${c} ${-r} ${-r}v${2 * r - h}${c} ${r} ${-r}Z`;
  }
  return `M${a.points}${tag === 'polygon' ? 'Z' : ''}`;
};
const out = {};
for (const n of NAMES) {
  const { __iconData } = await import(`${dir}${n}.mjs`);
  out[n] = __iconData.node.map(shape).join('');
}
writeFileSync(
  new URL('../src/icons.ts', import.meta.url),
  `// Made by scripts/icons.mjs from lucide (ISC licence). Each is drawn with a line on a square of 24.\nexport const ICONS = ${JSON.stringify(out, null, 2)} as const;\nexport type IconName = keyof typeof ICONS;\n`,
);
