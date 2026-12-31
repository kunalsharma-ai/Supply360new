import {
  BUILT_IN_GREETINGS,
  type GreetingEvery,
  type GreetingInput,
  type GreetingMessage,
} from '@s360/contracts';

export interface StoredMessage extends GreetingInput {
  id: string;
  builtIn: string | null;
  archived: boolean;
}

/** The built-in messages with a workspace's changes, followed by its own. */
export function mergeMessages(stored: StoredMessage[]): GreetingMessage[] {
  const changed = new Map(stored.filter((s) => s.builtIn).map((s) => [s.builtIn!, s]));
  const pick = (s: GreetingInput): GreetingInput => ({
    kind: s.kind,
    title: s.title,
    line: s.line,
    from: s.from,
    to: s.to,
    yearly: s.yearly,
  });
  return [
    ...BUILT_IN_GREETINGS.map((b) => {
      const c = changed.get(b.id);
      const now = pick(c ?? b);
      return {
        ...now,
        id: b.id,
        builtIn: true,
        edited: JSON.stringify(now) !== JSON.stringify(pick(b)),
        archived: c?.archived ?? false,
      };
    }),
    ...stored
      .filter((s) => !s.builtIn)
      .map((s) => ({ ...pick(s), id: s.id, builtIn: false, edited: false, archived: s.archived })),
  ];
}

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Is `date` the yearly return of `day` (MM-DD)? Somebody born on 29 February is greeted on the 28th in other years. */
export const isDayOfYear = (day: string, date: string) =>
  date.slice(5) === day || (day === '02-29' && date.slice(5) === '02-28' && !leap(Number(date.slice(0, 4))));

/** The person's own date, unless their clock is more than a day off: nobody can call up next year's greetings. */
export function trustedDate(date: string, now = new Date()): string {
  const off = Math.abs(Date.parse(date) + 43_200_000 - now.getTime());
  return off <= 36 * 3_600_000 ? date : now.toISOString().slice(0, 10);
}

export function inSeason(m: Pick<GreetingMessage, 'from' | 'to' | 'yearly'>, date: string): boolean {
  if (!m.from || !m.to) return true;
  if (!m.yearly) return m.from <= date && date <= m.to;
  const [a, b, d] = [m.from.slice(5), m.to.slice(5), date.slice(5)];
  // A season such as 20 December to 5 January goes over the end of the year.
  return a <= b ? a <= d && d <= b : a <= d || d <= b;
}

/** What makes a greeting that can come again count as the same one. */
export function periodKey(every: GreetingEvery, date: string, sessionId: string): string {
  if (every === 'signin') return sessionId;
  if (every === 'day') return date;
  if (every === 'month') return date.slice(0, 7);
  // The Monday of the week.
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return `w${d.toISOString().slice(0, 10)}`;
}

/** One not seen yet, at random; when all were seen, the one that was seen longest ago. `seen` is newest first. */
export function pickMessage<T extends { id: string }>(all: T[], seen: string[], random = Math.random): T | null {
  const fresh = all.filter((m) => !seen.includes(m.id));
  if (fresh.length) return fresh[Math.floor(random() * fresh.length)]!;
  return [...all].sort((a, b) => seen.indexOf(b.id) - seen.indexOf(a.id))[0] ?? null;
}
