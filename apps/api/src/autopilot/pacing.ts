/**
 * Autopilot's arithmetic, kept pure so it is easy to test and to explain on screen.
 *
 * Completion rate per invitation: completes / invitations sent in this cell, pulled towards the tenant's
 * cold-start assumption while there is little data (a Bayesian average with PRIOR_WEIGHT invitations of weight).
 * Wave size: the invitations still needed to reach the cell's target, spread over the waves left before the field
 * end date, minus what invitations already out will still bring in. Never above the policy's batch size, the
 * people held, the day's room or Autopilot's own wave cap; zero once the target is reached.
 */
export const PRIOR_WEIGHT = 50;
/** Invitations still open are expected to bring in this share of the cell's rate on top of what they already did. */
export const OUTSTANDING_YIELD = 0.5;
/** With no field end date, Autopilot plans to finish within this many hours. */
export const DEFAULT_HORIZON_HOURS = 72;
export const MIN_RATE = 0.002;

export interface RateInput {
  completes: number;
  sent: number;
  /** Cold-start completion per invitation (start x qualification x qualified-to-complete). */
  prior: number;
}

export function completionRate(r: RateInput): number {
  const rate = (r.completes + r.prior * PRIOR_WEIGHT) / (Math.max(0, r.sent) + PRIOR_WEIGHT);
  return Math.min(1, Math.max(MIN_RATE, rate));
}

export interface WaveInput {
  /** Completes the cell still needs (target minus completes). */
  remaining: number;
  /** Invitations sent, still valid, with no outcome yet. */
  outstanding: number;
  rate: number;
  /** Hours to the field end date; null when the project has none. */
  hoursLeft: number | null;
  intervalMinutes: number;
  /** Share of the day outside quiet hours, 0..1. */
  activeShare: number;
  pace: 'even' | 'front_loaded';
  /** Share of the field period already gone, 0..1. */
  elapsedShare: number;
}

export interface WaveCaps {
  batchSize: number;
  available: number;
  room: number;
  maxWave: number;
}

export interface WavePlan {
  size: number;
  need: number;
  wavesLeft: number;
  perWave: number;
  expectedFromOutstanding: number;
  /** What limited the wave, for the screen. */
  limitedBy: 'target_reached' | 'need' | 'batch_size' | 'people_held' | 'daily_max' | 'wave_cap' | 'nothing_needed_now';
}

export function planWave(i: WaveInput, caps: WaveCaps): WavePlan {
  const expectedFromOutstanding = i.outstanding * i.rate * OUTSTANDING_YIELD;
  if (i.remaining <= 0)
    return { size: 0, need: 0, wavesLeft: 0, perWave: 0, expectedFromOutstanding, limitedBy: 'target_reached' };
  const need = Math.max(0, Math.ceil((i.remaining - expectedFromOutstanding) / i.rate));
  const hours = i.hoursLeft === null ? DEFAULT_HORIZON_HOURS : Math.max(0, i.hoursLeft);
  const wavesLeft = Math.max(1, Math.floor(((hours * 60) / Math.max(5, i.intervalMinutes)) * clamp01(i.activeShare)));
  let perWave = Math.ceil(need / wavesLeft);
  if (i.pace === 'front_loaded' && i.elapsedShare < 0.5) perWave *= 2;
  if (need > 0) perWave = Math.max(perWave, Math.min(need, 10));
  const options: [WavePlan['limitedBy'], number][] = [
    ['need', perWave],
    ['batch_size', caps.batchSize],
    ['people_held', caps.available],
    ['daily_max', caps.room],
    ['wave_cap', caps.maxWave],
  ];
  let [limitedBy, size] = options[0]!;
  for (const [k, v] of options.slice(1))
    if (v < size) {
      size = v;
      limitedBy = k;
    }
  size = Math.max(0, Math.floor(size));
  if (need === 0) limitedBy = 'nothing_needed_now';
  return { size, need, wavesLeft, perWave, expectedFromOutstanding, limitedBy };
}

export interface ScheduleInput {
  target: number;
  completes: number;
  fieldStart: Date | null;
  fieldEnd: Date | null;
  now: Date;
}

/** How far behind the straight line from field start to field end the project is, in percent (0 when on time). */
export function behindSchedule(s: ScheduleInput): { elapsedShare: number; expected: number; behindPercent: number } {
  if (!s.fieldStart || !s.fieldEnd || s.fieldEnd <= s.fieldStart || s.target <= 0)
    return { elapsedShare: 0, expected: 0, behindPercent: 0 };
  const elapsedShare = clamp01(
    (s.now.getTime() - s.fieldStart.getTime()) / (s.fieldEnd.getTime() - s.fieldStart.getTime()),
  );
  const expected = s.target * elapsedShare;
  const behindPercent = expected > 0 ? Math.max(0, Math.round(((expected - s.completes) / expected) * 100)) : 0;
  return { elapsedShare, expected, behindPercent };
}

/** Share of the day outside quiet hours (equal start and end mean no quiet hours). */
export function activeShare(quietStartHour: number, quietEndHour: number): number {
  if (quietStartHour === quietEndHour) return 1;
  const quiet = (quietEndHour - quietStartHour + 24) % 24;
  return (24 - quiet) / 24;
}

/** Quality over the last day: Autopilot pauses when this share of outcomes is failed or flagged. */
export function qualityTrips(total: number, bad: number, pausePercent: number, minimum = 20): boolean {
  return total >= minimum && (bad * 100) / total >= pausePercent;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
