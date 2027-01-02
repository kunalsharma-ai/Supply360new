import type { AudienceCategory, AudienceCriteria, PanelCode } from '@s360/contracts';
import type { MdAttributes } from '../audience/madp/types.js';

/** Plain comparable form of a name or value: lower case, words only, no "(self-reported)" style notes. */
export const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

export interface RequestAttribute {
  panel: string;
  key: string;
  name: string;
  values: string[];
}
export interface Match {
  madpKey: string;
  values: Record<string, string[]>;
}

/**
 * A MADP attribute with the same name (or the same key) as the panel attribute, whose values cover every panel value
 * by the same name. Nothing is guessed: no match when a single value differs. Never special-category, never one
 * that MADP cannot count (no approved question).
 */
export function exactMatch(a: RequestAttribute, madp: MdAttributes): Match | null {
  const name = norm(a.name);
  const key = norm(a.key);
  for (const m of madp.attributes) {
    if (m.sensitivity === 'special_category' || m.approvedMappings === 0) continue;
    const last = norm(m.key.split('.').at(-1) ?? m.key);
    if (norm(m.label) !== name && last !== key && norm(m.key) !== key && last !== name) continue;
    const pool = [
      ...(m.values ?? []).map((v) => [v, v] as const),
      ...(m.options ?? []).map((o) => [o.value, o.label] as const),
    ];
    const values: Record<string, string[]> = {};
    for (const v of a.values) {
      const hit = pool.find(([value, label]) => norm(value) === norm(v) || norm(label) === norm(v));
      if (!hit) break;
      values[v] = [hit[0]];
    }
    if (Object.keys(values).length === a.values.length) return { madpKey: m.key, values };
  }
  return null;
}

const PANELS: Record<string, PanelCode> = { t2o: 't2o', mfr: 'mfr', mho: 'mho' };
const AUDIENCE_PANELS: Record<string, PanelCode[]> = {
  cons: ['t2o', 'mfr'],
  b2b: ['t2o', 'mfr'],
  teen: ['t2o', 'mfr'],
  hcp: ['mho'],
  pt: ['mho'],
  cg: ['mho'],
  tpt: ['mho'],
};
const CATEGORIES = new Set<string>([
  'consumer',
  'business_professional',
  'healthcare_professional',
  'patient',
  'caregiver',
]);

/**
 * MADP criteria for a sample request (without country, which each cell adds): the panels of its attributes (or of
 * its audience), the audience segment as MADP category, and one filter per matched attribute (AND across, OR within).
 * Two panel attributes that land on the same MADP attribute keep only the values both allow.
 */
export function criteriaOf(
  audience: { key: string; segment: string },
  attrs: RequestAttribute[],
  matches: Map<string, Match>,
): Omit<AudienceCriteria, 'countries'> & { panels: PanelCode[] } {
  const fromAttrs = [...new Set(attrs.map((a) => PANELS[a.panel.toLowerCase()]).filter((p): p is PanelCode => !!p))];
  const panels = fromAttrs.length ? fromAttrs : (AUDIENCE_PANELS[audience.key] ?? ['t2o']);
  const byKey = new Map<string, Set<string>>();
  for (const a of attrs) {
    const m = matches.get(`${a.panel}/${a.key}`);
    if (!m) continue;
    const vals = new Set(a.values.flatMap((v) => m.values[v] ?? []));
    const prev = byKey.get(m.madpKey);
    byKey.set(m.madpKey, prev ? new Set([...prev].filter((v) => vals.has(v))) : vals);
  }
  return {
    panels,
    // Teens are their own audience: MADP gives only 13 to 17 with a parent's permission, after an admin's approval.
    ...(audience.key === 'teen' ? { audience: 'teens' as const } : {}),
    ...(audience.key !== 'teen' && CATEGORIES.has(audience.segment)
      ? { categories: [audience.segment as AudienceCategory] }
      : {}),
    ...(byKey.size ? { attributes: [...byKey].map(([key, v]) => ({ key, values: [...v] })) } : {}),
  };
}
