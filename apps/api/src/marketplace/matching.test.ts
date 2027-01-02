import { describe, expect, it } from 'vitest';
import { criteriaOf, exactMatch, norm, type Match } from './matching.js';

const madp = {
  categories: [],
  attributes: [
    {
      key: 'demographics.gender',
      label: 'Gender (self-reported)',
      sensitivity: 'personal' as const,
      values: ['female', 'male'],
    },
    {
      key: 'household.income_band',
      label: 'Household income band',
      sensitivity: 'personal' as const,
      values: ['low', 'high'],
    },
    { key: 'health.condition', label: 'Condition', sensitivity: 'special_category' as const, values: ['diabetes'] },
    { key: 'b2b.job_role', label: 'Job role', sensitivity: 'standard' as const, values: ['hr'], approvedMappings: 0 },
  ],
};

describe('marketplace matching', () => {
  it('normalises names and values', () => {
    expect(norm('Gender (self-reported)')).toBe('gender');
    expect(norm(' Male ')).toBe('male');
  });
  it('matches only when the name and every value are the same', () => {
    expect(exactMatch({ panel: 't2o', key: 'gender', name: 'Gender', values: ['Male'] }, madp)).toEqual({
      madpKey: 'demographics.gender',
      values: { Male: ['male'] },
    });
    expect(exactMatch({ panel: 't2o', key: 'gender', name: 'Gender', values: ['Male', 'Other'] }, madp)).toBeNull();
    expect(exactMatch({ panel: 't2o', key: 'hhi', name: 'Household income', values: ['low'] }, madp)).toBeNull();
  });
  it('never matches special-category data or an attribute MADP cannot count', () => {
    expect(exactMatch({ panel: 'mho', key: 'condition', name: 'Condition', values: ['diabetes'] }, madp)).toBeNull();
    expect(exactMatch({ panel: 't2o', key: 'job_role', name: 'Job role', values: ['hr'] }, madp)).toBeNull();
  });
  it('builds criteria: panels, segment as category, AND across attributes, shared values when two land on one', () => {
    const m = new Map<string, Match>([
      ['t2o/gender', { madpKey: 'demographics.gender', values: { Male: ['male'], Female: ['female'] } }],
      ['t2o/sex', { madpKey: 'demographics.gender', values: { M: ['male'] } }],
    ]);
    const c = criteriaOf(
      { key: 'cons', segment: 'consumer' },
      [
        { panel: 't2o', key: 'gender', name: 'Gender', values: ['Male', 'Female'] },
        { panel: 't2o', key: 'sex', name: 'Sex', values: ['M'] },
      ],
      m,
    );
    expect(c).toEqual({
      panels: ['t2o'],
      categories: ['consumer'],
      attributes: [{ key: 'demographics.gender', values: ['male'] }],
    });
    expect(criteriaOf({ key: 'teen', segment: 'teen' }, [], new Map())).toEqual({
      panels: ['t2o', 'mfr'],
      audience: 'teens',
    });
  });
});
