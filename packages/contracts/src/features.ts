import { z } from 'zod';
import type { Permission } from './roles.js';

/** The features a plan can hold or leave out. The Console switches them per plan, per workspace or for everybody. */
export const FEATURES = [
  { key: 'copilot', name: 'Copilot', about: 'Questions about projects in plain words.', permissions: ['copilot.use'] },
  {
    key: 'reports',
    name: 'Reports',
    about: 'Downloads as Excel, CSV and JSON.',
    permissions: ['reports.read', 'reports.export'],
  },
  {
    key: 'sample_requests',
    name: 'Sample requests',
    about: "Orders from SampTrek's Marketplace.",
    permissions: [],
  },
  {
    key: 'member_questions',
    name: 'Member questions',
    about: 'Questions panel members ask about a survey.',
    permissions: [],
  },
  {
    key: 'sampintel',
    name: 'SampIntel AI',
    about: 'Test runs with made-up people.',
    permissions: ['sampintel.manage'],
  },
] as const satisfies readonly { key: string; name: string; about: string; permissions: readonly Permission[] }[];
export const Feature = z.enum(FEATURES.map((f) => f.key) as [FeatureKey, ...FeatureKey[]]);
export type FeatureKey = (typeof FEATURES)[number]['key'];
export const ALL_FEATURES: FeatureKey[] = FEATURES.map((f) => f.key);

/** What decides over a workspace's features. Without a plan everything is on, as it was before there were plans. */
export interface Entitlement {
  planFeatures: readonly string[] | null;
  featuresOn: readonly string[];
  featuresOff: readonly string[];
  /** Switched off for everybody. */
  platformOff: readonly string[];
}
export function featuresOffFor(e: Entitlement): FeatureKey[] {
  return ALL_FEATURES.filter((f) => {
    if (e.platformOff.includes(f) || e.featuresOff.includes(f)) return true;
    return e.planFeatures !== null && !e.planFeatures.includes(f) && !e.featuresOn.includes(f);
  });
}
/** True when a permission belongs to a feature that is switched off. */
export const heldBack = (p: Permission, off: readonly FeatureKey[]) =>
  FEATURES.some((f) => off.includes(f.key) && (f.permissions as readonly string[]).includes(p));
