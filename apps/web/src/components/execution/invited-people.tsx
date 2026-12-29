'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Mail,
  MailOpen,
  MousePointerClick,
  Search,
  Send,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Flag } from '@/components/ui/flag';
import { Input } from '@/components/ui/input';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { countryName, fmtAgo, fmtTime } from '@/lib/ingestion';
import { errMsg } from './use-batch-actions';

interface Row {
  id: string;
  ref: string;
  code: string;
  panel: string;
  countryCode: string;
  cell: string;
  sentAt: string | null;
  mailOpenedAt: string | null;
  surveyOpenedAt: string | null;
  outcome: string | null;
  followUps: number;
  lastFollowUpAt: string | null;
  state: 'waiting' | 'opened' | 'finished' | 'not_sent';
  canFollowUp: boolean;
  why: string | null;
  nextAutoAt: string | null;
  autoLeft: number;
}
interface Invited {
  auto: { offsetsHours: number[] } | null;
  countries: { countryCode: string; invited: number; waiting: number; opened: number }[];
  total: number;
  page: number;
  more: boolean;
  rows: Row[];
}
interface FollowUpResult {
  followedUp: number;
  sent: number;
  skipped: Record<string, number>;
}

const DAY = 24 * 60 * 60_000;
/** Reminder times to pick from, in hours after the invitation. MADP sends at most one message a day. */
const CHOICES = [24, 48, 72, 120, 168];
const dayLabel = (h: number) => (h % 24 ? `${h} h` : h === 24 ? '1 day' : `${h / 24} days`);
const PANEL_TONE: Record<string, string> = {
  t2o: 'from-violet-500 to-fuchsia-500',
  mfr: 'from-sky-500 to-cyan-400',
  mho: 'from-emerald-500 to-teal-400',
};

/** One status in words, with its colour and icon. */
function status(r: Row): { label: string; tone: string; Icon: typeof Mail } {
  if (r.state === 'not_sent') return { label: 'Not sent', tone: 'bg-surface-3 text-muted', Icon: Mail };
  if (r.state === 'finished') {
    const o = (r.outcome ?? 'finished').replace(/_/g, ' ');
    return {
      label: o.charAt(0).toUpperCase() + o.slice(1),
      tone: r.outcome === 'complete' ? 'bg-success/15 text-success' : 'bg-surface-3 text-muted',
      Icon: Trophy,
    };
  }
  if (r.state === 'opened')
    return { label: 'Opened the survey', tone: 'bg-accent/15 text-accent', Icon: MousePointerClick };
  return r.mailOpenedAt
    ? { label: 'Read the mail, survey not opened', tone: 'bg-warning/15 text-warning', Icon: MailOpen }
    : { label: 'Mail not opened yet', tone: 'bg-danger/15 text-danger', Icon: Mail };
}

/** Sent → mail read → survey opened → finished, as four dots. */
function Steps({ r }: { r: Row }) {
  const done = [!!r.sentAt, !!r.mailOpenedAt || !!r.surveyOpenedAt, !!r.surveyOpenedAt || !!r.outcome, !!r.outcome];
  const names = ['Sent', 'Mail read', 'Survey opened', 'Finished'];
  return (
    <div
      className="mt-1.5 flex items-center gap-1"
      aria-label={names.filter((_, i) => done[i]).join(', ') || 'Not sent'}
    >
      {done.map((d, i) => (
        <span key={names[i]} className="flex items-center gap-1" title={names[i]}>
          <span
            className={cn('size-2 rounded-full', d ? 'bg-gradient-to-br from-accent to-fuchsia-500' : 'bg-surface-3')}
          />
          {i < 3 && <span className={cn('h-0.5 w-3 rounded', done[i + 1] ? 'bg-accent/60' : 'bg-surface-3')} />}
        </span>
      ))}
    </div>
  );
}

/** Why a reminder can't go now, as the time it can go when that is known. */
function whenNext(r: Row): string | null {
  if (!r.why) return null;
  if (r.why === 'Last message less than a day ago') {
    const last = [r.sentAt, r.lastFollowUpAt].filter(Boolean).map((x) => new Date(x!).getTime());
    if (last.length) return `Can send ${fmtAgo(new Date(Math.max(...last) + DAY).toISOString())}`;
  }
  return r.why;
}

/**
 * Everyone this project's survey went to, country by country, with automatic follow-up: reminders go by themselves
 * at the chosen times until the person opens the survey, and Send reminder sends one now. Each person has a short
 * member code (T2O-3FA9-C21B): MADP shows the same code and finds the member by it. Names and contacts stay in MADP.
 */
export function InvitedPeople({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const canSend = useCan('invitations.dispatch');
  const canAuto = useCan('automation.manage');
  const [country, setCountry] = useState('');
  const [show, setShow] = useState<'waiting' | 'all'>('waiting');
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState('');
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const q = useQuery({
    queryKey: ['invited', projectId, country, show, page, find],
    queryFn: () =>
      api<Invited>(
        `/projects/${projectId}/invited?show=${find ? 'all' : show}&page=${page}${country ? `&country=${country}` : ''}${
          find ? `&q=${encodeURIComponent(find)}` : ''
        }`,
      ),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['invited', projectId] });
  const follow = useMutation({
    mutationFn: (body: { ids?: string[]; countryCode?: string }) =>
      api<FollowUpResult>(`/projects/${projectId}/invited/follow-up`, { method: 'POST', body }),
    onSuccess: (r) => {
      const skipped = Object.entries(r.skipped)
        .map(([why, n]) => `${fmtN(n)}: ${why.toLowerCase()}`)
        .join('; ');
      if (r.followedUp)
        toast.success(`Reminder sent to ${fmtN(r.followedUp)}${skipped ? ` (skipped ${skipped})` : ''}`);
      else toast.warning(skipped ? `No reminder sent. ${skipped}` : 'Nobody to remind');
      setPicked(new Set());
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const d = q.data;
  const waitingHere = d
    ? country
      ? (d.countries.find((c) => c.countryCode === country)?.waiting ?? 0)
      : d.countries.reduce((n, c) => n + c.waiting, 0)
    : 0;
  const remindable = d?.rows.filter((r) => r.state === 'waiting' && r.canFollowUp) ?? [];
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Card>
      <CardHeader
        title="Invited people"
        description="Everyone the survey went to, by country. Reminders go by themselves until a person opens the survey; Send reminder sends one now. Each person has a member code that MADP shows too, so you can find them there. Names and e-mails stay in MADP."
      />
      <CardBody className="space-y-4">
        {q.error ? (
          <ErrorState error={q.error} />
        ) : !d ? (
          <Loading />
        ) : (
          <>
            <AutoFollowUp projectId={projectId} auto={d.auto} canEdit={canAuto} onSaved={refresh} />
            {!d.countries.length ? (
              <Empty title="Nobody invited yet">People appear here as soon as a batch is sent.</Empty>
            ) : (
              <>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <CountryTile
                    active={!country}
                    onClick={() => {
                      setCountry('');
                      setPage(1);
                    }}
                    title="All countries"
                    invited={d.countries.reduce((n, c) => n + c.invited, 0)}
                    waiting={d.countries.reduce((n, c) => n + c.waiting, 0)}
                    opened={d.countries.reduce((n, c) => n + c.opened, 0)}
                  />
                  {d.countries.map((c) => (
                    <CountryTile
                      key={c.countryCode}
                      code={c.countryCode}
                      active={country === c.countryCode}
                      onClick={() => {
                        setCountry(c.countryCode);
                        setPage(1);
                      }}
                      title={countryName(c.countryCode)}
                      invited={c.invited}
                      waiting={c.waiting}
                      opened={c.opened}
                    />
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex rounded-lg bg-surface-2 p-0.5 text-xs">
                    {(['waiting', 'all'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setShow(s);
                          setPage(1);
                        }}
                        className={cn(
                          'rounded-md px-3 py-1.5 font-medium transition',
                          show === s ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text',
                        )}
                      >
                        {s === 'waiting' ? 'Not opened yet' : 'Everyone'}
                      </button>
                    ))}
                  </div>
                  <form
                    className="relative"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setFind(typed.trim());
                      setPage(1);
                    }}
                  >
                    <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted" aria-hidden />
                    <Input
                      aria-label="Find by member code"
                      placeholder="Find member code, e.g. T2O-3FA9-C21B"
                      value={typed}
                      onChange={(e) => {
                        setTyped(e.target.value);
                        if (!e.target.value) setFind('');
                      }}
                      className="h-8 w-72 pl-8 font-mono text-xs"
                    />
                  </form>
                  <span className="ml-auto flex flex-wrap gap-2">
                    {canSend && picked.size > 0 && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={follow.isPending}
                        onClick={() => follow.mutate({ ids: [...picked] })}
                      >
                        <Send aria-hidden /> Send reminder to {fmtN(picked.size)} selected
                      </Button>
                    )}
                    {canSend && country && waitingHere > 0 && (
                      <Button
                        size="sm"
                        disabled={follow.isPending}
                        onClick={() => follow.mutate({ countryCode: country })}
                      >
                        <BellRing aria-hidden /> Remind all not opened in {countryName(country)}
                      </Button>
                    )}
                  </span>
                </div>

                {!d.rows.length ? (
                  <Empty
                    title={
                      find
                        ? `No member with code ${find} here`
                        : show === 'waiting'
                          ? 'Everyone here has opened the survey 🎉'
                          : 'Nobody here'
                    }
                  />
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-sm">
                      <thead className="bg-surface-2/70">
                        <tr className="text-left text-[11px] tracking-wide text-muted uppercase">
                          <th className="w-8 py-2.5 pl-3">
                            {canSend && remindable.length > 0 && (
                              <input
                                type="checkbox"
                                aria-label="Select everyone who can get a reminder now"
                                className="accent-[var(--color-accent)]"
                                checked={remindable.every((r) => picked.has(r.id))}
                                onChange={(e) =>
                                  setPicked(e.target.checked ? new Set(remindable.map((r) => r.id)) : new Set())
                                }
                              />
                            )}
                          </th>
                          <th className="py-2.5 pr-3 font-semibold">Member</th>
                          <th className="px-3 py-2.5 font-semibold">Country</th>
                          <th className="px-3 py-2.5 font-semibold">Where they are</th>
                          <th className="px-3 py-2.5 font-semibold">Automatic follow-up</th>
                          <th className="py-2.5 pr-4 pl-3 text-right font-semibold">Remind now</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {d.rows.map((r) => (
                          <PersonRow
                            key={r.id}
                            r={r}
                            canSend={canSend}
                            picked={picked.has(r.id)}
                            onPick={() => toggle(r.id)}
                            busy={follow.isPending}
                            onRemind={() => follow.mutate({ ids: [r.id] })}
                          />
                        ))}
                      </tbody>
                    </table>
                    <div className="flex items-center justify-between border-t border-border bg-surface-2/40 px-3 py-2 text-xs text-muted">
                      <span>
                        {fmtN(d.total)} {find ? 'found' : show === 'waiting' ? 'not opened yet' : 'invited'}
                      </span>
                      <span className="flex gap-2">
                        <Button size="sm" variant="ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>
                          Previous
                        </Button>
                        <Button size="sm" variant="ghost" disabled={!d.more} onClick={() => setPage(page + 1)}>
                          Next
                        </Button>
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}

function CountryTile(p: {
  code?: string;
  title: string;
  invited: number;
  waiting: number;
  opened: number;
  active: boolean;
  onClick: () => void;
}) {
  const pct = p.invited ? Math.round((p.opened / p.invited) * 100) : 0;
  return (
    <button
      type="button"
      onClick={p.onClick}
      className={cn(
        'rounded-xl border p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md',
        p.active
          ? 'border-accent bg-gradient-to-br from-accent/15 to-fuchsia-500/10 shadow-glow'
          : 'border-border bg-surface-2/60',
      )}
    >
      <span className="flex items-center gap-2 text-sm font-semibold">
        {p.code ? <Flag code={p.code} className="h-4 w-6" /> : <Sparkles className="size-4 text-accent" aria-hidden />}
        {p.title}
      </span>
      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-3">
        <span
          className="block h-full rounded-full bg-gradient-to-r from-accent to-fuchsia-500"
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="mt-1.5 flex justify-between text-[11px] text-muted">
        <span>{fmtN(p.invited)} sent</span>
        <span className="text-success">{fmtN(p.opened)} opened</span>
        <span className="text-warning">{fmtN(p.waiting)} waiting</span>
      </span>
    </button>
  );
}

function PersonRow(p: {
  r: Row;
  canSend: boolean;
  picked: boolean;
  onPick: () => void;
  busy: boolean;
  onRemind: () => void;
}) {
  const { r } = p;
  const st = status(r);
  const next = whenNext(r);
  const can = r.state === 'waiting' && r.canFollowUp;
  return (
    <tr className={cn('align-top transition hover:bg-surface-2/50', p.picked && 'bg-accent/5')}>
      <td className="py-3 pl-3">
        {p.canSend && can && (
          <input
            type="checkbox"
            aria-label={`Select ${r.code}`}
            className="mt-2 accent-[var(--color-accent)]"
            checked={p.picked}
            onChange={p.onPick}
          />
        )}
      </td>
      <td className="py-3 pr-3">
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br text-[10px] font-bold text-white shadow-sm',
              PANEL_TONE[r.panel] ?? 'from-slate-500 to-slate-400',
            )}
            title={`${r.panel.toUpperCase()} panel`}
          >
            {r.panel.toUpperCase()}
          </span>
          <div>
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono text-[13px] font-semibold tracking-wide" title={`MADP reference ${r.ref}`}>
                {r.code}
              </span>
              <button
                type="button"
                className="text-muted hover:text-accent"
                aria-label={`Copy ${r.code}`}
                title="Copy the code, to find this member in MADP"
                onClick={() => {
                  void navigator.clipboard?.writeText(r.code);
                  toast.success(`Copied ${r.code}`);
                }}
              >
                <Copy className="size-3.5" aria-hidden />
              </button>
            </span>
            <p className="text-[11px] text-muted" title={fmtTime(r.sentAt)}>
              {r.sentAt ? `Survey sent ${fmtAgo(r.sentAt)}` : 'Not sent'}
            </p>
          </div>
        </div>
      </td>
      <td className="px-3 py-3">
        <span className="inline-flex items-center gap-2">
          <Flag code={r.countryCode} />
          {countryName(r.countryCode)}
        </span>
        {r.cell && !/^whole market$/i.test(r.cell) && <p className="mt-0.5 text-[11px] text-muted">{r.cell}</p>}
      </td>
      <td className="px-3 py-3">
        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', st.tone)}>
          <st.Icon className="size-3.5" aria-hidden />
          {st.label}
        </span>
        <Steps r={r} />
      </td>
      <td className="px-3 py-3 text-xs">
        {r.state !== 'waiting' ? (
          <span className="text-muted">Stopped: not needed</span>
        ) : r.nextAutoAt ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-accent" title={fmtTime(r.nextAutoAt)}>
            <Clock className="size-3.5" aria-hidden /> Next {fmtAgo(r.nextAutoAt)}
          </span>
        ) : (
          <span className="text-muted">No more automatic reminders</span>
        )}
        <p className="mt-0.5 text-[11px] text-muted">
          {r.followUps ? `${r.followUps} sent · last ${fmtAgo(r.lastFollowUpAt)}` : 'None sent yet'}
          {r.autoLeft > 1 ? ` · ${r.autoLeft} to go` : ''}
        </p>
      </td>
      <td className="py-3 pr-4 pl-3 text-right">
        {r.state !== 'waiting' ? (
          <span className="inline-flex items-center gap-1 text-xs text-success">
            <CheckCircle2 className="size-4" aria-hidden /> Done
          </span>
        ) : can ? (
          <Button
            size="sm"
            variant="primary"
            disabled={!p.canSend || p.busy}
            title={p.canSend ? 'Mail them a reminder now, through MADP' : 'Your role can’t send reminders'}
            onClick={p.onRemind}
          >
            <BellRing aria-hidden /> Send reminder
          </Button>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] text-muted">
            <Clock className="size-3" aria-hidden /> {next}
          </span>
        )}
      </td>
    </tr>
  );
}

/** The automatic follow-up schedule: pick when reminders go by themselves, or turn them off. */
function AutoFollowUp(p: {
  projectId: string;
  auto: { offsetsHours: number[] } | null;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const saved = p.auto?.offsetsHours ?? [];
  const [hours, setHours] = useState<number[]>(saved);
  const [applyToSent, setApplyToSent] = useState(true);
  const key = saved.join(',');
  useEffect(() => setHours(key ? key.split(',').map(Number) : []), [key]);
  const changed = [...hours].sort((a, b) => a - b).join(',') !== key;
  const save = useMutation({
    mutationFn: (offsetsHours: number[]) =>
      api<{ offsetsHours: number[]; rescheduled: number }>(`/projects/${p.projectId}/invited/auto-reminders`, {
        method: 'PUT',
        body: { offsetsHours, applyToSent },
      }),
    onSuccess: (r) => {
      toast.success(
        r.offsetsHours.length
          ? `Automatic follow-up saved${r.rescheduled ? `, ${fmtN(r.rescheduled)} people get the new times` : ''}`
          : 'Automatic follow-up turned off',
      );
      p.onSaved();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const on = hours.length > 0;
  const extra = saved.filter((h) => !CHOICES.includes(h));
  return (
    <div className="rounded-xl border border-accent/30 bg-gradient-to-r from-accent/10 via-fuchsia-500/5 to-sky-500/10 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-accent to-fuchsia-500 text-white shadow-glow">
            <Sparkles className="size-4" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-semibold">
              Automatic follow-up{' '}
              <span
                className={cn(
                  'ml-1 rounded-full px-2 py-0.5 text-[11px]',
                  on ? 'bg-success/15 text-success' : 'bg-surface-3 text-muted',
                )}
              >
                {on ? 'On' : 'Off'}
              </span>
            </p>
            <p className="mt-0.5 max-w-xl text-xs text-muted">
              {p.auto
                ? 'Reminders go by themselves at these times after the survey was sent, and stop as soon as the person opens it. Quiet hours and MADP’s one message a day still apply.'
                : 'Save Mode and limits for this project first; then reminders can go by themselves.'}
            </p>
          </div>
        </div>
        {p.auto && p.canEdit && (
          <Button
            size="sm"
            variant={on ? 'secondary' : 'primary'}
            disabled={save.isPending}
            onClick={() => {
              const next = on ? [] : [24, 72];
              setHours(next);
              save.mutate(next);
            }}
          >
            {on ? 'Turn off' : 'Turn on (1 and 3 days)'}
          </Button>
        )}
      </div>
      {p.auto && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Remind after</span>
          {[...CHOICES, ...extra].map((h) => {
            const sel = hours.includes(h);
            return (
              <button
                key={h}
                type="button"
                disabled={!p.canEdit || (!sel && hours.length >= 5)}
                onClick={() => setHours(sel ? hours.filter((x) => x !== h) : [...hours, h])}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition disabled:opacity-50',
                  sel
                    ? 'border-accent bg-accent text-accent-contrast shadow-glow'
                    : 'border-border bg-surface text-muted hover:text-text',
                )}
              >
                {sel && <Check className="size-3" aria-hidden />}
                {dayLabel(h)}
              </button>
            );
          })}
          {p.canEdit && changed && (
            <>
              <label className="ml-2 inline-flex items-center gap-1.5 text-xs text-muted">
                <input type="checkbox" checked={applyToSent} onChange={(e) => setApplyToSent(e.target.checked)} />
                Also for people already invited
              </label>
              <Button size="sm" variant="primary" disabled={save.isPending} onClick={() => save.mutate(hours)}>
                Save
              </Button>
            </>
          )}
          {!p.canEdit && <span className="text-[11px] text-muted">Your role can’t change this.</span>}
        </div>
      )}
    </div>
  );
}
