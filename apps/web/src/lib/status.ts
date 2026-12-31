export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

/**
 * Every state the API can name, in plain words and with one colour each. The same state looks the same on every page:
 * green is going well or done, amber waits for something, red needs a person, blue is on its way, grey is over.
 */
const STATES: Record<string, [string, Tone]> = {
  // Projects
  imported: ['Not launched', 'accent'],
  ready: ['Not launched', 'accent'],
  live: ['Live', 'success'],
  paused: ['Paused', 'warning'],
  source_hold: ['On hold', 'danger'],
  hold: ['On hold', 'danger'],
  closed: ['Closed', 'neutral'],
  completed: ['Completed', 'success'],
  cancelled: ['Cancelled', 'neutral'],
  archived: ['Archived', 'neutral'],
  // Work that runs by itself
  pending: ['Pending', 'warning'],
  queued: ['Waiting', 'warning'],
  proposed: ['Needs approval', 'warning'],
  approved: ['Approved', 'success'],
  sending: ['Sending', 'accent'],
  sent: ['Sent', 'success'],
  delivered: ['Delivered', 'success'],
  processing: ['Working', 'accent'],
  running: ['Running', 'accent'],
  processed: ['Processed', 'success'],
  finished: ['Finished', 'success'],
  done: ['Done', 'success'],
  acknowledged: ['Booked', 'success'],
  unavailable: ['MADP cannot take it yet', 'danger'],
  building: ['Being made', 'accent'],
  accepted: ['Accepted', 'danger'],
  dismissed: ['Dismissed', 'neutral'],
  ignored: ['Ignored', 'neutral'],
  blocked: ['Blocked', 'danger'],
  failed: ['Failed', 'danger'],
  rejected: ['Rejected', 'danger'],
  refused: ['Refused', 'danger'],
  expired: ['Expired', 'neutral'],
  overdue: ['Overdue', 'danger'],
  // Visits to a survey link
  click: ['Opened', 'success'],
  prefetch: ['Link scanner', 'warning'],
  invalid: ['Invalid', 'danger'],
  // People and connections
  active: ['Active', 'success'],
  disabled: ['Turned off', 'neutral'],
  invited: ['Invited', 'accent'],
  enabled: ['On', 'success'],
  open: ['Open', 'accent'],
};

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replaceAll('_', ' ');
export const statusLabel = (v: string) => STATES[v]?.[0] ?? sentence(v);
export const statusTone = (v: string): Tone => STATES[v]?.[1] ?? 'neutral';
/** A code from the API, such as `quiet_hours`, as words. */
export const words = (v: string | null | undefined) => (v ? sentence(v) : '—');
