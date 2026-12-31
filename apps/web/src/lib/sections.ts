import type { Section } from './look';
import { moduleForPath } from './modules';

/** The 3D pictures in public/art, drawn for Samp360 DIY (see art/README.md). */
export type ArtName =
  | 'globe'
  | 'logo'
  | 'hub'
  | 'projects'
  | 'people'
  | 'questions'
  | 'automation'
  | 'reports'
  | 'settings'
  | 'help'
  | 'security'
  | 'invitations'
  | 'connect'
  | 'empty'
  | 'success'
  | 'bell'
  | 'trouble';

const SECTION: Record<string, Section> = {
  'command-centre': 'home',
  execution: 'projects',
  'audience-finder': 'people',
  'survey-questions': 'questions',
  automation: 'automation',
  reports: 'reports',
  settings: 'settings',
  help: 'help',
};
/** Pages whose picture differs from that of their section. */
const ART: Record<string, ArtName> = {
  live: 'globe',
  'delivery-ai': 'reports',
  scheduling: 'automation',
  quality: 'security',
  rewards: 'success',
  reconciliation: 'success',
  reminders: 'bell',
  invitations: 'invitations',
  samptrek: 'connect',
  sampcode: 'connect',
  madp: 'connect',
  sampintel: 'connect',
  api: 'connect',
  router: 'invitations',
  redirects: 'invitations',
  users: 'people',
  security: 'security',
  audit: 'security',
  notifications: 'bell',
  copilot: 'questions',
};

export const sectionOf = (key: string): Section => SECTION[key] ?? 'home';

/** Which section a page belongs to, and the picture that goes with it. */
export function placeOf(path: string): { section: Section; art: ArtName } {
  const m = moduleForPath(path);
  if (!m) return { section: 'home', art: 'globe' };
  const section = sectionOf(m.under && m.under !== 'topbar' ? m.under : m.key);
  return { section, art: ART[m.key] ?? (section === 'home' ? 'globe' : section) };
}
