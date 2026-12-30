import { describe, expect, it } from 'vitest';
import { activeShare, behindSchedule, completionRate, planWave, qualityTrips } from './pacing.js';

const caps = { batchSize: 1000, available: 10_000, room: 10_000, maxWave: 5000 };
const base = {
  remaining: 100,
  outstanding: 0,
  rate: 0.05,
  hoursLeft: 48,
  intervalMinutes: 60,
  activeShare: 1,
  pace: 'even' as const,
  elapsedShare: 0.2,
};

describe('Autopilot pacing', () => {
  it('pulls a thin rate towards the assumption and trusts data once there is enough', () => {
    expect(completionRate({ completes: 0, sent: 0, prior: 0.045 })).toBeCloseTo(0.045);
    expect(completionRate({ completes: 1, sent: 2, prior: 0.045 })).toBeLessThan(0.1);
    expect(completionRate({ completes: 200, sent: 1000, prior: 0.045 })).toBeCloseTo(0.193, 2);
  });

  it('spreads the invitations still needed over the waves left', () => {
    const p = planWave(base, caps);
    expect(p.need).toBe(2000); // 100 completes at 5 %
    expect(p.wavesLeft).toBe(48);
    expect(p.size).toBe(42);
    expect(p.limitedBy).toBe('need');
  });

  it('counts what invitations already out will bring in', () => {
    const p = planWave({ ...base, outstanding: 1000 }, caps);
    expect(p.expectedFromOutstanding).toBe(25);
    expect(p.need).toBe(1500);
  });

  it('stops at the target', () => {
    const p = planWave({ ...base, remaining: 0 }, caps);
    expect(p.size).toBe(0);
    expect(p.limitedBy).toBe('target_reached');
  });

  it('never goes over the batch size, the people held, the day or the wave cap', () => {
    expect(planWave({ ...base, hoursLeft: 1 }, { ...caps, batchSize: 300 })).toMatchObject({
      size: 300,
      limitedBy: 'batch_size',
    });
    expect(planWave({ ...base, hoursLeft: 1 }, { ...caps, available: 12 })).toMatchObject({
      size: 12,
      limitedBy: 'people_held',
    });
    expect(planWave({ ...base, hoursLeft: 1 }, { ...caps, room: 0 })).toMatchObject({
      size: 0,
      limitedBy: 'daily_max',
    });
    expect(planWave({ ...base, hoursLeft: 1 }, { ...caps, maxWave: 50 })).toMatchObject({
      size: 50,
      limitedBy: 'wave_cap',
    });
  });

  it('front-loads in the first half when asked, and fewer active hours mean bigger waves', () => {
    expect(planWave({ ...base, pace: 'front_loaded' }, caps).size).toBe(84);
    expect(planWave({ ...base, activeShare: 0.5 }, caps).size).toBe(84);
  });

  it('measures how far behind the straight line the project is', () => {
    const fieldStart = new Date('2026-12-01T00:00:00Z');
    const fieldEnd = new Date('2026-12-11T00:00:00Z');
    const r = behindSchedule({
      target: 100,
      completes: 30,
      fieldStart,
      fieldEnd,
      now: new Date('2026-12-06T00:00:00Z'),
    });
    expect(r.expected).toBe(50);
    expect(r.behindPercent).toBe(40);
    expect(
      behindSchedule({ target: 100, completes: 60, fieldStart, fieldEnd, now: new Date('2026-12-06T00:00:00Z') })
        .behindPercent,
    ).toBe(0);
  });

  it('works out quiet hours and the quality trip', () => {
    expect(activeShare(21, 8)).toBeCloseTo(13 / 24);
    expect(activeShare(0, 0)).toBe(1);
    expect(qualityTrips(10, 9, 20)).toBe(false); // too few outcomes to judge
    expect(qualityTrips(40, 8, 20)).toBe(true);
    expect(qualityTrips(40, 7, 20)).toBe(false);
  });
});
