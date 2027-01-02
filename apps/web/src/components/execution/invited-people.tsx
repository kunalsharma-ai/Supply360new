'use client';
import { SURVEY_AUDIENCE_LABELS, type SurveyAudience } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  DoorOpen,
  Filter,
  Hourglass,
  Mail,
  MailOpen,
  MousePointerClick,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Flag } from '@/components/ui/flag';
import { AUDIENCE_LOOK } from '@/components/audience/looks';
import { IconTile } from '@/components/fun/icon-tile';
import { PanelLogo, PANEL_NAME } from '@/components/ui/panel-logo';
import { Input } from '@/components/ui/input';
import { Block, Empty, ErrorState, Loading } from '@/components/ui/states';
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
  audience: SurveyAudience;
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
  result: Result | null;
}
type Result = 'complete' | 'screenout' | 'quota_full' | 'dropout' | 'in_survey' | 'rejected';
type Counts = { invited: number; waiting: number; opened: number } & Record<Result, number>;
interface Invited {
  auto: { offsetsHours: number[] } | null;
  countries: ({ countryCode: string } & Counts)[];
  panels: ({ panel: string } & Counts)[];
  /** Over the whole project; missing until the API has its new version. */
  audiences?: ({ audience: SurveyAudience } & Counts)[];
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
/** Survey results, in the words a project manager uses, from verified outcomes. */
const RESULTS: { key: Result; label: string; tone: string; Icon: typeof Mail; hint: string }[] = [
  {
    key: 'complete',
    label: 'Complete',
    tone: 'bg-success/15 text-success border-success/30',
    Icon: Trophy,
    hint: 'Finished the survey',
  },
  {
    key: 'screenout',
    label: 'Screen-out',
    tone: 'bg-danger/10 text-danger border-danger/30',
    Icon: Ban,
    hint: 'Terminated: did not qualify',
  },
  {
    key: 'quota_full',
    label: 'Quota full',
    tone: 'bg-amber-400/20 text-warning border-amber-500/40',
    Icon: Users,
    hint: 'Their quota was already full',
  },
  {
    key: 'dropout',
    label: 'Drop-out',
    tone: 'bg-orange-500/10 text-[color-mix(in_oklab,var(--color-orange-600)_60%,var(--color-text))] border-orange-500/30',
    Icon: DoorOpen,
    hint: 'Opened the survey and left without finishing (no result 2 hours after opening)',
  },
  {
    key: 'in_survey',
    label: 'In the survey',
    tone: 'bg-accent/15 text-accent border-accent/30',
    Icon: Hourglass,
    hint: 'Opened it less than 2 hours ago, no result yet',
  },
  {
    key: 'rejected',
    label: 'Rejected',
    tone: 'bg-surface-3 text-muted border-border',
    Icon: ShieldAlert,
    hint: 'Quality fail, duplicate, security or technical error',
  },
];
const KNOWN_PANELS = ['t2o', 'mfr', 'mho'];
const ZERO: Counts = {
  invited: 0,
  waiting: 0,
  opened: 0,
  complete: 0,
  screenout: 0,
  quota_full: 0,
  dropout: 0,
  in_survey: 0,
  rejected: 0,
};
const sum = (xs: Counts[]): Counts =>
  xs.reduce(
    (a, x) =>
      Object.fromEntries(Object.keys(ZERO).map((k) => [k, a[k as keyof Counts] + x[k as keyof Counts]])) as Counts,
    ZERO,
  );

/** One status in words, with its colour and icon. */
function status(r: Row): { label: string; tone: string; Icon: typeof Mail } {
  if (r.state === 'not_sent') return { label: 'Not sent', tone: 'bg-surface-3 text-muted', Icon: Mail };
  const res = RESULTS.find((x) => x.key === r.result);
  if (res) {
    const o = r.outcome && res.key === 'rejected' ? r.outcome.replace(/_/g, ' ') : null;
    return { label: o ? `Rejected: ${o}` : res.label, tone: res.tone, Icon: res.Icon };
  }
  if (r.state === 'finished' || r.state === 'opened')
    return { label: 'Opened the survey', tone: 'bg-accent/15 text-accent', Icon: MousePointerClick };
  return r.mailOpenedAt
    ? { label: 'Read the mail, survey not opened', tone: 'bg-amber-400/20 text-warning', Icon: MailOpen }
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
          <span className={cn('size-2 rounded-full', d ? 'bg-accent' : 'bg-surface-3')} />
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
  const [panel, setPanel] = useState('');
  const [result, setResult] = useState<Result | ''>('');
  const [audience, setAudience] = useState<SurveyAudience | ''>('');
  const q = useQuery({
    queryKey: ['invited', projectId, country, show, page, find, panel, result, audience],
    queryFn: () =>
      api<Invited>(
        `/projects/${projectId}/invited?show=${find ? 'all' : show}&page=${page}${country ? `&country=${country}` : ''}${
          find ? `&q=${encodeURIComponent(find)}` : ''
        }${panel ? `&panel=${panel}` : ''}${result ? `&result=${result}` : ''}${audience ? `&audience=${audience}` : ''}`,
      ),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['invited', projectId] });
  const follow = useMutation({
    mutationFn: (body: { ids?: string[]; countryCode?: string; panel?: string; audience?: string; all?: true }) =>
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
  // panels are counted within the chosen country, so this is everyone not opened in the country and panel in view
  const waitingHere = d ? sum(panel ? d.panels.filter((x) => x.panel === panel) : d.panels).waiting : 0;
  const scope = [
    country && countryName(country),
    panel && panel.toUpperCase(),
    audience && SURVEY_AUDIENCE_LABELS[audience],
  ]
    .filter(Boolean)
    .join(' · ');
  const remindable = d?.rows.filter((r) => r.state === 'waiting' && r.canFollowUp) ?? [];
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  // Before the first batch there is nobody to show, and the sending plan says what to do.
  if (q.isLoading) return <Block className="h-[34rem] rounded-2xl" />;
  if (!q.error && !d?.countries.length && !audience) return null;
  return (
    <Card>
      <CardHeader
        title="Invited people"
        description="Reminders go by themselves until a person opens the survey; Send reminder sends one now. Find a person in MADP by the same member code."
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
                {d.audiences?.some((a) => a.audience !== 'adults') && (
                  <AudienceStrip
                    all={d.audiences}
                    active={audience}
                    onPick={(a) => {
                      setAudience(a);
                      setCountry('');
                      setPanel('');
                      setPage(1);
                    }}
                  />
                )}
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <CountryTile
                    active={!country}
                    onClick={() => {
                      setCountry('');
                      setPage(1);
                    }}
                    title="All countries"
                    c={sum(d.countries)}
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
                      c={c}
                    />
                  ))}
                </div>

                <PanelStrip
                  panels={d.panels}
                  active={panel}
                  onPick={(x) => {
                    setPanel(x);
                    setPage(1);
                  }}
                />
                <ResultStrip
                  c={sum(panel ? d.panels.filter((x) => x.panel === panel) : d.panels)}
                  active={result}
                  onPick={(x) => {
                    setResult(x);
                    setPage(1);
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <div className={cn('flex rounded-lg bg-surface-2 p-0.5 text-xs', result && 'opacity-50')}>
                    {(['waiting', 'all'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setShow(s);
                          setResult('');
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
                    {canSend && waitingHere > 0 && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={follow.isPending}
                        title="Everyone who can get a reminder now gets one; the others are skipped and counted"
                        onClick={() =>
                          follow.mutate({
                            all: true,
                            ...(country ? { countryCode: country } : {}),
                            ...(panel ? { panel } : {}),
                            ...(audience ? { audience } : {}),
                          })
                        }
                      >
                        <Zap aria-hidden /> Remind all {fmtN(waitingHere)} not opened{scope ? ` (${scope})` : ''}
                      </Button>
                    )}
                  </span>
                </div>

                {!d.rows.length ? (
                  <Empty
                    title={
                      find
                        ? `No member with code ${find} here`
                        : result
                          ? `Nobody here: ${RESULTS.find((x) => x.key === result)!.label.toLowerCase()} 0`
                          : show === 'waiting'
                            ? 'Everyone here has opened the survey 🎉'
                            : 'Nobody here'
                    }
                  />
                ) : (
                  <div className="dt dt-scroll rounded-xl border border-border" tabIndex={0}>
                    <table role="table" className="w-full text-sm">
                      <thead role="rowgroup" className="bg-surface-2/70">
                        <tr role="row" className="text-left text-xs tracking-wide text-muted uppercase">
                          <th role="columnheader" className="w-8 py-2.5 pl-3">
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
                          <th role="columnheader" className="py-2.5 pr-3 font-semibold">
                            Member
                          </th>
                          <th role="columnheader" className="px-3 py-2.5 font-semibold">
                            Country
                          </th>
                          <th role="columnheader" className="px-3 py-2.5 font-semibold">
                            Where they are
                          </th>
                          <th role="columnheader" className="px-3 py-2.5 font-semibold">
                            Automatic follow-up
                          </th>
                          <th role="columnheader" className="py-2.5 pr-4 pl-3 text-right font-semibold">
                            Remind now
                          </th>
                        </tr>
                      </thead>
                      <tbody role="rowgroup" className="divide-y divide-border">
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
                        {fmtN(d.total)}{' '}
                        {find
                          ? 'found'
                          : result
                            ? RESULTS.find((x) => x.key === result)!.label.toLowerCase()
                            : show === 'waiting'
                              ? 'not opened yet'
                              : 'invited'}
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

function CountryTile(p: { code?: string; title: string; c: Counts; active: boolean; onClick: () => void }) {
  const { c } = p;
  const pct = c.invited ? Math.round((c.complete / c.invited) * 100) : 0;
  return (
    <button
      type="button"
      onClick={p.onClick}
      className={cn(
        'rounded-2xl border-2 p-4 text-left transition-colors hover:border-text',
        p.active ? 'border-accent bg-accent/10' : 'border-transparent bg-surface-2',
      )}
    >
      <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
        {p.code ? <Flag code={p.code} className="h-4 w-6" /> : <Sparkles className="size-4 text-accent" aria-hidden />}
        {p.title}
        <span className="ml-auto text-xs font-medium text-success">{pct}% complete</span>
      </span>
      <span className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        {(
          [
            ['complete', 'bg-success'],
            ['screenout', 'bg-danger'],
            ['quota_full', 'bg-warning'],
            ['dropout', 'bg-orange-500'],
            ['in_survey', 'bg-accent'],
            ['rejected', 'bg-slate-400'],
          ] as const
        ).map(([k, bg]) => (
          <span key={k} className={bg} style={{ width: `${c.invited ? (c[k] / c.invited) * 100 : 0}%` }} />
        ))}
      </span>
      <span className="mt-1.5 flex flex-wrap justify-between gap-x-2 text-xs text-muted">
        <span>{fmtN(c.invited)} sent</span>
        <span className="text-success">{fmtN(c.complete)} complete</span>
        <span className="text-warning">{fmtN(c.waiting)} not opened</span>
      </span>
    </button>
  );
}

/** Adults, parents and teens of this project, each with how many got the survey and how it went. */
function AudienceStrip(p: {
  all: ({ audience: SurveyAudience } & Counts)[];
  active: SurveyAudience | '';
  onPick: (a: SurveyAudience | '') => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-3" data-testid="audience-strip">
      {p.all.map((c) => {
        const { icon, tint } = AUDIENCE_LOOK[c.audience];
        const on = p.active === c.audience;
        return (
          <button
            key={c.audience}
            type="button"
            aria-pressed={on}
            title={on ? 'Show everyone again' : `Show only ${SURVEY_AUDIENCE_LABELS[c.audience].toLowerCase()}`}
            onClick={() => p.onPick(on ? '' : c.audience)}
            className={cn(
              'flex items-center gap-3 rounded-2xl border p-3 text-left transition',
              on ? 'border-accent bg-accent/10' : 'border-border bg-surface hover:bg-surface-2',
            )}
          >
            <IconTile icon={icon} tint={tint} size="sm" />
            <span className="min-w-0">
              <span className="block text-sm font-bold">{SURVEY_AUDIENCE_LABELS[c.audience]}</span>
              <span className="flex flex-wrap gap-x-3 text-xs text-muted">
                <span>{fmtN(c.invited)} sent</span>
                <span>{fmtN(c.opened)} opened</span>
                <span className="text-success">{fmtN(c.complete)} complete</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Every panel (T2O, MFR, MHO and any other), with its people and completes; click to show one. */
function PanelStrip(p: { panels: ({ panel: string } & Counts)[]; active: string; onPick: (panel: string) => void }) {
  const all = [...new Set([...KNOWN_PANELS, ...p.panels.map((x) => x.panel)])];
  const of = (k: string): Counts => p.panels.find((x) => x.panel === k) ?? ZERO;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-muted">Panel</span>
      {['', ...all].map((k) => {
        const c = k ? of(k) : sum(p.panels);
        return (
          <button
            key={k || 'all'}
            type="button"
            onClick={() => p.onPick(k)}
            className={cn(
              'inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-xs transition',
              p.active === k ? 'border-accent bg-accent/10' : 'border-border bg-surface hover:bg-surface-2',
              k && !c.invited && 'border-dashed',
            )}
          >
            {k ? (
              <PanelLogo panel={k} size={24} />
            ) : (
              <span className="grid size-6 place-items-center rounded-full bg-accent text-xs font-bold text-accent-contrast">
                ALL
              </span>
            )}
            <span className="font-semibold">{k ? (PANEL_NAME[k] ?? k.toUpperCase()) : 'All panels'}</span>
            <span className="font-medium">{fmtN(c.invited)} sent</span>
            <span className="text-success">{fmtN(c.complete)} complete</span>
          </button>
        );
      })}
    </div>
  );
}

/** The results of the people in view; click one to list only those people. */
function ResultStrip(p: { c: Counts; active: Result | ''; onPick: (r: Result | '') => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {RESULTS.map((x) => (
        <button
          key={x.key}
          type="button"
          title={`${x.hint}. Click to list them.`}
          onClick={() => p.onPick(p.active === x.key ? '' : x.key)}
          className={cn(
            'flex items-start gap-2.5 rounded-2xl border-0 p-3.5 text-left transition-colors hover:border-text',
            x.tone,
            p.active === x.key && 'ring-2 ring-current',
          )}
        >
          <span className="min-w-0">
            <span className="font-display block text-3xl leading-none font-extrabold text-text">
              {fmtN(p.c[x.key])}
            </span>
            <span className="mt-1.5 flex items-center gap-1.5 text-xs font-bold">
              <x.Icon className="size-4 shrink-0" aria-hidden /> {x.label}
            </span>
          </span>
          {p.active === x.key && <Filter className="ml-auto size-3.5" aria-label="Filtered" />}
        </button>
      ))}
    </div>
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
    <tr role="row" className={cn('align-top transition hover:bg-surface-2/50', p.picked && 'bg-accent/5')}>
      <td role="cell" className="py-3 pl-3">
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
      <td role="cell" data-head="Member" className="py-3 pr-3">
        <div className="flex items-center gap-2.5">
          <PanelLogo panel={r.panel} size={34} />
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
            <p className="text-xs text-muted" title={fmtTime(r.sentAt)}>
              {r.audience && r.audience !== 'adults' && (
                <span className="font-semibold text-text">{r.audience === 'teens' ? 'Teen' : 'Parent'} · </span>
              )}
              {PANEL_NAME[r.panel] ?? r.panel.toUpperCase()} · {r.sentAt ? `sent ${fmtAgo(r.sentAt)}` : 'not sent'}
            </p>
          </div>
        </div>
      </td>
      <td role="cell" data-head="Country" className="px-3 py-3">
        <span className="inline-flex items-center gap-2">
          <Flag code={r.countryCode} />
          {countryName(r.countryCode)}
        </span>
        {r.cell && !/^whole market$/i.test(r.cell) && <p className="mt-0.5 text-xs text-muted">{r.cell}</p>}
      </td>
      <td role="cell" data-head="Where they are" className="px-3 py-3">
        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', st.tone)}>
          <st.Icon className="size-3.5" aria-hidden />
          {st.label}
        </span>
        <Steps r={r} />
      </td>
      <td role="cell" data-head="Automatic follow-up" className="px-3 py-3 text-xs">
        {r.state !== 'waiting' ? (
          <span className="text-muted">Stopped: not needed</span>
        ) : r.nextAutoAt ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-accent" title={fmtTime(r.nextAutoAt)}>
            <Clock className="size-3.5" aria-hidden /> Next {fmtAgo(r.nextAutoAt)}
          </span>
        ) : (
          <span className="text-muted">No more automatic reminders</span>
        )}
        <p className="mt-0.5 text-xs text-muted">
          {r.followUps ? `${r.followUps} sent · last ${fmtAgo(r.lastFollowUpAt)}` : 'None sent yet'}
          {r.autoLeft > 1 ? ` · ${r.autoLeft} to go` : ''}
        </p>
      </td>
      <td role="cell" data-head="Remind now" className="py-3 pr-4 pl-3 text-right">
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
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted">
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
    <div className="rounded-2xl bg-surface-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid tile-m size-9 shrink-0 place-items-center rounded-full">
            <Sparkles className="size-4" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-semibold">
              Automatic follow-up{' '}
              <span
                className={cn(
                  'ml-1 rounded-full px-2 py-0.5 text-xs',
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
                    ? 'border-accent bg-accent text-accent-contrast'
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
          {!p.canEdit && <span className="text-xs text-muted">Your role can’t change this.</span>}
        </div>
      )}
    </div>
  );
}
