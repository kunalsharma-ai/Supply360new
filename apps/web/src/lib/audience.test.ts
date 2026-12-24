import { describe, expect, it } from 'vitest';
import { describeCriteria, valueLabel, type Attribute } from './audience.js';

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
  it('describes saved criteria in the same words', () => {
    const c = { panels: ['t2o' as const], attributes: [{ key: status.key, values: ['7', 'full_time'] }] };
    expect(describeCriteria(c, [status])).toBe('t2o · Employment status: Self-employed or full time');
  });
});
