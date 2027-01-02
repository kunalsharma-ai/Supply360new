'use client';
import type { ConsoleAuditEvent } from '@s360/contracts';
import { fmtTime } from '@/lib/ingestion';

const PART: Record<string, string> = {
  workspace: 'Workspace',
  subscription: 'Subscription',
  user: 'Person',
  plan: 'Plan',
  feature: 'Feature',
  price: 'Price',
  oidc: 'Client sign-in',
  ticket: 'Ticket',
  enquiry: 'Enquiry',
  admin: 'Console admin',
  settings: 'Settings',
  mail: 'Mail',
  console: 'Console',
};
/** "workspace.suspended" as "Workspace suspended". */
export const sayAction = (a: string) => {
  const [part = '', what = ''] = a.split('.');
  return `${PART[part] ?? part} ${what.replaceAll('_', ' ')}`;
};
const LABEL: Record<string, string> = {
  planId: 'Plan id',
  userLimit: 'Limit of people',
  endsOn: 'Ends on',
  startsOn: 'Starts on',
  trialEndsOn: 'Trial ends on',
  mfaEnabled: 'Two-step sign-in',
  validUntil: 'To confirm until',
  priceText: 'Text in place of a price',
  public: 'On the websites',
  registerUrl: 'Registration form',
};
const label = (k: string) => {
  const t = LABEL[k] ?? k.replace(/([A-Z])/g, ' $1').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const show = (v: unknown): string =>
  v === null || v === undefined || v === ''
    ? 'none'
    : typeof v === 'boolean'
      ? v
        ? 'yes'
        : 'no'
      : Array.isArray(v)
        ? v.length
          ? v.map(show).join(', ')
          : 'none'
        : typeof v === 'object'
          ? Object.entries(v)
              .map(([k, x]) => `${k}: ${show(x)}`)
              .join(', ')
          : String(v);
const fields = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Only what differs, old and new. */
function Changes({ e }: { e: ConsoleAuditEvent }) {
  const [a, b] = [fields(e.before), fields(e.after)];
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]),
  );
  if (!keys.length && !e.reason && !e.ip) return null;
  return (
    <details className="mt-1 text-sm">
      <summary className="w-fit cursor-pointer font-semibold text-accent">Details</summary>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 break-words">
        {e.reason && <Line k="Reason">{e.reason}</Line>}
        {keys.map((k) => (
          <Line key={k} k={label(k)}>
            {e.before !== null && k in a && <span className="text-muted line-through">{show(a[k])}</span>}{' '}
            {k in b && show(b[k])}
          </Line>
        ))}
        {e.ip && <Line k="From address">{e.ip}</Line>}
      </dl>
    </details>
  );
}
const Line = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <>
    <dt className="text-muted">{k}</dt>
    <dd>{children}</dd>
  </>
);

export function LogLines({ items, here }: { items: ConsoleAuditEvent[]; here?: boolean }) {
  return (
    <ol className="divide-y divide-border">
      {items.map((e) => (
        <li key={e.id} className="px-5 py-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <p className="min-w-0 break-words">
              <span className="font-semibold">{sayAction(e.action)}</span>
              {e.target && <span>: {e.target}</span>}
              {!here && e.workspace && e.workspace !== e.target && <span className="text-muted">, {e.workspace}</span>}
            </p>
            <p className="text-sm text-muted">
              {e.actor}, {fmtTime(e.at)}
            </p>
          </div>
          <Changes e={e} />
        </li>
      ))}
    </ol>
  );
}
