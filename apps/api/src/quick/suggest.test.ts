import { describe, expect, it } from 'vitest';
import { audienceOf, homePanels, suggest } from './suggest.js';

const market = { group: '', name: 'Whole market', isMarketCell: true };
const of = (targetGroup: string | null, category: string | null = null, projectName = 'Study 1') =>
  audienceOf({ targetGroup, category, projectName })?.categories ?? null;

describe('who a project is for', () => {
  it("reads the target group first when it names a health audience, then SampTrek's category", () => {
    expect(of('Pharmacist')).toEqual(['healthcare_professional']);
    expect(of('Pharmacist', 'B2B')).toEqual(['healthcare_professional']);
    expect(of('Hospital managers', 'Healthcare-Professional')).toEqual(['healthcare_professional']);
    expect(of(null, 'Healthcare-Consumer')).toEqual(['patient', 'caregiver']);
    expect(of(null, 'B2C-B2B')).toEqual(['consumer', 'business_professional']);
    expect(of('Adults 18+, main grocery shopper', 'Retail')).toEqual(['consumer']);
  });
  it('knows professionals who treat patients from the patients themselves', () => {
    expect(of('Nurses who treat COPD patients')).toEqual(['healthcare_professional']);
    expect(of('COPD patients')).toEqual(['patient']);
    expect(of('Caregivers of Alzheimer patients')).toEqual(['caregiver']);
  });
  it("falls back to the project's name, and says nothing rather than guess", () => {
    expect(of(null, null, 'FR9128-Healthcare Professionals -Japan')).toEqual(['healthcare_professional']);
    expect(of(null, null, 'FR9168-Feline Vets - JPN')).toEqual(['healthcare_professional']);
    expect(of(null, null, 'Telecom Business decision makers')).toEqual(['business_professional']);
    expect(of(null, null, 'ABCD')).toBeNull();
  });
  it('sends health audiences to MyHealthOpinions', () => {
    expect(homePanels(['healthcare_professional'])).toEqual(['mho']);
    expect(homePanels(undefined)).toEqual(['t2o']);
  });
});

describe('attribute filters', () => {
  const attr = (key: string, label: string, values: string[], extra = {}) => ({
    key,
    label,
    sensitivity: 'standard' as const,
    values,
    approvedMappings: 1,
    ...extra,
  });
  const brief = { projectName: 'x', category: 'Healthcare-Professional', targetGroup: 'Pharmacist' };
  it('adds the profession when MADP lists exactly that, by value or by wording', () => {
    const byValue = suggest(brief, market, [attr('hcp.expertise', 'Area of expertise', ['nurse', 'pharmacists'])]);
    expect(byValue.criteria.attributes).toEqual([{ key: 'hcp.expertise', values: ['pharmacists'] }]);
    expect(byValue.notes).toEqual([]);
    const byLabel = suggest(brief, market, [
      attr('hcp.expertise', 'Area of expertise', ['7'], { options: [{ value: '7', label: 'Pharmacist' }] }),
    ]);
    expect(byLabel.criteria.attributes).toEqual([{ key: 'hcp.expertise', values: ['7'] }]);
  });
  it('says so when MADP cannot narrow, and never uses a question nobody approved or a health one', () => {
    for (const a of [
      attr('hcp.expertise', 'Area of expertise', ['pharmacist'], { approvedMappings: 0 }),
      attr('hcp.expertise', 'Area of expertise', ['pharmacist'], { sensitivity: 'special_category' }),
      attr('hcp.expertise', 'Area of expertise', ['hospital pharmacist lead']),
    ]) {
      const g = suggest(brief, market, [a]);
      expect(g.criteria).toEqual({ categories: ['healthcare_professional'] });
      expect(g.notes[0]).toContain('Pharmacist');
    }
  });
  it('turns a quota cell into a filter only on an exact group and value', () => {
    const gender = attr('demographics.gender', 'Gender (self-reported)', ['female', 'male']);
    const b = { projectName: 'x', category: 'Consumer', targetGroup: null };
    const f = suggest(b, { group: 'Gender', name: 'Male', isMarketCell: false }, [gender]);
    expect(f.criteria.attributes).toEqual([{ key: 'demographics.gender', values: ['male'] }]);
    const age = suggest(b, { group: 'Age', name: '18-34', isMarketCell: false }, [gender]);
    expect(age.criteria.attributes).toBeUndefined();
    expect(age.notes[0]).toContain('Age: 18-34');
  });
});
