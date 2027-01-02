'use client';
import {
  ALL_FEATURES,
  FEATURES,
  PRICE_STATE_LABELS,
  SUBSCRIPTION_LABELS,
  TICKET_STATUS_LABELS,
  type FeatureKey,
  type OneTimeLink,
  type PriceState,
  type SubscriptionState,
  type TicketStatus,
} from '@s360/contracts';
import { ChevronLeft, ChevronRight, Copy, Search } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { fmtN, fmtTime } from '@/lib/ingestion';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { CheckChip } from '../ui/choice';
import { Dialog } from '../ui/dialog';
import { Field } from '../ui/field';
import { Input, Textarea } from '../ui/input';
import { Empty } from '../ui/states';
import { useConsole } from './session';

export const NoAccess = () => (
  <div className="card rounded-2xl">
    <Empty title="Your role does not open this page" art="security">
      Ask a primary admin of the Console if you need it.
    </Empty>
  </div>
);

const SUB_TONE: Record<SubscriptionState, 'neutral' | 'accent' | 'success' | 'danger'> = {
  none: 'neutral',
  trial: 'accent',
  active: 'success',
  expired: 'danger',
  cancelled: 'danger',
};
export const SubBadge = ({ s }: { s: SubscriptionState }) => <Badge tone={SUB_TONE[s]}>{SUBSCRIPTION_LABELS[s]}</Badge>;
export const OnBadge = ({ s }: { s: string }) => (
  <Badge tone={s === 'active' ? 'success' : 'danger'}>{s === 'active' ? 'Active' : s}</Badge>
);
const TICKET_TONE: Record<TicketStatus, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'> = {
  new: 'accent',
  open: 'warning',
  in_progress: 'accent',
  waiting: 'neutral',
  escalated: 'danger',
  resolved: 'success',
  closed: 'neutral',
};
export const TicketBadge = ({ s }: { s: TicketStatus }) => (
  <Badge tone={TICKET_TONE[s]}>{TICKET_STATUS_LABELS[s]}</Badge>
);
export const featureName = (k: FeatureKey) => FEATURES.find((f) => f.key === k)!.name;

const PRICE_TONE: Record<PriceState, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'> = {
  asked: 'warning',
  priced: 'accent',
  confirmed: 'success',
  declined: 'danger',
  withdrawn: 'neutral',
  refused: 'neutral',
  launched: 'success',
};
export const PriceBadge = ({ s }: { s: PriceState }) => <Badge tone={PRICE_TONE[s]}>{PRICE_STATE_LABELS[s]}</Badge>;

/** One number with its name, set in type like the numbers of Home. */
export function Num({ label, value, hint, href }: { label: string; value: number; hint?: ReactNode; href?: string }) {
  const inner = (
    <>
      <span className="font-semibold group-hover:text-accent">{label}</span>
      <span className="font-display mt-2 block text-4xl leading-none font-extrabold sm:text-5xl">{fmtN(value)}</span>
      {hint && <span className="mt-2 block text-sm text-muted">{hint}</span>}
    </>
  );
  const box = 'group flex min-w-0 flex-col border-t-2 border-text pt-3';
  return href ? (
    <Link href={href} className={box}>
      {inner}
    </Link>
  ) : (
    <div className={box}>{inner}</div>
  );
}

export function FeatureChips({ value, onChange }: { value: FeatureKey[]; onChange: (v: FeatureKey[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {FEATURES.map((f) => (
        <CheckChip
          key={f.key}
          checked={value.includes(f.key)}
          onChange={(on) => onChange(ALL_FEATURES.filter((k) => (k === f.key ? on : value.includes(k))))}
        >
          {f.name}
        </CheckChip>
      ))}
    </div>
  );
}

/** Asks why before something serious happens. The reason goes to the log. */
export function ReasonDialog({
  title,
  description,
  button,
  danger,
  busy,
  onClose,
  onGo,
}: {
  title: string;
  description: string;
  button: string;
  danger?: boolean;
  busy: boolean;
  onClose: () => void;
  onGo: (reason: string) => void;
}) {
  const go = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onGo(String(new FormData(e.currentTarget).get('reason')));
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={title} description={description}>
      <form onSubmit={go} className="space-y-4">
        <Field label="Why" required hint="It stays in the log here and in the workspace's own log.">
          <Textarea name="reason" minLength={3} maxLength={500} rows={3} autoFocus />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={busy}>
            {button}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** A one-time link, shown this once. */
export function LinkDialog({
  link,
  who,
  note,
  onClose,
}: {
  link: Omit<OneTimeLink, 'mailed'>;
  who: string;
  /** What happened with the mail. */
  note: string;
  onClose: () => void;
}) {
  const copy = () =>
    navigator.clipboard.writeText(link.url).then(
      () => toast.success('Link copied'),
      () => toast.error('Mark the link and copy it yourself'),
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`A link for ${who}`} description={note}>
      <Field label="One-time link" hint={`It works once, until ${fmtTime(link.expiresAt)}. It is not shown again.`}>
        <Input readOnly value={link.url} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
      </Field>
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={copy}>
          <Copy /> Copy
        </Button>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}

const SIZE = 50;
/** A list the server searches and pages, because it can be long. */
export function usePaged<T>(path: string, label: string, more = '') {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const text = useDeferredValue(q.trim());
  useEffect(() => setPage(0), [text, more]);
  const r = useConsole<{ items: T[]; total: number }>(
    `${path}?limit=${SIZE}&offset=${page * SIZE}${text ? `&q=${encodeURIComponent(text)}` : ''}${more}`,
  );
  // The last page stays on screen while the next one is on its way.
  const [kept, setKept] = useState(r.data);
  useEffect(() => {
    if (r.data) setKept(r.data);
  }, [r.data]);
  const data = r.data ?? kept;
  const total = data?.total ?? 0;
  const search = (
    <div className="relative w-full sm:max-w-xs">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <Input
        aria-label={label}
        placeholder={label}
        className="h-10 pl-9"
        value={q}
        maxLength={200}
        onChange={(e) => setQ(e.target.value)}
      />
    </div>
  );
  const footer = total > SIZE && (
    <>
      <span role="status" className="mr-2 tabular-nums">
        {page * SIZE + 1} to {Math.min(total, (page + 1) * SIZE)} of {fmtN(total)}
      </span>
      <Button size="sm" disabled={!page} onClick={() => setPage(page - 1)}>
        <ChevronLeft /> Back
      </Button>
      <Button size="sm" disabled={(page + 1) * SIZE >= total} onClick={() => setPage(page + 1)}>
        Next <ChevronRight />
      </Button>
    </>
  );
  return { items: data?.items, error: r.error, loading: !data && r.isLoading, search, footer, pageSize: SIZE, text };
}
