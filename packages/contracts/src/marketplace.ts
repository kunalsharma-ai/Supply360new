import { z } from 'zod';

/**
 * SampTrek Marketplace sample requests in Samp360 DIY. Every step has an Automatic and a Manual way:
 * - matching: `auto` uses a MADP attribute straight away when its name and every value are the same as the panel's
 *   (nothing is guessed); anything else waits for a person. `manual`: a person confirms every match (the same-name
 *   ones are offered as suggestions).
 * - apply: `auto` puts each new request and each released batch on the project's quota cells as soon as everything
 *   is matched. `manual`: a person presses Apply (and Apply batch N).
 * - launch: `auto` launches the project in Samp360 DIY (holds people, ready, live) as soon as a request is applied and
 *   every launch check passes, with SampTrek's own entry link; `manual`: a person presses Launch on the project.
 * Sending stays with the project's execution mode (manual, semi-automatic or Autopilot).
 */
export const StepMode = z.enum(['auto', 'manual']);
export type StepMode = z.infer<typeof StepMode>;

export const MarketplaceSettings = z.object({
  matching: StepMode,
  apply: StepMode,
  launch: StepMode.default('manual'),
});
export type MarketplaceSettings = z.output<typeof MarketplaceSettings>;
export const MARKETPLACE_DEFAULTS: MarketplaceSettings = { matching: 'manual', apply: 'manual', launch: 'manual' };

/** A person's match: the MADP attribute and, for each panel value, the MADP values it stands for. */
export const AttributeMatchPut = z.object({
  madpKey: z.string().min(1).max(100),
  values: z.record(z.string().min(1).max(300), z.array(z.string().trim().min(1).max(200)).min(1).max(20)),
});
export type AttributeMatchPut = z.infer<typeof AttributeMatchPut>;

export type SampleRequestState =
  'waiting_project' | 'needs_vendor' | 'needs_matching' | 'ready' | 'applied' | 'new_batch' | 'stopped' | 'completed';

export const SAMPLE_REQUEST_STATES: Record<SampleRequestState, string> = {
  waiting_project: 'Waiting for the project from SampTrek',
  needs_vendor: 'Samp360 DIY is not a vendor in a market yet',
  needs_matching: 'Attributes to match with MADP',
  ready: 'Ready to apply',
  applied: 'Applied: audience on the project',
  new_batch: 'New batch released at SampTrek',
  stopped: 'Stopped at SampTrek',
  completed: 'Completed',
};
