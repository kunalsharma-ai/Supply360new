import { z } from 'zod';

/** The ten looks. Each one is a set of gradients with a light and a dark side. */
export const LOOK_THEMES = [
  'ocean',
  'aurora',
  'emerald',
  'royal',
  'sunset',
  'cyber',
  'arctic',
  'midnight',
  'nature',
  'cosmic',
] as const;
/** Themes of earlier versions, saved in workspace settings, lead to the closest look of today. */
const OLD_THEMES: Record<string, (typeof LOOK_THEMES)[number]> = {
  adventure: 'ocean',
  glass: 'aurora',
  violet: 'cosmic',
};
export const LookTheme = z.preprocess(
  (v) => (typeof v === 'string' ? (OLD_THEMES[v] ?? v) : v),
  z.enum(LOOK_THEMES),
) as z.ZodType<(typeof LOOK_THEMES)[number]>;
export type LookTheme = (typeof LOOK_THEMES)[number];

const Colour = z
  .string()
  .regex(/^#[0-9a-f]{6}$/)
  .nullable();
const Level = z.number().int().min(0).max(100);

/** The theme of a workspace that chose none. */
export const DEFAULT_THEME: LookTheme = 'royal';

/** How Samp360 DIY looks for one person. Kept with their account, so it follows them to every device. */
export const Look = z.object({
  theme: LookTheme,
  mode: z.enum(['light', 'dark', 'system']),
  /** Own colours; null follows the theme. */
  accent: Colour,
  button: Colour,
  menuColour: Colour,
  background: z.enum(['aurora', 'waves', 'dots', 'plain']),
  cards: z.enum(['glass', 'solid', 'soft', 'outline']),
  menu: z.enum(['theme', 'dark', 'light']),
  header: z.enum(['glass', 'solid', 'tint']),
  charts: z.enum(['theme', 'colourful', 'calm']),
  border: Level,
  shadow: Level,
  gradient: Level,
  glass: Level,
  motion: z.boolean(),
  /** The film after signing in. */
  welcome: z.boolean(),
  /** Its colours: null follows the theme. */
  welcomeTheme: LookTheme.nullable(),
});
export type Look = z.infer<typeof Look>;

export const DEFAULT_LOOK: Look = {
  theme: DEFAULT_THEME,
  mode: 'light',
  accent: null,
  button: null,
  menuColour: null,
  background: 'aurora',
  cards: 'solid',
  menu: 'dark',
  header: 'glass',
  charts: 'theme',
  border: 50,
  shadow: 50,
  gradient: 45,
  glass: 50,
  motion: true,
  welcome: true,
  welcomeTheme: null,
};
