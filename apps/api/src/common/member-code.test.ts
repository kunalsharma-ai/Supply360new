import { describe, expect, it } from 'vitest';
import { memberCode, parseMemberSearch } from './member-code.js';

describe('member code', () => {
  it('is the same code MADP shows (shared test vector)', () => {
    expect(memberCode('t2o', 'ref_testvector')).toBe('T2O-097B-62AD');
  });
  it('reads a typed code with or without panel and dashes, or a reference', () => {
    expect(parseMemberSearch('T2O-097B-62AD')).toEqual({ panel: 't2o', hex: '097B62AD' });
    expect(parseMemberSearch('t2o097b62ad')).toEqual({ panel: 't2o', hex: '097B62AD' });
    expect(parseMemberSearch(' 097b-62ad ')).toEqual({ panel: null, hex: '097B62AD' });
    expect(parseMemberSearch('ref_testvector')).toEqual({ ref: 'ref_testvector' });
    expect(parseMemberSearch('hello')).toBeNull();
    expect(parseMemberSearch('Jane Doe')).toBeNull();
  });
});
