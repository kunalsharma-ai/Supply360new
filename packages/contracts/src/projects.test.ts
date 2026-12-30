import { describe, expect, it } from 'vitest';
import { samptrekCode, supplyCode } from './projects.js';

describe('project code', () => {
  it('is the SampTrek code with a suffix', () => {
    expect(supplyCode('PRX10020')).toBe('PRX10020-S360');
    expect(supplyCode('PRX10020-S360')).toBe('PRX10020-S360');
  });
  it('gives the SampTrek code back from either spelling', () => {
    expect(samptrekCode('PRX10020-S360')).toBe('PRX10020');
    expect(samptrekCode('quota of prx10020-s360 please')).toBe('quota of prx10020 please');
    expect(samptrekCode('PRX10020')).toBe('PRX10020');
  });
});
