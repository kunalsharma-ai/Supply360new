import { describe, expect, it } from 'vitest';
import {
  COUNTRY_CODES,
  describeCriteria,
  leftOut,
  pickable,
  unfinished,
  valueLabel,
  type Attribute,
} from './audience.js';

const status: Attribute = {
  key: 'b2b.employment_status',
  label: 'Employment status',
  sensitivity: 'standard',
  values: ['full_time', '7'],
  options: [
    { value: 'full_time', label: 'full_time' },
    { value: '7', label: 'Self-employed' },
  ],
};

describe('attribute values', () => {
  it("shows MADP's wording, and the value itself when MADP sent none", () => {
    expect(valueLabel(status, '7')).toBe('Self-employed');
    expect(valueLabel(status, 'full_time')).toBe('full time');
    expect(valueLabel(undefined, 'sub_urban')).toBe('sub urban');
  });
  it('names filters that cannot match anyone: no approved question, nothing chosen, or the old placeholder', () => {
    const terms: Attribute = {
      key: 'consent.terms',
      label: 'Terms accepted',
      sensitivity: 'standard',
      approvedMappings: 0,
    };
    const city: Attribute = { key: 'location.city', label: 'City', sensitivity: 'standard', approvedMappings: 1 };
    const of = (key: string, values: string[]) => unfinished({ attributes: [{ key, values }] }, [status, terms, city]);
    expect(of(terms.key, ['true'])).toEqual(['Terms accepted']);
    expect(of(city.key, [])).toEqual(['City']);
    expect(of(city.key, ['value'])).toEqual(['City']);
    expect(of(city.key, ['Seoul'])).toEqual([]);
    expect(of(status.key, ['7'])).toEqual([]);
    expect(unfinished({}, [status])).toEqual([]);
  });
  it('describes saved criteria in the same words', () => {
    const c = { panels: ['t2o' as const], attributes: [{ key: status.key, values: ['7', 'full_time'] }] };
    expect(describeCriteria(c, [status])).toBe('Turn2Opinion · Employment status: Self-employed or full time');
  });
  it('names parents, teens, ages, devices and systems', () => {
    expect(
      describeCriteria({ audience: 'teens', teenAges: [15, 14], panels: ['mfr'], devices: ['mobile', 'tablet'] }),
    ).toBe('Teens · age 14 or 15 · MFR · Mobile or Tablet');
    expect(describeCriteria({ audience: 'parents', teenAges: [13], operatingSystems: ['iOS'] })).toBe(
      'Parents · with a teen of 13 · All panels · iOS',
    );
  });
  it('offers attributes by topic, the fitting one first, and sets aside those nobody can match', () => {
    const a = (key: string, label: string, approvedMappings?: number): Attribute => ({
      key,
      label,
      sensitivity: 'standard',
      approvedMappings,
    });
    const all = [a('demographics.gender', 'Gender'), a('hcp.specialty', 'Medical specialty', 2), a('b2b.x', 'Role', 0)];
    const p = pickable(all, { categories: ['healthcare_professional'] });
    expect(p.groups.map((g) => g.title)).toEqual(['Healthcare work', 'About the person']);
    expect(p.waiting.map((x) => x.label)).toEqual(['Role']);
    expect(pickable(all, {}, 'gen').groups.flatMap((g) => g.items.map((x) => x.label))).toEqual(['Gender']);
    const used = { attributes: [{ key: 'demographics.gender', values: [] }] };
    expect(pickable(all, used).groups.map((g) => g.title)).toEqual(['Healthcare work']);
  });
});

describe('words for what MADP sends', () => {
  it('names every country code once', () => {
    const regions = new Intl.DisplayNames(['en'], { type: 'region' });
    expect(new Set(COUNTRY_CODES).size).toBe(249);
    expect(COUNTRY_CODES.filter((c) => regions.of(c) === c)).toEqual([]);
  });
  it('lists who was left out, largest first, and keeps a reason it does not know', () => {
    expect(leftOut({ no_consent: 1, minor_excluded: 23, new_reason: 2, opted_out: 0 }).map((x) => x.label)).toEqual([
      'under age',
      'new reason',
      'no consent',
    ]);
  });
});
