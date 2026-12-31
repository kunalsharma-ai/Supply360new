import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_GREETINGS,
  DEFAULT_RULES,
  GREETING_KINDS,
  GREETING_SCENES,
  GreetingInput,
  GreetingSetup,
  DEFAULT_SETUP,
  greetingOf,
  partOfDay,
} from './greetings.js';

describe('greetings', () => {
  it('has a message and a rule for every kind, each valid and with its own id', () => {
    for (const k of GREETING_KINDS)
      expect(
        BUILT_IN_GREETINGS.some((m) => m.kind === k),
        k,
      ).toBe(true);
    for (const m of BUILT_IN_GREETINGS) expect(GreetingInput.safeParse(m).error, m.id).toBeUndefined();
    expect(new Set(BUILT_IN_GREETINGS.map((m) => m.id)).size).toBe(BUILT_IN_GREETINGS.length);
    expect(new Set(BUILT_IN_GREETINGS.map((m) => `${m.kind}${m.title}${m.line}`)).size).toBe(BUILT_IN_GREETINGS.length);
    expect(GreetingSetup.safeParse(DEFAULT_SETUP).success).toBe(true);
  });

  it('uses every scene, so the kinds do not share one animation', () => {
    expect(new Set(Object.values(DEFAULT_RULES).map((r) => r.scene))).toEqual(new Set(GREETING_SCENES));
  });

  it('refuses words that cannot be filled in and days that make no sense', () => {
    const m = { kind: 'daily', title: 'Hello {name}', line: '', from: null, to: null, yearly: false };
    expect(GreetingInput.safeParse(m).success).toBe(true);
    for (const bad of [
      { title: 'Hello {surname}' },
      { title: '{project} is live' },
      { line: 'After {years}' },
      { from: '2027-01-02' },
      { from: '2027-01-02', to: '2027-01-01' },
      { kind: 'occasion' },
    ])
      expect(GreetingInput.safeParse({ ...m, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });

  it('knows the time of day', () => {
    expect([4, 5, 11, 12, 16, 17, 20, 21].map(partOfDay)).toEqual([
      'night',
      'morning',
      'morning',
      'day',
      'day',
      'evening',
      'evening',
      'night',
    ]);
    expect(greetingOf(8)).toBe('Good morning');
  });
});
