import type { Greeting, GreetingMoment } from '@s360/contracts';
import { api } from '@/lib/api';

export interface Asked {
  greeting: Greeting | null;
  /** 0 to 100; 0 is silent. */
  volume: number;
}

/** The person's own clock decides whether it is morning and which day it is. */
export function askGreeting(moment: Pick<GreetingMoment, 'at' | 'projectId'>): Promise<Asked | null> {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  return api<Asked>('/greetings/next', { method: 'POST', body: { ...moment, date, hour: now.getHours() } }).catch(
    () => null,
  );
}

let pending: Promise<Asked | null> | null = null;
/** Asked while the workspace opens, so that the greeting is ready with it. Belongs to signing in, not to a reload. */
export const greetSignIn = () => {
  pending = askGreeting({ at: 'signin' });
};
export const takeGreeting = () => {
  const p = pending;
  pending = null;
  return p;
};

/** Said by a page when something good was just done on it. */
export const GREET = 's360-greet';
export const greetNow = () => window.dispatchEvent(new Event(GREET));
