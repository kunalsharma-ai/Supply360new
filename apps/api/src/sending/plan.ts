import type { SendingPlanCell } from '@s360/contracts';
import { MIN_RATE, OUTSTANDING_YIELD } from '../autopilot/pacing.js';

/**
 * The arithmetic of the sending plan, pure so it is easy to test and explain.
 *
 * Invitations needed for a quota = (completes still missing - completes expected from invitations still open) ÷
 * completes per invitation. They are spread over the days, one batch a day. Quotas of different groups in one
 * country overlap (every person is in one gender and in one age group), so each group brings its share of the country.
 */
export interface PlanInput {
  id: string;
  countryCode: string;
  name: string;
  isMarketCell: boolean;
  /** SampTrek quota group; quotas in the same group add up to the country. */
  group: string;
  target: number;
  completes: number;
  sent: number;
  /** Sent, still valid, no outcome yet. */
  outstanding: number;
  /** Completes per invitation, 0..1. */
  rate: number;
  ready: number;
  held: number;
  cap: number;
}

export const DEFAULT_DAYS = 3;
export const MAX_DAYS = 5;
/** The longest plan a person may confirm (the contract's `days`, 1 to 30). */
export const LONGEST_PLAN = 30;
/** The contract's largest batch. */
export const MAX_BATCH = 5000;

/** Leaves the last field day free for late answers, and never plans further ahead than MAX_DAYS. */
export const suggestedDays = (daysLeft: number | null) =>
  daysLeft === null ? DEFAULT_DAYS : Math.min(MAX_DAYS, Math.max(1, daysLeft - 1));

function needs(cells: PlanInput[]): number[] {
  const groups = new Map<string, Set<string>>();
  for (const c of cells)
    (groups.get(c.countryCode) ?? groups.set(c.countryCode, new Set()).get(c.countryCode)!).add(c.group);
  return cells.map((c) => {
    const missing = c.target - c.completes;
    if (missing <= 0) return 0;
    const rate = Math.max(MIN_RATE, c.rate);
    const n = (missing - c.outstanding * rate * OUTSTANDING_YIELD) / rate / groups.get(c.countryCode)!.size;
    // Floating point must not turn an exact 200 into 201.
    return Math.max(0, Math.ceil(n - 1e-9));
  });
}

/**
 * Days the plan still takes at a batch size a person already confirmed, at most LONGEST_PLAN: a longer plan filled
 * the form with a number it refuses, and its Start button stayed off without a word (Kunal, 2027-01-01).
 */
export const daysAt = (cells: PlanInput[], batchSize: number) =>
  Math.min(LONGEST_PLAN, Math.max(1, ...needs(cells).map((n) => Math.ceil(n / batchSize))));

export function planCells(cells: PlanInput[], days: number, maxBatch = MAX_BATCH, holdAll = false): SendingPlanCell[] {
  return needs(cells).map((need, i) => {
    const c = cells[i]!;
    const next = Math.min(maxBatch, Math.ceil(need / days));
    // Samp360 DIY sends the later batches by itself in the other two ways, so everyone needed is held at the start.
    const toHold = Math.max(0, (holdAll ? need : next) - c.ready);
    return {
      id: c.id,
      countryCode: c.countryCode,
      name: c.name,
      isMarketCell: c.isMarketCell,
      target: c.target,
      completes: c.completes,
      sent: c.sent,
      need,
      next,
      ready: c.ready,
      toHold,
      raiseLimitTo: c.held + toHold > c.cap ? c.held + toHold : null,
    };
  });
}
