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
    hint: 'Royal blue, deep navy and calm white',
    g: ['#2448c8', '#4a6fe8', '#a9bdf5'],
    light: '#f5f7fc',
    dark: '#0a1022',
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
/** Each section has its own pair of colours. Home takes the theme's own. */
export const SECTION_HUES: Record<Exclude<Section, 'home'>, [Hex, Hex, Hex]> = {
  projects: ['#b4530a', '#d97706', '#fcd9a0'],
  people: ['#0f766e', '#0d9488', '#a4ede3'],
  questions: ['#8b2f7f', '#b0529f', '#f3cdeb'],
  automation: ['#4338ca', '#6366f1', '#c9d0ff'],
  reports: ['#0369a1', '#0e8fd0', '#b9e4fb'],
  settings: ['#334155', '#64748b', '#cbd5e1'],
  help: ['#15803d', '#22935a', '#bdf0cd'],
};

export type Vars = Record<`--${string}`, string>;

const STATUS: Record<Mode, Record<'success' | 'warning' | 'danger' | 'info', Hex>> = {
  light: { success: '#04634a', warning: '#804000', danger: '#ab142d', info: '#1a55c4' },
  dark: { success: '#4ade80', warning: '#fbbf24', danger: '#fb8a94', info: '#7cb8ff' },
};

/**
 * Every colour of the app for one person's look. Text colours are moved until they read (4.6:1) on every surface
 * they can stand on, the soft colours of the page behind glass included, so no choice can make a page unreadable.
 */
export function lookVars(look: Look, mode: Mode): Vars {
  const t = themeOf(look.theme);
  const dark = mode === 'dark';
  const [g1, g2, g3] = t.g;
  const ink = dark ? '#ffffff' : '#000000';
  const grad = look.gradient / 100;

  const bg = dark ? t.dark : t.light;
  const surface = dark ? mix(mix(t.dark, g1, 0.05), '#ffffff', 0.045) : '#ffffff';
  const surface2 = dark ? mix(surface, mix(g1, '#ffffff', 0.4), 0.06) : mix('#ffffff', t.light, 0.72);
  const surface3 = dark ? mix(surface, mix(g1, '#ffffff', 0.4), 0.14) : mix(t.light, g1, 0.07);
  const edge = look.border / 100;
  const border = dark
    ? mix(surface, mix(g1, '#ffffff', 0.55), 0.05 + edge * 0.26)
    : mix('#ffffff', mix(g1, '#475569', 0.55), 0.05 + edge * 0.27);

  // The strongest the colours behind the page get, and so the worst place text on glass can stand.
  const wash = look.background === 'plain' ? 0 : grad * (dark ? 0.3 : 0.24);
  const washed = [g1, g2, g3].map((c) => mix(bg, c, wash));
  const grounds = [bg, surface, surface2, surface3, ...washed];

  const text = dark ? '#eef3ff' : mix(t.dark, '#0b1020', 0.5);
  const muted = readable(dark ? mix(text, t.dark, 0.3) : mix(text, t.light, 0.34), () => grounds, ink, 4.8);
  // Coloured words also stand on a tint of themselves (badges, chosen rows).
  const word = (c: Hex) => readable(c, (v) => [...grounds, ...grounds.map((s) => mix(s, v, 0.16))], ink);
  const accent = word(look.accent ?? (dark ? mix(g1, '#ffffff', 0.35) : g1));
  const accentContrast = ratio('#ffffff', accent) >= 4.5 ? '#ffffff' : '#06101f';
  const st = STATUS[mode];

  const own = look.button;
  const btn = own
    ? [own, mix(own, isLightColour(own) ? '#000000' : '#ffffff', 0.12)]
    : [look.accent ?? g1, look.accent ? mix(look.accent, g2, 0.45) : g2];
  const [b1, b2] = btn.map((c) => underWhite(mix(btn[0]!, c!, 0.35 + grad * 0.65))) as [Hex, Hex];

  const menu = menuVars(look, mode, t, { surface, surface2, text, muted, border, accent });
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
    '--accent': accent,
    '--accent-strong': readable(
      mix(accent, ink, 0.16),
      () => [accentContrast],
      accentContrast === '#ffffff' ? '#000000' : '#ffffff',
    ),
    '--accent-contrast': accentContrast,
    '--success': word(st.success),
    '--warning': word(st.warning),
    '--danger': word(st.danger),
    '--info': word(st.info),
    '--ring': accent,
    '--g1': g1,
    '--g2': g2,
    '--g3': g3,
    '--btn': `linear-gradient(120deg, ${b1}, ${b2})`,
    '--btn-1': b1,
    '--btn-2': b2,
    '--btn-glow': alpha(b1, 0.2 + sh * 0.9),
    '--wash-1': alpha(g1, wash),
    '--wash-2': alpha(g2, wash),
    '--wash-3': alpha(g3, wash),
    '--card': clear ? alpha(surface, 1 - clear) : surface,
    '--card-edge': alpha('#ffffff', dark ? 0.09 : 0.85),
    '--blur': `${Math.round(clear ? 6 + look.glass * 0.2 : 0)}px`,
    '--header':
      look.header === 'glass'
        ? alpha(mix(bg, surface, 0.6), 0.86 - (look.glass / 100) * 0.16)
        : look.header === 'tint'
          ? mix(surface, g1, dark ? 0.2 : 0.09)
          : surface,
    '--shadow-sm': `0 1px 2px ${alpha(shade, sh * 0.35)}, 0 6px 18px -10px ${alpha(shade, sh * 0.9)}`,
    '--shadow-lg': `0 2px 4px ${alpha(shade, sh * 0.25)}, 0 24px 48px -20px ${alpha(shade, Math.min(1, sh * 1.7))}`,
    '--glow': `0 10px 26px -12px ${alpha(b1, 0.25 + sh)}`,
    '--soft-hi': alpha('#ffffff', dark ? 0.05 : 0.95),
    '--soft-lo': alpha(shade, dark ? 0.55 * (look.shadow / 100 + 0.3) : 0.07 + sh * 0.35),
    ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`--chart-${i + 1}`, chart(i)])),
    ...menu,
  };
}

/** The menu has its own colours: the theme's gradient, a dark one, a light one, or a colour of one's own. */
function menuVars(
  look: Look,
  mode: Mode,
  t: ThemeDef,
  c: { surface: Hex; surface2: Hex; text: Hex; muted: Hex; border: Hex; accent: Hex },
): Vars {
  if (look.menu === 'light' && !look.menuColour)
    return {
      '--menu': `linear-gradient(180deg, ${c.surface}, ${c.surface2})`,
      '--menu-text': c.text,
      '--menu-muted': c.muted,
      '--menu-hover': alpha(c.accent, 0.09),
      '--menu-border': c.border,
      '--menu-ring': c.accent,
    };
  const base: [Hex, Hex, Hex] = look.menuColour
    ? [look.menuColour, mix(look.menuColour, '#000000', 0.25), mix(look.menuColour, '#000000', 0.45)]
    : look.menu === 'dark'
      ? [mix('#0b1020', t.g[0], 0.12), mix('#0b1020', t.g[0], 0.2), mix('#0b1020', t.g[1], 0.16)]
      : [mix(t.g[0], '#070b1c', 0.52), mix(t.g[0], '#070b1c', 0.3), mix(t.g[1], '#070b1c', 0.42)];
  // Deep enough that both white and the quieter grey-white read on every part of it.
  const [a, b, d] = base.map((x) => underWhite(mode === 'dark' ? mix(x, '#000000', 0.25) : x, 8.2)) as [Hex, Hex, Hex];
  const quiet = readable(mix('#ffffff', b, 0.28), () => [a, b, d, mix(b, '#ffffff', 0.12)], '#ffffff', 4.8);
  return {
    '--menu': `linear-gradient(175deg, ${a}, ${b} 55%, ${d})`,
    '--menu-text': '#ffffff',
    '--menu-muted': quiet,
    '--menu-hover': alpha('#ffffff', 0.1),
    '--menu-border': alpha('#ffffff', 0.14),
    '--menu-ring': '#ffffff',
  };
}

/** The colours of one section: a deep gradient that carries white text, and bright ones for pictures and marks. */
export function sectionVars(section: Section, look: Look, mode: Mode): Vars {
  const t = themeOf(look.theme);
  const [h1, h2, h3] = section === 'home' ? t.g : SECTION_HUES[section];
  // A little of the theme in each, so the sections stay one family.
  const [m1, m2] = [mix(h1, t.g[0], 0.12), mix(h2, t.g[1], 0.14)];
  const dim = mode === 'dark' ? 0.24 : 0;
  const [d1, d2, d3] = [m1, m2, mix(m2, m1, 0.5)].map((c) => underWhite(mix(c, '#050816', dim), 5)) as [Hex, Hex, Hex];
  return {
    '--m1': m1,
    '--m2': m2,
    '--m3': h3,
    '--hero': `linear-gradient(112deg, ${d1}, ${d3} 48%, ${d2})`,
    '--hero-1': d1,
    '--hero-2': d2,
    '--hero-ink': underWhite(mix(m1, '#050816', 0.25), 6),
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
