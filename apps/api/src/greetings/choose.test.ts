import { BUILT_IN_GREETINGS, compose, DEFAULT_RULES } from '@s360/contracts';
import { describe, expect, it } from 'vitest';
import { inSeason, isDayOfYear, mergeMessages, periodKey, pickMessage, trustedDate } from './choose.js';

describe('choosing a greeting', () => {
  it('does not repeat a message until all were seen, then takes the oldest', () => {
    const all = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(pickMessage(all, ['b', 'a'])!.id).toBe('c');
    expect(pickMessage(all, ['b', 'c', 'a'])!.id).toBe('a');
    expect(pickMessage(all, ['b', 'c', 'b', 'a'])!.id).toBe('a');
    expect(pickMessage([], [])).toBeNull();
  });

  it('knows days, seasons and leap years', () => {
    expect(isDayOfYear('02-29', '2027-02-28')).toBe(true);
    expect(isDayOfYear('02-29', '2028-02-28')).toBe(false);
    expect(isDayOfYear('02-29', '2028-02-29')).toBe(true);
    const s = (from: string, to: string, yearly: boolean) => ({ from, to, yearly });
    expect(inSeason(s('2026-12-20', '2027-01-05', true), '2030-01-02')).toBe(true);
    expect(inSeason(s('2026-12-20', '2027-01-05', true), '2030-02-02')).toBe(false);
    expect(inSeason(s('2026-11-08', '2026-11-08', false), '2027-11-08')).toBe(false);
    expect(inSeason({ from: null, to: null, yearly: false }, '2027-11-08')).toBe(true);
  });

  it('counts a period as one', () => {
    expect(periodKey('signin', '2027-01-01', 'S')).toBe('S');
    expect(periodKey('week', '2027-01-03', 'S')).toBe('w2026-12-28');
    expect(periodKey('week', '2026-12-28', 'S')).toBe('w2026-12-28');
    expect(periodKey('month', '2027-01-03', 'S')).toBe('2027-01');
  });

  it("believes the person's date only when it can be right", () => {
    const now = new Date('2027-01-01T01:00:00Z');
    expect(trustedDate('2026-12-31', now)).toBe('2026-12-31');
    expect(trustedDate('2027-01-01', now)).toBe('2027-01-01');
    expect(trustedDate('2027-08-15', now)).toBe('2027-01-01');
    expect(trustedDate('2027-01-02', new Date('2027-01-01T22:00:00Z'))).toBe('2027-01-02');
  });

  it("keeps a workspace's changes to the built-in messages", () => {
    const b = BUILT_IN_GREETINGS[0]!;
    const own = { ...b, id: 'x', builtIn: b.id, title: 'Hi there', archived: true };
    const m = mergeMessages([own, { ...b, id: 'y', builtIn: null, title: 'Our own', archived: false }]);
    expect(m).toHaveLength(BUILT_IN_GREETINGS.length + 1);
    expect(m[0]).toMatchObject({ id: b.id, title: 'Hi there', edited: true, archived: true, builtIn: true });
    expect(m[1]).toMatchObject({ edited: false, archived: false });
    expect(m.at(-1)).toMatchObject({ id: 'y', title: 'Our own', builtIn: false });
  });

  it('fills in the words', () => {
    const g = compose(
      'anniversary',
      DEFAULT_RULES.anniversary,
      { title: '{years} with us, {name}', line: '{greeting}' },
      { name: 'Asha Rao', hour: 9, years: 1 },
    );
    expect(g).toMatchObject({ title: 'One year with us, Asha', line: 'Good morning', sky: 'gold', film: true });
    expect(compose('daily', DEFAULT_RULES.daily, { title: 'x', line: '' }, { name: 'A', hour: 19 }).sky).toBe(
      'evening',
    );
  });
});
