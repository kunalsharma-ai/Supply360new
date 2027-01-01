'use client';
import {
  EntryLinkApproval,
  IGNORE_EFFECT,
  MAX_SEND_TOTAL,
  type LaunchReadiness,
  type QuickPlanCell,
  type QuickResult,
  type ReachView,
  type SendPage,
  type SendStart,
  type SendStyle,
} from '@s360/contracts';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Rocket, Send, Timer, TriangleAlert, Users, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { AudienceDialog } from '@/components/audience/audience-dialog';
import { greetNow } from '@/components/greetings/ask';
import { errMsg, usePlan } from '@/components/quick/plan';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { describeCriteria, fmtN, type Catalogue, type ProjectQuotas, type QuotaCell } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { countryName } from '@/lib/ingestion';
import { spread } from './spread';
import { people, reachQuery, refreshSends, useSends } from './use-sends';

const linkOk = (url: string) => EntryLinkApproval.safeParse({ entryUrl: url.trim() }).success;
const nameOf = (c: QuickPlanCell) =>
  c.isMarketCell ? countryName(c.countryCode) : `${countryName(c.countryCode)} · ${c.name}`;
const whole = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : 0);

const STYLES: { key: SendStyle; label: string; text: string; icon: LucideIcon }[] = [
  { key: 'full', label: 'Full launch', text: 'Everyone gets it now', icon: Rocket },
  { key: 'soft', label: 'Soft launch', text: 'A few first, then you send the rest', icon: Timer },
  { key: 'batches', label: 'In batches', text: 'A group at a time, by itself', icon: Layers },
];
const EVERY = [
  [30, '30 minutes'],
  [60, '1 hour'],
  [180, '3 hours'],
  [360, '6 hours'],
  [720, '12 hours'],
  [1440, '1 day'],
] as const;

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-3 flex items-center gap-2.5 text-lg font-bold">
        <span
          aria-hidden
          className="grid size-7 place-items-center rounded-full bg-accent text-sm font-bold text-accent-contrast"
        >
          {n}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/** One audience: who they are, how many can get the survey, and how many of them should. */
function Audience({
  c,
  who,
  reach,
  loading,
  error,
  value,
  onValue,
  onChoose,
}: {
  c: QuickPlanCell;
  who: string;
  reach: ReachView | undefined;
  loading: boolean;
  error: unknown;
  value: string;
  onValue: (v: string) => void;
  onChoose?: () => void;
}) {
  const can = reach?.canInvite ?? 0;
  const left = reach?.excluded ?? [];
  return (
    <li data-testid="send-cell" className="rounded-2xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-base font-bold">{nameOf(c)}</p>
          <p className="mt-0.5 text-sm text-muted">{who}</p>
          {c.needed > 0 && <p className="mt-0.5 text-sm text-muted">{fmtN(c.needed)} completes needed</p>}
        </div>
        {onChoose && (
          <Button type="button" size="sm" onClick={onChoose}>
            <Users /> Change audience
          </Button>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div aria-live="polite" className="min-w-0 flex-1 basis-56">
          {loading ? (
            <p className="text-sm text-muted">Counting people</p>
          ) : error ? (
            <p className="text-sm text-warning">{errMsg(error)}</p>
          ) : reach?.canInvite == null ? (
            <p className="text-sm text-warning">
              Fewer than {reach?.minimum ?? 5} people can get this now. Choose a wider audience.
            </p>
          ) : (
            <p className="text-sm text-muted">
              <strong
                className="font-display mr-1.5 text-3xl font-extrabold text-text tabular-nums"
                data-testid="reach"
              >
                {fmtN(can)}
              </strong>
              people can get it now
            </p>
          )}
          {!!reach?.invited && <p className="text-sm text-muted">{people(reach.invited)} got it already</p>}
          {left.length > 0 && (
            <details className="mt-1 text-sm">
              <summary className="cursor-pointer rounded-md font-medium text-accent">
                {c.available ? `Why not all ${fmtN(c.available)}?` : 'Who is left out?'}
              </summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted">
                {left.map((x) => (
                  <li key={x.reason}>
                    {fmtN(x.count)} {x.text}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <div>
          <Label htmlFor={`send-${c.id}`}>How many should get it</Label>
          <div className="flex items-center gap-2">
            <Input
              id={`send-${c.id}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_SEND_TOTAL}
              className="w-40"
              placeholder="0"
              value={value}
              onChange={(e) => onValue(e.target.value)}
            />
            <Button type="button" disabled={!can} onClick={() => onValue(String(Math.min(can, MAX_SEND_TOTAL)))}>
              All
            </Button>
          </div>
        </div>
      </div>
      {can > 0 && whole(value) > can && (
        <p className="mt-2 text-sm text-warning">Only {people(can)} can get it now, so it goes to them.</p>
      )}
    </li>
  );
}

/**
 * Everything to get a survey to people, in one window: who, how many, for how many points, and all at once, a few
 * first or in batches. With `launch` the same press puts the project live.
 */
export function SendDialog({
  projectId,
  projectName,
  launch,
  onClose,
}: {
  projectId: string;
  projectName: string;
  /** What Launch still needs to know. Left out for a project that is live. */
  launch?: LaunchReadiness;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const plan = usePlan(projectId, true);
  const page = useSends(projectId);
  const catalogue = useQuery({
    queryKey: ['audience-attributes'],
    queryFn: () => api<Catalogue>('/audience/attributes'),
    retry: false,
  });
  const quotas = useQuery({
    queryKey: ['quotas', projectId],
    queryFn: () => api<ProjectQuotas>(`/projects/${projectId}/quotas`),
  });
  const maySend = useCan('invitations.dispatch');
  const mayMap = useCan('quotas.manage');
  const attrs = catalogue.data?.attributes ?? [];
  const cells = plan.data?.cells ?? [];
  const reaches = useQueries({ queries: cells.map((c) => reachQuery(projectId, c.id, c.criteria)) });

  const [links, setLinks] = useState<Record<string, string>>({});
  const [noLinks, setNoLinks] = useState(false);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [all, setAll] = useState('');
  const [title, setTitle] = useState<string | null>(null);
  const [points, setPoints] = useState<string | null>(null);
  const [picked, setPicked] = useState<SendStyle | null>(null);
  const [own, setOwn] = useState(false);
  const [first, setFirst] = useState('');
  const [wave, setWave] = useState('');
  const [every, setEvery] = useState(60);
  const [atNight, setAtNight] = useState(false);
  const [choosing, setChoosing] = useState<QuotaCell | null>(null);
  const [live, setLive] = useState(false);

  const order = page.data?.order ?? null;
  const style = picked ?? order?.style ?? 'full';
  const bySource = !!order && order.style !== 'full' && style === order.style && !own;
  const memberTitle = title ?? page.data?.memberTitle ?? '';
  const memberPoints = points ?? page.data?.memberPoints?.toString() ?? '';
  const can = (i: number) => reaches[i]?.data?.canInvite ?? 0;
  const wanted = cells.map((c, i) => ({ id: c.id, count: Math.min(whole(counts[c.id] ?? ''), can(i)) }));
  const total = wanted.reduce((a, c) => a + c.count, 0);
  const firstPart = bySource
    ? Math.max(1, Math.round((total * order.released) / order.completes))
    : style === 'soft'
      ? Math.min(total, whole(first || String(Math.max(1, Math.ceil(total / 10)))))
      : style === 'batches'
        ? Math.min(total, whole(wave || String(Math.max(1, Math.ceil(total / 5)))))
        : total;
  const launching = !!launch && !live;
  const missing = launching ? launch.missingLinks : [];
  // Without a link is fine once the person says so; a half-typed one is not.
  const linksReady = missing.every((cc) => linkOk(links[cc] ?? '') || (noLinks && !links[cc]?.trim()));
  const night = page.data?.night ?? [];

  const go = useMutation({
    mutationFn: async (send: boolean) => {
      if (launching || cells.some((c) => !c.chosen)) {
        await api<QuickResult>(`/projects/${projectId}/quick-setup`, {
          method: 'POST',
          body: {
            launch: launching,
            entryLinks: Object.fromEntries(
              missing.filter((cc) => linkOk(links[cc] ?? '')).map((cc) => [cc, links[cc]!.trim()]),
            ),
            ignore: launching ? [...launch.skippable.map((c) => c.key), ...(noLinks ? ['entry_link'] : [])] : [],
          },
        });
        // It is live from here on: if sending is refused, the next press only sends.
        if (launching) setLive(true);
      }
      if (!send) return null;
      const body: SendStart = {
        cells: wanted.filter((c) => c.count > 0),
        style,
        bySource,
        anyHour: atNight,
        memberTitle: memberTitle.trim(),
        memberPoints: Number(memberPoints),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...(!bySource && style === 'soft' ? { first: firstPart } : {}),
        ...(!bySource && style === 'batches' ? { waveSize: firstPart, everyMinutes: every } : {}),
      };
      return api<SendPage>(`/projects/${projectId}/sends`, { method: 'POST', body });
    },
    onSuccess: (r) => {
      const s = r?.sends[0];
      if (!s) toast.success('Launched');
      else if (s.sent) toast.success(`Sent to ${people(s.sent)}${s.status === 'running' ? ' so far' : ''}`);
      else toast.success(s.waiting ? 'Ready. It goes by itself as soon as it may' : 'Sending has started');
      if (launching) greetNow();
      onClose();
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => refreshSends(qc),
  });

  const counting = reaches.some((r) => r.isLoading);
  const ready =
    !go.isPending && !plan.isLoading && !plan.data?.blockers.length && linksReady && (launching || !page.data?.stopped);
  const sendable =
    ready &&
    !counting &&
    maySend &&
    total > 0 &&
    firstPart > 0 &&
    memberPoints.trim() !== '' &&
    memberTitle.trim().length > 1;
  const label = `${launching ? 'Launch and send' : 'Send'} to ${firstPart < total ? 'the first ' : ''}${people(firstPart)}`;

  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => !o && !go.isPending && onClose()}
      title={launching ? `Launch ${projectName}` : `Send ${projectName}`}
      description="Choose who gets it and how many, give the points, and send."
    >
      <form
        className="space-y-7"
        onSubmit={(e) => {
          e.preventDefault();
          if (sendable) go.mutate(true);
        }}
      >
        {missing.map((cc) => {
          const v = links[cc] ?? '';
          const bad = !!v.trim() && !linkOk(v);
          return (
            <div key={cc}>
              <Label htmlFor={`link-${cc}`}>Survey link for {countryName(cc)}</Label>
              <Input
                id={`link-${cc}`}
                type="url"
                required={!noLinks}
                aria-invalid={bad}
                aria-describedby={`link-${cc}-help`}
                placeholder="https://samptrek.example/s/Ab12Cd34?vid=[UID]"
                value={v}
                onChange={(e) => setLinks({ ...links, [cc]: e.target.value })}
              />
              <p id={`link-${cc}-help`} className={cn('mt-1 text-xs', bad ? 'text-danger' : 'text-muted')}>
                {bad
                  ? 'The link must start with https:// and contain [UID].'
                  : 'Copy it from SampTrek: the project, Vendors & links, Samp360 DIY, live link. You paste it only once.'}
              </p>
            </div>
          );
        })}
        {missing.length > 0 && (
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--accent)]"
              checked={noLinks}
              onChange={(e) => setNoLinks(e.target.checked)}
            />
            <span>
              Launch without a missing link
              <span className="block text-xs text-muted">{IGNORE_EFFECT.entry_link}</span>
            </span>
          </label>
        )}
        {[...(plan.data?.blockers ?? []), ...(!launching && page.data?.stopped ? [page.data.stopped] : [])].map((b) => (
          <p
            key={b}
            role="status"
            className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-400/20 p-4 text-sm text-warning"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {b}
          </p>
        ))}

        <Step n={1} title="Who gets it">
          {plan.isLoading ? (
            <Loading label="Finding the right people" />
          ) : plan.error ? (
            <ErrorState error={plan.error} />
          ) : (
            <>
              {cells.length > 1 && (
                <div className="mb-3 flex flex-wrap items-end gap-3 rounded-2xl bg-surface-2 p-4">
                  <div>
                    <Label htmlFor="send-all">How many in all</Label>
                    <Input
                      id="send-all"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={MAX_SEND_TOTAL}
                      className="w-44"
                      placeholder="0"
                      disabled={counting}
                      value={all}
                      onChange={(e) => {
                        setAll(e.target.value);
                        const parts = spread(
                          whole(e.target.value),
                          cells.map((c, i) => ({ weight: c.needed, most: can(i) })),
                        );
                        setCounts(Object.fromEntries(cells.map((c, i) => [c.id, String(parts[i])])));
                      }}
                    />
                  </div>
                  <p className="min-w-0 flex-1 basis-56 pb-2 text-sm text-muted">
                    Type one number and it is shared over the quotas below, or type each one yourself.
                  </p>
                </div>
              )}
              <ul className="space-y-3">
                {cells.map((c, i) => {
                  const q = quotas.data?.cells.find((x) => x.id === c.id);
                  return (
                    <Audience
                      key={c.id}
                      c={c}
                      who={describeCriteria(c.criteria, attrs)}
                      reach={reaches[i]?.data}
                      loading={!!reaches[i]?.isLoading}
                      error={reaches[i]?.error}
                      value={counts[c.id] ?? ''}
                      onValue={(v) => {
                        setAll('');
                        setCounts({ ...counts, [c.id]: v });
                      }}
                      onChoose={mayMap && q ? () => setChoosing(q) : undefined}
                    />
                  );
                })}
              </ul>
            </>
          )}
        </Step>

        <Step n={2} title="Survey name and points">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
            <div>
              <Label htmlFor="send-title">Name members see</Label>
              <Input
                id="send-title"
                data-icon="tag"
                required
                minLength={2}
                maxLength={160}
                value={memberTitle}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="send-points">Reward points</Label>
              <Input
                id="send-points"
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                placeholder="e.g. 500"
                value={memberPoints}
                onChange={(e) => setPoints(e.target.value)}
              />
            </div>
          </div>
        </Step>

        <Step n={3} title="How it goes out">
          <div role="radiogroup" aria-label="How it goes out" className="grid gap-3 sm:grid-cols-3">
            {STYLES.map((s) => (
              <label
                key={s.key}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 focus-within:ring-2 focus-within:ring-ring',
                  style === s.key ? 'border-accent bg-accent/10' : 'border-border bg-surface hover:border-accent/50',
                )}
              >
                <input
                  type="radio"
                  name="style"
                  className="sr-only"
                  checked={style === s.key}
                  onChange={() => setPicked(s.key)}
                />
                <s.icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
                <span>
                  <span className="block text-base font-bold">{s.label}</span>
                  <span className="block text-sm text-muted">{s.text}</span>
                </span>
              </label>
            ))}
          </div>
          {bySource ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-2 p-4 text-sm">
              <p className="min-w-0 flex-1 basis-64">
                As ordered in SampTrek ({order.code}): {fmtN(order.released)} of {fmtN(order.completes)} completes are
                released. {total > 0 ? `${people(firstPart)} get it now and the rest` : 'The rest'} when SampTrek
                releases more.
              </p>
              <Button type="button" size="sm" onClick={() => setOwn(true)}>
                Set it myself
              </Button>
            </div>
          ) : style === 'soft' ? (
            <div className="mt-3 rounded-2xl bg-surface-2 p-4">
              <Label htmlFor="send-first">How many first</Label>
              <Input
                id="send-first"
                type="number"
                inputMode="numeric"
                min={1}
                className="w-40"
                placeholder={total ? String(firstPart) : '0'}
                value={first}
                onChange={(e) => setFirst(e.target.value)}
              />
            </div>
          ) : style === 'batches' ? (
            <div className="mt-3 flex flex-wrap gap-4 rounded-2xl bg-surface-2 p-4">
              <div>
                <Label htmlFor="send-wave">People in one batch</Label>
                <Input
                  id="send-wave"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  className="w-40"
                  placeholder={total ? String(firstPart) : '0'}
                  value={wave}
                  onChange={(e) => setWave(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="send-every">A new batch every</Label>
                <Select
                  id="send-every"
                  data-icon="clock"
                  className="w-44"
                  value={every}
                  onChange={(e) => setEvery(Number(e.target.value))}
                >
                  {EVERY.map(([m, t]) => (
                    <option key={m} value={m}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          ) : null}
          {night.length > 0 && (
            <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-2xl border border-border p-4 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-[var(--accent)]"
                checked={atNight}
                onChange={(e) => setAtNight(e.target.checked)}
              />
              <span>
                <span className="font-semibold">Send now, even at night</span>
                <span className="block text-muted">
                  It is night in {night.map((n) => countryName(n.countryCode)).join(', ')}. Without this, people there
                  get it at {new Date(night[0]!.opensAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}{' '}
                  your time.
                </span>
              </span>
            </label>
          )}
        </Step>

        {launching && launch.skippable.length > 0 && (
          <details className="rounded-2xl border border-border p-4 text-sm">
            <summary className="cursor-pointer rounded-md font-medium">
              Not complete, and ignored when you launch
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {launch.skippable.map((c) => (
                <li key={c.key}>
                  {c.text}
                  <span className="block text-xs text-muted">{IGNORE_EFFECT[c.key]}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
          {launching && (
            <Button
              type="button"
              className="mr-auto"
              disabled={!ready || !cells.length}
              onClick={() => go.mutate(false)}
            >
              Launch only, send later
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="h-auto min-h-11 max-w-full py-2 whitespace-normal"
            disabled={!sendable}
          >
            <Send />
            {go.isPending ? 'Sending' : total > 0 ? label : launching ? 'Launch and send' : 'Send'}
          </Button>
        </div>
      </form>
      {choosing && (
        <AudienceDialog
          cell={choosing}
          suggestion={cells.find((c) => c.id === choosing.id && !c.chosen)}
          projectId={projectId}
          attrs={attrs}
          onClose={() => setChoosing(null)}
          onSaved={() => {
            for (const k of ['quotas', 'quick-setup', 'reach', 'project']) void qc.invalidateQueries({ queryKey: [k] });
          }}
        />
      )}
    </Dialog>
  );
}
