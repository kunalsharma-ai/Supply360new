import { describe, expect, it } from 'vitest';
import { daysAt, planCells, suggestedDays, type PlanInput } from './plan.js';

const cell = (o: Partial<PlanInput> = {}): PlanInput => ({
  id: 'a',
  countryCode: 'US',
  name: 'Whole market',
  isMarketCell: true,
  group: '',
  target: 100,
  completes: 0,
  sent: 0,
  outstanding: 0,
  rate: 0.05,
  ready: 1000,
  held: 1000,
  cap: 1000,
  ...o,
});

describe('sending plan', () => {
  it('needs the missing completes divided by the completes per invitation, spread over the days', () => {
    expect(planCells([cell()], 4)[0]).toMatchObject({ need: 2000, next: 500, toHold: 0, raiseLimitTo: null });
  });
  it('counts what invitations still open will bring in, and stops at the target', () => {
    // 200 open x 5% x 0.5 = 5 completes expected.
    expect(planCells([cell({ outstanding: 200 })], 1)[0]!.need).toBe(1900);
    expect(planCells([cell({ completes: 100 })], 1)[0]).toMatchObject({ need: 0, next: 0, toHold: 0 });
  });
  it('says how many people to hold, and when the limit has to go up for it', () => {
    expect(planCells([cell({ ready: 300, held: 300, cap: 1000 })], 4)[0]).toMatchObject({
      toHold: 200,
      raiseLimitTo: null,
    });
    expect(planCells([cell({ ready: 300, held: 300, cap: 400 })], 4)[0]).toMatchObject({
      toHold: 200,
      raiseLimitTo: 500,
    });
    expect(planCells([cell({ ready: 300, held: 300, cap: 400 })], 4, 5000, true)[0]!.toHold).toBe(1700);
  });
  it('does not count people twice where two quota groups describe the same country', () => {
    const both = [cell({ group: 'Gender' }), cell({ id: 'b', group: 'Age' })];
    expect(planCells(both, 1).map((c) => c.need)).toEqual([1000, 1000]);
    expect(planCells([cell(), cell({ id: 'b', countryCode: 'GB' })], 1).map((c) => c.need)).toEqual([2000, 2000]);
  });
  it('plans to finish before the field end, or within three days without one', () => {
    expect([null, 0, 1, 2, 30].map(suggestedDays)).toEqual([3, 1, 1, 1, 5]);
    expect(daysAt([cell()], 500)).toBe(4);
    expect(daysAt([cell({ completes: 100 })], 500)).toBe(1);
    // A small confirmed batch never makes a plan longer than the 30 days the form accepts.
    expect(daysAt([cell()], 10)).toBe(30);
  });
});
