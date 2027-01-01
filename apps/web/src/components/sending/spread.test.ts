import { describe, expect, it } from 'vitest';
import { spread } from './spread';

describe('sharing one number over the quotas', () => {
  it('goes by what each quota needs', () => {
    expect(
      spread(100, [
        { weight: 30, most: 900 },
        { weight: 70, most: 900 },
      ]),
    ).toEqual([30, 70]);
  });
  it('never gives a quota more than can be invited there, and the others take the rest', () => {
    expect(
      spread(100, [
        { weight: 50, most: 10 },
        { weight: 50, most: 900 },
      ]),
    ).toEqual([10, 90]);
    expect(
      spread(1000, [
        { weight: 1, most: 10 },
        { weight: 1, most: 20 },
      ]),
    ).toEqual([10, 20]);
  });
  it('always adds up, also without any needs', () => {
    for (const n of [0, 1, 7, 9999]) {
      const r = spread(n, [
        { weight: 0, most: 5000 },
        { weight: 0, most: 5000 },
        { weight: 3, most: 5000 },
      ]);
      expect(r.reduce((a, b) => a + b, 0)).toBe(n);
    }
  });
});
