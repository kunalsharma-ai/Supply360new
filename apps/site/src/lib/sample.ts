/** The sums of the sample calculator. Checked in sample.test.ts. */
const Z = { 90: 1.645, 95: 1.96, 99: 2.576 } as const;
export type Sure = keyof typeof Z;

/** Completes for a margin of error in per cent, at the most careful share (50 %). */
export function completesFor(margin: number, sure: Sure, people?: number) {
  const e = margin / 100;
  const n = (Z[sure] ** 2 * 0.25) / e ** 2;
  return Math.ceil(people && people > 0 ? n / (1 + (n - 1) / people) : n);
}
/** From the completes back to the people to invite. Rates in per cent. */
export function invitesFor(completes: number, ir: number, finish: number, respond: number) {
  const qualify = completes / (finish / 100);
  const start = qualify / (ir / 100);
  return { qualify: Math.ceil(qualify), start: Math.ceil(start), invite: Math.ceil(start / (respond / 100)) };
}
