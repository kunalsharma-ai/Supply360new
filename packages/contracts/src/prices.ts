import { z } from 'zod';

/**
 * Samp360 DIY costs nothing to use. What a project costs is asked for each time: the client describes it, the Samp360 DIY
 * team answers with a price, and the client confirms or declines the launch. No price is ever worked out by the app.
 */
export const PRICE_STATES = ['asked', 'priced', 'confirmed', 'declined', 'withdrawn', 'refused', 'launched'] as const;
export type PriceState = (typeof PRICE_STATES)[number];
/** As the Console says it. */
export const PRICE_STATE_LABELS: Record<PriceState, string> = {
  asked: 'Waits for a price',
  priced: 'Price sent',
  confirmed: 'Launch confirmed',
  declined: 'Declined by the client',
  withdrawn: 'Withdrawn by the client',
  refused: 'No offer possible',
  launched: 'Launched',
};

const whole = (min: number, max: number) =>
  z
    .number('Enter a number')
    .int('Enter a whole number')
    .min(min, `Enter at least ${min}`)
    .max(max, `Enter at most ${max}`);
export const PriceAsk = z.object({
  title: z.string().trim().min(4, 'Name the project in a few words').max(140),
  details: z.string().trim().min(10, 'Say who should take part, at least 10 characters').max(4000),
  countries: z
    .array(z.string().regex(/^[A-Z]{2}$/))
    .min(1, 'Choose at least one country')
    .max(60)
    .transform((c) => [...new Set(c)]),
  completes: whole(1, 1_000_000),
  minutes: whole(1, 120),
  neededBy: z.iso.date('Use a date such as 2027-03-31').nullable(),
});
export type PriceAsk = z.infer<typeof PriceAsk>;

const amount = z
  .number('Enter the price')
  .positive('Enter the price')
  .max(999_999_999)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-4, 'Two decimals at most');
const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Three letters, such as INR');
/** For the whole project. */
export const PriceAnswer = z.object({
  price: amount,
  currency,
  /** The last day the client can confirm it. Null: open. */
  validUntil: z.iso.date('Use a date such as 2027-03-31').nullable(),
  note: z.string().trim().max(2000),
});
export type PriceAnswer = z.infer<typeof PriceAnswer>;
export const PriceRefusal = z.object({ note: z.string().trim().min(3, 'Say why, in a few words').max(2000) });
/** Confirming names the price that was on the screen, so nobody confirms one that has just changed. */
export const PriceDecision = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('confirm'), price: z.number(), currency, note: z.string().trim().max(1000) }),
  z.object({ decision: z.literal('decline'), note: z.string().trim().max(1000) }),
  z.object({ decision: z.literal('withdraw'), note: z.string().trim().max(1000) }),
]);
export type PriceDecision = z.infer<typeof PriceDecision>;

export interface PriceRequest extends PriceAsk {
  id: string;
  number: number;
  status: PriceState;
  askedBy: string;
  price: number | null;
  currency: string | null;
  validUntil: string | null;
  teamNote: string | null;
  pricedAt: string | null;
  clientNote: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface ConsolePriceRequest extends PriceRequest {
  workspaceId: string;
  workspace: string;
  email: string;
}
export interface PriceRequests {
  /** False while the Console is switched off: then nobody could answer. */
  open: boolean;
  items: PriceRequest[];
}
/** A price with a last day cannot be confirmed after it. `today` is an ISO date. */
export const isPriceOver = (r: { status: PriceState; validUntil: string | null }, today: string) =>
  r.status === 'priced' && r.validUntil !== null && r.validUntil < today;
