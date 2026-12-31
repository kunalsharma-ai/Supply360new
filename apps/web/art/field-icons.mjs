// writes the icons of form fields into CSS, from the lucide icons that are installed
import fs from 'fs';
const I = new URL('../node_modules/', import.meta.url).pathname + 'lucide-react/dist/esm/icons/';
const use = {
  mail: ['[type=email]', 'mail'],
  lock: ['[type=password]', 'lock-keyhole'],
  link: ['[type=url]', 'link'],
  phone: ['[type=tel]', 'phone'],
  number: ['[type=number]', 'hash'],
  person: ["[data-icon='person']", 'user-round'],
  building: ["[data-icon='building']", 'building-complex'],
  clock: ["[data-icon='clock']", 'clock'],
  globe: ["[data-icon='globe']", 'globe'],
  folder: ["[data-icon='folder']", 'folder-kanban'],
  tag: ["[data-icon='tag']", 'tag'],
  note: ["[data-icon='note']", 'notebook-pen'],
  palette: ["[data-icon='palette']", 'palette'],
  server: ["[data-icon='server']", 'server'],
  people: ["[data-icon='people']", 'users-round'],
  bell: ["[data-icon='bell']", 'bell'],
  list: ["[data-icon='list']", 'list-checks'],
  points: ["[data-icon='points']", 'gift'],
  language: ["[data-icon='language']", 'languages'],
};
let out = '';
for (const [, [sel, n]] of Object.entries(use)) {
  const m = await import(I + n + '.mjs');
  const { node } = m.__iconData;
  const body = node
    .map(([t, a]) => {
      const { key, ...r } = a;
      return `<${t} ${Object.entries(r)
        .map(([k, v]) => `${k}='${v}'`)
        .join(' ')}/>`;
    })
    .join('');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23808aa3' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${body}</svg>`;
  out += `.field${sel}:not(.has-icon) {\n  --field-icon: url("data:image/svg+xml,${svg.replace(/</g, '%3C').replace(/>/g, '%3E')}");\n}\n`;
}
const sels = Object.values(use)
  .map((x) => x[0])
  .join(', ');
const css = `/* ---------- Icons inside form fields: by type, or by \`data-icon\`. Made by art/field-icons.mjs from lucide. ---------- */\n${out}.field:is(${sels}):not(.has-icon) {\n  padding-left: 2.6rem;\n  background-image: var(--field-icon);\n  background-repeat: no-repeat;\n  background-position: 0.875rem 50%;\n}\n.select.field:is(${sels}):not(.has-icon) {\n  background-image:\n    linear-gradient(45deg, transparent 50%, var(--accent) 50%), linear-gradient(-45deg, transparent 50%, var(--accent) 50%),\n    var(--field-icon);\n  background-size:\n    6px 6px,\n    6px 6px,\n    16px 16px;\n  background-position:\n    right 20px top calc(50% + 1px),\n    right 14px top calc(50% + 1px),\n    0.875rem 50%;\n}\n`;
fs.writeFileSync(new URL('../src/app/field-icons.css', import.meta.url), css);
