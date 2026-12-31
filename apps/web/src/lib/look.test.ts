import { describe, expect, it } from 'vitest';
import { mix, ratio } from './colour';
import {
  DEFAULT_LOOK,
  lookVars,
  parseLook,
  sectionVars,
  SECTION_HUES,
  THEMES,
  type Look,
  type Mode,
  type Section,
} from './look';

const hexes = (s: string) => s.match(/#[0-9a-f]{6}/g) ?? [];
const looks: [string, Look][] = THEMES.flatMap((t) => [
  [t.name, { ...DEFAULT_LOOK, theme: t.id }],
  [
    `${t.name}, everything turned up`,
    { ...DEFAULT_LOOK, theme: t.id, gradient: 100, glass: 100, border: 100, shadow: 100 },
  ],
  [
    `${t.name}, awkward own colours`,
    { ...DEFAULT_LOOK, theme: t.id, accent: '#ffee00', button: '#fafafa', menuColour: '#ffd6e0', menu: 'dark' },
  ],
  [`${t.name}, light menu`, { ...DEFAULT_LOOK, theme: t.id, menu: 'light', charts: 'calm', accent: '#111111' }],
]);

describe('every look can be read', () => {
  for (const mode of ['light', 'dark'] as Mode[])
    for (const [name, look] of looks)
      it(`${name} (${mode})`, () => {
        const v = lookVars(look, mode) as Record<string, string>;
        const t = THEMES.find((x) => x.id === look.theme)!;
        const wash = Number(v['--wash-1']!.match(/\/ ([\d.]+)/)![1]);
        const grounds = [
          v['--bg']!,
          v['--surface']!,
          v['--surface-2']!,
          v['--surface-3']!,
          ...t.g.map((c) => mix(v['--bg']!, c, wash)),
        ];
        for (const s of grounds) {
          expect(ratio(v['--text']!, s)).toBeGreaterThanOrEqual(7);
          for (const c of ['--text-muted', '--accent', '--success', '--warning', '--danger', '--info']) {
            expect(ratio(v[c]!, s), `${c} on ${s}`).toBeGreaterThanOrEqual(4.5);
            if (c !== '--text-muted')
              expect(ratio(v[c]!, mix(s, v[c]!, 0.15)), `${c} on its tint`).toBeGreaterThanOrEqual(4.5);
          }
        }
        for (const c of ['--accent', '--accent-strong'])
          expect(ratio(v['--accent-contrast']!, v[c]!)).toBeGreaterThanOrEqual(4.5);
        for (const c of hexes(v['--btn']!)) expect(ratio('#ffffff', c)).toBeGreaterThanOrEqual(4.5);
        expect(ratio(v['--pop-ink']!, v['--pop']!)).toBeGreaterThanOrEqual(4.5);
        for (const s of ['home', ...Object.keys(SECTION_HUES)] as Section[]) {
          const p = { ...v, ...sectionVars(s, look, mode) } as Record<string, string>;
          for (const c of ['--panel', '--btn-1'])
            expect(ratio('#ffffff', p[c]!), `white on ${c}`).toBeGreaterThanOrEqual(4.5);
          for (const g of grounds) expect(ratio(p['--accent']!, g), `accent of ${s}`).toBeGreaterThanOrEqual(4.5);
          expect(ratio(p['--panel-hot']!, p['--panel']!)).toBeGreaterThanOrEqual(4.5);
          for (const w of ['--menu-text', '--menu-muted', '--hot'])
            expect(ratio(p[w]!, p['--menu']!), `${w} on the menu of ${s}`).toBeGreaterThanOrEqual(4.5);
        }
      });
});

it('has the ten themes, and ignores a broken cookie', () => {
  expect(THEMES.map((t) => t.name)).toHaveLength(10);
  expect(parseLook('{"theme":"ocean"}')).toBeNull();
  expect(parseLook('nonsense')).toBeNull();
  // A look of an earlier design keeps light or dark, and takes the new colours.
  const { v: _, ...old } = { ...DEFAULT_LOOK, theme: 'ocean', mode: 'dark', menu: 'light' };
  expect(parseLook(JSON.stringify(old))).toEqual({ ...DEFAULT_LOOK, mode: 'dark' });
  expect(parseLook(JSON.stringify(DEFAULT_LOOK))).toEqual(DEFAULT_LOOK);
});
