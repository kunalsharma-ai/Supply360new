import type { AttributeFilter, AudienceCategory, AudienceCriteria, PanelCode } from '@s360/contracts';
import type { MdAttributes } from '../audience/madp/types.js';

/**
 * Turns what the client already said at SampTrek (target group, category, quota cell) into MADP criteria, so nobody
 * picks the same thing twice. Fixed rules, no model: the same project always gives the same answer, and every
 * suggestion carries the words it came from. A person confirms it by launching or saving, and can change it first.
 */

const CAREGIVER = /\b(care\s?givers?|carers?)\b/i;
const PRO =
  /\b(hcps?|health\s?care[\s-](professionals?|workers?|providers?)|pharmacists?|pharmacy (staff|technicians?|managers?)|physicians?|doctors?|nurses?|surgeons?|dentists?|vets|veterinar(y|ians?)|clinicians?|gps?|general practitioners?|psychiatrists?|pa?ediatricians?|optometrists?|physiotherapists?|paramedics?|midwi(fe|ves)|(onc|cardi|dermat|neur|radi|ophthalm|endocrin|gastroenter|ha?emat|rheumat|pulmon|ur|nephr|gyna?ec|path|ana?esthesi|immun|allerg)ologists?)\b/i;
const PATIENT = /\b(patients?|sufferers?|diagnosed)\b/i;
const BUSINESS =
  /\b(b2b|business(es)?|decision[\s-]?makers?|itdms?|bdms?|executives?|managers?|c-?suite|c-?level|ceos?|cios?|ctos?|cfos?|smbs?|smes?|employees?|professionals?|procurement)\b/i;
const CONSUMER =
  /\b(b2c|consumers?|shoppers?|adults?|parents?|teens?|gen ?pop|general population|owners?|users?|mothers?)\b/i;

/** SampTrek's fixed project categories (samptrek apps/web/lib/types.ts CATEGORIES). */
const SOURCE_CATEGORY: Record<string, AudienceCategory[]> = {
  b2b: ['business_professional'],
  b2c: ['consumer'],
  'b2c-b2b': ['consumer', 'business_professional'],
  consumer: ['consumer'],
  'healthcare-professional': ['healthcare_professional'],
  'healthcare-consumer': ['patient', 'caregiver'],
  'teens-and-parents': ['consumer'],
};

/** Where each kind of member registers; used when MADP's counts name no panel. */
const HOME_PANELS: Record<AudienceCategory, PanelCode[]> = {
  healthcare_professional: ['mho'],
  patient: ['mho'],
  caregiver: ['mho'],
  business_professional: ['t2o'],
  consumer: ['t2o'],
};
export const homePanels = (cats: AudienceCategory[] | undefined): PanelCode[] => [
  ...new Set((cats?.length ? cats : (['consumer'] as const)).flatMap((c) => HOME_PANELS[c])),
];

/** "Nurses who treat COPD patients" are professionals, not patients: the order of the rules matters. */
function healthFrom(text: string): AudienceCategory | null {
  if (CAREGIVER.test(text)) return 'caregiver';
  if (PRO.test(text)) return 'healthcare_professional';
  return PATIENT.test(text) ? 'patient' : null;
}
function otherFrom(text: string): AudienceCategory | null {
  if (BUSINESS.test(text)) return 'business_professional';
  return CONSUMER.test(text) ? 'consumer' : null;
}

export interface Brief {
  projectName: string;
  category: string | null;
  targetGroup: string | null;
  /** What the source is called; SampTrek when left out. */
  source?: string;
}
export interface CellBrief {
  group: string;
  name: string;
  isMarketCell: boolean;
}
export interface Suggestion {
  /** Without panels: those come from MADP's counts (QuickService) or `homePanels`. */
  criteria: AudienceCriteria;
  /** The client's own words the audience was taken from. */
  basis: string | null;
  /** What MADP cannot narrow to, so SampTrek's screener decides it. */
  notes: string[];
}

/** Who the project is for. A health audience in the target group is the most exact; then SampTrek's category. */
export function audienceOf(b: Brief): { categories: AudienceCategory[]; basis: string } | null {
  const group = b.targetGroup?.trim() ?? '';
  const source = SOURCE_CATEGORY[b.category?.trim().toLowerCase() ?? ''];
  const health = healthFrom(group);
  if (health) return { categories: [health], basis: `Target group: ${group}` };
  const from = b.source ?? 'SampTrek';
  // SampCloud's HEALTHCARE is professionals, patients or caregivers: the survey's name can say which.
  if (b.category?.trim().toLowerCase() === 'healthcare') {
    const one = healthFrom(b.projectName);
    return one
      ? { categories: [one], basis: `The project name in ${from}` }
      : { categories: ['healthcare_professional', 'patient', 'caregiver'], basis: `Category: ${b.category}` };
  }
  if (source) return { categories: source, basis: `Category: ${b.category}` };
  const other = otherFrom(group);
  if (other) return { categories: [other], basis: `Target group: ${group}` };
  const named = healthFrom(b.projectName) ?? otherFrom(b.projectName);
  return named ? { categories: [named], basis: `The project name in ${from}` } : null;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/s$/, '');

type Attr = MdAttributes['attributes'][number];
const usable = (a: Attr) => a.sensitivity !== 'special_category' && a.approvedMappings !== 0 && !!a.values?.length;
/** Whole-value matches only (ignoring case, punctuation and a plural s), so a filter never means something else. */
const valueFor = (a: Attr, wanted: string) => {
  const w = norm(wanted);
  return w
    ? a.values!.find((v) => norm(v) === w || norm(a.options?.find((o) => o.value === v)?.label ?? '') === w)
    : undefined;
};
const GENERIC_HCP = /^(hcps?|health\s?care[\s-]professionals?)$/i;

export function suggest(b: Brief, c: CellBrief, attributes: Attr[]): Suggestion {
  const notes: string[] = [];
  const who = audienceOf(b);
  const from = b.source ?? 'SampTrek';
  if (!who) notes.push(`${from} does not say who this project is for, so everyone on the panel is included.`);

  const filters: AttributeFilter[] = [];
  const find = (from: Attr[], wanted: string) => {
    for (const a of from) {
      const v = valueFor(a, wanted);
      if (v) return { key: a.key, values: [v] };
    }
    return null;
  };
  const group = b.targetGroup?.trim();
  if (who?.categories.includes('healthcare_professional') && group && !GENERIC_HCP.test(group)) {
    // "Pharmacist" names the profession itself: use MADP's professional questions when one lists it.
    const hit = find(
      attributes.filter((a) => a.key.startsWith('hcp.') && usable(a)),
      group,
    );
    if (hit) filters.push(hit);
    else
      notes.push(
        `MADP cannot narrow to “${group}” yet: all healthcare professionals are included and ${from}'s screener picks the right ones.`,
      );
  }
  if (!c.isMarketCell) {
    const g = norm(c.group);
    const hit = find(
      attributes.filter(
        (a) => usable(a) && !!g && (norm(a.key.split('.').pop()!) === g || norm(a.label.split('(')[0]!) === g),
      ),
      c.name,
    );
    if (hit) filters.push(hit);
    else notes.push(`MADP cannot narrow to “${[c.group, c.name].filter(Boolean).join(': ')}”: ${from} checks it.`);
  }
  return {
    criteria: {
      ...(who ? { categories: who.categories } : {}),
      ...(filters.length ? { attributes: filters } : {}),
    },
    basis: who?.basis ?? null,
    notes,
  };
}
