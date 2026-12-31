import { DEFAULT_LOOK, Look, type LookTheme } from '@s360/contracts';
import { alpha, isLightColour, mix, ratio, readable, underWhite, type Hex } from './colour';

export { DEFAULT_LOOK };
export type { Look, LookTheme };
export type Mode = 'light' | 'dark';

export interface ThemeDef {
  id: LookTheme;
  name: string;
  hint: string;
  /** The gradient that gives the theme its mood. */
  g: [Hex, Hex, Hex];
  /** The page in light mode and in dark mode. */
  light: Hex;
  dark: Hex;
  /** Which of the chart colours comes first. */
  chart: number;
}

export const THEMES: readonly ThemeDef[] = [
  {
    id: 'royal',
    name: 'Samp360 Royal',
    hint: 'Royal blue with bright yellow',
    g: ['#1537f5', '#4f74ff', '#ffd23f'],
    light: '#f1f3ff',
    dark: '#080c26',
    chart: 0,
  },
  {
    id: 'ocean',
    name: 'Ocean Blue',
    hint: 'Blue, cyan and white, like clear water',
    g: ['#2563eb', '#06b6d4', '#7dd3fc'],
    light: '#edf5ff',
    dark: '#061226',
    chart: 0,
  },
  {
    id: 'aurora',
    name: 'Aurora',
    hint: 'Purple, pink and blue northern lights',
    g: ['#7c3aed', '#ec4899', '#3b82f6'],
    light: '#f8f3ff',
    dark: '#0e0a22',
    chart: 6,
  },
  {
    id: 'emerald',
    name: 'Emerald',
    hint: 'Green and teal with a touch of gold',
    g: ['#059669', '#14b8a6', '#eab308'],
    light: '#ecfaf4',
    dark: '#04140f',
    chart: 2,
  },
  {
    id: 'sunset',
    name: 'Sunset',
    hint: 'Orange, coral, pink and purple',
    g: ['#f97316', '#f43f6e', '#9333ea'],
    light: '#fff5ef',
    dark: '#190b15',
    chart: 1,
  },
  {
    id: 'cyber',
    name: 'Cyber Tech',
    hint: 'Electric blue and violet',
    g: ['#0ea5ff', '#8b5cf6', '#22d3ee'],
    light: '#eef3ff',
    dark: '#04060f',
    chart: 0,
  },
  {
    id: 'arctic',
    name: 'Arctic Glass',
    hint: 'Ice blue, white and clear glass',
    g: ['#0284c7', '#38bdf8', '#c7d2fe'],
    light: '#f1f9ff',
    dark: '#081620',
    chart: 2,
  },
  {
    id: 'midnight',
    name: 'Midnight Luxury',
    hint: 'Charcoal, indigo and metallic gold',
    g: ['#312e81', '#4f46e5', '#d4af37'],
    light: '#f5f4f1',
    dark: '#0d0d13',
    chart: 6,
  },
  {
    id: 'nature',
    name: 'Nature Flow',
    hint: 'Forest green, turquoise and soft sand',
    g: ['#15803d', '#14b8a6', '#c8b88a'],
    light: '#f4f6ee',
    dark: '#09130c',
    chart: 5,
  },
  {
    id: 'cosmic',
    name: 'Cosmic',
    hint: 'Deep purple, magenta and blue',
    g: ['#6d28d9', '#d946ef', '#2563eb'],
    light: '#f9f1ff',
    dark: '#0d0619',
    chart: 4,
  },
];
export const themeOf = (id: LookTheme) => THEMES.find((t) => t.id === id) ?? THEMES[0]!;

/** Eight chart colours whose neighbours stay apart for colour-blind people too, checked for light and dark pages. */
const CHART: Record<Mode, Hex[]> = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
};

export type Section = 'home' | 'projects' | 'people' | 'questions' | 'automation' | 'reports' | 'settings' | 'help';
/**
 * Each section has a colour of its own: the panel, a brighter step of it, and the light one for what is hot. Home takes
 * the theme's own.
 */
export const SECTION_HUES: Record<Exclude<Section, 'home'>, [Hex, Hex, Hex]> = {
  projects: ['#4a17c9', '#7b4dff', '#c6ff4f'],
  people: ['#00685c', '#00a592', '#ffd23f'],
  questions: ['#a3126f', '#e0359f', '#ffe14d'],
  automation: ['#b23006', '#ff6a33', '#ffe27a'],
  reports: ['#0b1240', '#1f7cff', '#5ce1ff'],
  settings: ['#2b3350', '#6b7bb0', '#b9c6ff'],
  help: ['#0a6b35', '#1fb562', '#e2ff5c'],
};

export type Vars = Record<`--${string}`, string>;

const STATUS: Record<Mode, Record<'success' | 'warning' | 'danger' | 'info', Hex>> = {
  light: { success: '#04634a', warning: '#804000', danger: '#ab142d', info: '#1a55c4' },
  dark: { success: '#4ade80', warning: '#fbbf24', danger: '#fb8a94', info: '#7cb8ff' },
};

/** The surfaces of a page, and the worst places a word can stand on. */
function groundsOf(look: Look, mode: Mode) {
  const t = themeOf(look.theme);
  const dark = mode === 'dark';
  const g1 = t.g[0];
  const bg = dark ? t.dark : t.light;
  const surface = dark ? mix(mix(t.dark, g1, 0.05), '#ffffff', 0.045) : '#ffffff';
  const surface2 = dark ? mix(surface, mix(g1, '#ffffff', 0.4), 0.06) : mix('#ffffff', t.light, 0.72);
  const surface3 = dark ? mix(surface, mix(g1, '#ffffff', 0.4), 0.14) : mix(t.light, g1, 0.07);
  // The strongest the colours behind the page get.
  const wash = look.background === 'plain' ? 0 : (look.gradient / 100) * (dark ? 0.3 : 0.24);
  const all = [bg, surface, surface2, surface3, ...t.g.map((c) => mix(bg, c, wash))];
  const ink = dark ? '#ffffff' : '#000000';
  // Coloured words also stand on a tint of themselves (badges, chosen rows).
  const word = (c: Hex) => readable(c, (v) => [...all, ...all.map((s) => mix(s, v, 0.16))], ink);
  return { bg, surface, surface2, surface3, wash, all, ink, word } as const;
}
function accentVars(accent: Hex, ink: '#ffffff' | '#000000'): Vars {
  const on = ratio('#ffffff', accent) >= 4.5 ? '#ffffff' : '#06101f';
  return {
    '--accent': accent,
    '--accent-strong': readable(mix(accent, ink, 0.16), () => [on], on === '#ffffff' ? '#000000' : '#ffffff'),
    '--accent-contrast': on,
    '--ring': accent,
  };
}

/**
 * Every colour of the app for one person's look. Text colours are moved until they read (4.6:1) on every surface
 * they can stand on, the soft colours of the page behind glass included, so no choice can make a page unreadable.
 */
export function lookVars(look: Look, mode: Mode): Vars {
  const t = themeOf(look.theme);
  const dark = mode === 'dark';
  const [g1, g2, g3] = t.g;
  const grad = look.gradient / 100;
  const { bg, surface, surface2, surface3, wash, all: grounds, ink, word } = groundsOf(look, mode);
  const edge = look.border / 100;
  const border = dark
    ? mix(surface, mix(g1, '#ffffff', 0.55), 0.05 + edge * 0.26)
    : mix('#ffffff', mix(g1, '#475569', 0.55), 0.05 + edge * 0.27);

  const text = dark ? '#eef3ff' : mix(t.dark, '#0b1240', 0.7);
  const muted = readable(dark ? mix(text, t.dark, 0.3) : mix(text, t.light, 0.34), () => grounds, ink, 4.8);
  const accent = word(look.accent ?? (dark ? mix(g1, '#ffffff', 0.35) : g1));
  const st = STATUS[mode];

  const own = look.button;
  const btn = own
    ? [own, mix(own, isLightColour(own) ? '#000000' : '#ffffff', 0.12)]
    : [look.accent ?? g1, look.accent ? mix(look.accent, g2, 0.45) : g2];
  const [b1, b2] = btn.map((c) => underWhite(mix(btn[0]!, c!, grad))) as [Hex, Hex];

  const menu = menuVars(look, mode, t, { surface, text, muted, border, accent });
  const shade = dark ? '#000000' : mix(g1, '#0f172a', 0.72);
  const sh = (look.shadow / 100) * (dark ? 0.75 : 0.36);
  const clear = look.cards === 'glass' ? (look.glass / 100) * (dark ? 0.5 : 0.42) : 0;
  const start = look.charts === 'theme' ? t.chart : 0;
  const calm = [0.05, 0.3, 0.52, 0.7].map((k) => mix(dark ? mix(accent, '#ffffff', 0.1) : accent, surface, k));
  const chart = (i: number) => (look.charts === 'calm' ? calm[i % 4]! : CHART[mode][(start + i) % 8]!);

  return {
    '--bg': bg,
    '--surface': surface,
    '--surface-2': surface2,
    '--surface-3': surface3,
    '--border': border,
    '--text': text,
    '--text-muted': muted,
    ...accentVars(accent, ink),
    '--success': word(st.success),
    '--warning': word(st.warning),
    '--danger': word(st.danger),
    '--info': word(st.info),
    '--g1': g1,
    '--g2': g2,
    '--g3': g3,
    '--btn': `linear-gradient(120deg, ${b1}, ${b2})`,
    '--btn-1': b1,
    '--btn-2': b2,
    '--btn-glow': alpha(b1, 0.2 + sh * 0.9),
    // What a button turns into under the mouse: the light colour of the theme, with dark words on it.
    '--pop': readable(g3, () => [INK], '#ffffff', 7),
    '--pop-ink': INK,
    '--wash-1': alpha(g1, wash),
    '--wash-2': alpha(g2, wash),
    '--wash-3': alpha(g3, wash),
    '--card': clear ? alpha(surface, 1 - clear) : surface,
    '--card-edge': alpha('#ffffff', dark ? 0.09 : 0.85),
    '--blur': `${Math.round(clear ? 6 + look.glass * 0.2 : 0)}px`,
    '--header':
      look.header === 'glass' ? alpha(bg, 0.94) : look.header === 'tint' ? mix(surface, g1, dark ? 0.2 : 0.09) : bg,
    '--shadow-sm': `0 1px 2px ${alpha(shade, sh * 0.35)}, 0 6px 18px -10px ${alpha(shade, sh * 0.9)}`,
    '--shadow-lg': `0 2px 4px ${alpha(shade, sh * 0.25)}, 0 24px 48px -20px ${alpha(shade, Math.min(1, sh * 1.7))}`,
    '--glow': `0 10px 26px -12px ${alpha(b1, 0.25 + sh)}`,
    '--soft-hi': alpha('#ffffff', dark ? 0.05 : 0.95),
    '--soft-lo': alpha(shade, dark ? 0.55 * (look.shadow / 100 + 0.3) : 0.07 + sh * 0.35),
    ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`--chart-${i + 1}`, chart(i)])),
    ...menu,
  };
}

/** Dark words on the light colours. */
const INK = '#0b1240';

type MenuColours = { surface: Hex; text: Hex; muted: Hex; border: Hex; accent: Hex };
/** The panel with the menu: in the colour of the section, dark, light, or a colour of one's own. */
function menuVars(look: Look, mode: Mode, t: ThemeDef, c: MenuColours): Vars {
  if (look.menu === 'light' && !look.menuColour)
    return {
      '--menu': c.surface,
      '--menu-text': c.text,
      '--menu-muted': c.muted,
      '--menu-hover': alpha(c.accent, 0.09),
      '--menu-border': c.border,
      '--hot': c.accent,
    };
  return panelVars(look.menuColour ?? (look.menu === 'dark' ? mix(INK, t.g[0], 0.06) : t.g[0]), t.g[2], mode);
}
/** A coloured panel deep enough for white words, with quieter ones and a hot colour that read on it too. */
function panelVars(colour: Hex, hot: Hex, mode: Mode): Vars {
  // A deep colour gets lighter on a dark page, or its edge would be lost.
  const deep = ratio('#ffffff', colour) > 12;
  const panel = underWhite(
    mode === 'dark' ? (deep ? mix(colour, '#4f74ff', 0.24) : mix(colour, '#050816', 0.3)) : colour,
    6.4,
  );
  return {
    '--menu': panel,
    '--menu-text': '#ffffff',
    '--menu-muted': readable(mix('#ffffff', panel, 0.2), () => [panel, mix(panel, '#ffffff', 0.12)], '#ffffff', 4.7),
    '--menu-hover': alpha('#ffffff', 0.12),
    '--menu-border': alpha('#ffffff', 0.26),
    '--hot': readable(hot, () => [panel], '#ffffff', 4.7),
  };
}

/** The colours of one section: its panel, and marks in its colour on the page beside it. */
export function sectionVars(section: Section, look: Look, mode: Mode): Vars {
  const t = themeOf(look.theme);
  const [h1, h2, h3] = section === 'home' ? t.g : SECTION_HUES[section];
  // With another theme a little of it goes into each, so the sections stay one family.
  const own = look.theme === DEFAULT_LOOK.theme ? 0 : 0.16;
  const [m1, m2] = [mix(h1, t.g[0], own), mix(h2, t.g[1], own)];
  const panel = panelVars(m1, h3, mode);
  const { ink, word } = groundsOf(look, mode);
  const btn = mode === 'dark' ? underWhite(m2, 4.7) : panel['--menu']!;
  return {
    // On a dark page the deep colour would hardly show.
    '--m1': mode === 'dark' ? m2 : m1,
    '--m2': m2,
    '--m3': h3,
    '--panel': panel['--menu']!,
    '--panel-hot': panel['--hot']!,
    ...(look.menu === 'theme' && !look.menuColour ? panel : {}),
    // Buttons and links follow the section, unless the person chose a colour for them.
    ...(look.accent ? {} : accentVars(word(mode === 'dark' ? mix(m2, '#ffffff', 0.2) : m1), ink)),
    ...(look.accent || look.button
      ? {}
      : {
          '--btn': look.gradient
            ? `linear-gradient(120deg, ${btn}, ${underWhite(mix(btn, m2, look.gradient / 100))})`
            : 'none',
          '--btn-1': btn,
        }),
  };
}

// ───────────────────────────── keeping it ─────────────────────────────

/** A cookie, so the server draws the first page in the right colours and nothing flashes. */
export const LOOK_COOKIE = 's360-look';
export const MODE_COOKIE = 's360-mode';

export function parseLook(raw: string | undefined | null): Look | null {
  if (!raw) return null;
  try {
    const r = Look.safeParse(JSON.parse(raw));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
export const sameLook = (a: Look, b: Look) => JSON.stringify(Look.parse(a)) === JSON.stringify(Look.parse(b));
