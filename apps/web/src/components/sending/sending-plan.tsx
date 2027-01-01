'use client';
import {
  MODE_LABELS,
  PANEL_LABELS,
  type ExecutionMode,
  type PanelCode,
  type SendingPlanStart,
  type SendingPlanView,
  type SendingResult,
} from '@s360/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PencilLine, Send, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { NewBatch } from '@/components/execution/new-batch';
import { BatchesTable } from '@/components/execution/batches-table';
import { errMsg, useBatchActions } from '@/components/execution/use-batch-actions';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { hh, type ProjectExecution } from '@/lib/execution';
import { countryName } from '@/lib/ingestion';

const WAYS: Record<ExecutionMode, string> = {
  manual: 'You press a button for every batch. Good for the first project.',
  semi_auto: 'Samp360 DIY makes a batch every day. It goes out only after you approve it.',
  auto: 'Samp360 DIY sends the batches and stops by itself when something looks wrong.',
};
const people = (n: number) => `${fmtN(n)} ${n === 1 ? 'person' : 'people'}`;
const cellText = (c: SendingPlanView['cells'][number]) =>
  c.isMarketCell ? countryName(c.countryCode) : `${countryName(c.countryCode)} · ${c.name}`;

function Numbers({ v }: { v: SendingPlanView }) {
  const items = [
    ['Completes', `${fmtN(v.completes)} of ${fmtN(v.target)}`],
    ['Invited so far', fmtN(v.sent)],
    ['Still to invite', `about ${fmtN(v.need)}`],
    ['Complete out of 100 invited', `${v.estimated ? 'about ' : ''}${v.per100}`],
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(([k, x]) => (
        <div key={k} className="rounded-xl border border-border bg-surface-2 px-4 py-3">
          <dt className="text-sm text-muted">{k}</dt>
          <dd className="font-display mt-0.5 text-xl font-extrabold tabular-nums">{x}</dd>
        </div>
      ))}
    </dl>
  );
}

function CellTable({ v }: { v: SendingPlanView }) {
  return (
    <details>
      <summary className="cursor-pointer rounded-md text-sm font-medium text-accent">
        Numbers for each country and quota
      </summary>
      <div className="mt-3 dt dt-scroll rounded-xl border border-border" tabIndex={0}>
        <table role="table" className="w-full text-sm">
          <thead role="rowgroup">
            <tr role="row" className="border-b border-border text-left text-xs text-muted">
              <th role="columnheader" className="py-2 pr-3 font-medium">
                Quota
              </th>
              <th role="columnheader" className="px-3 py-2 text-right font-medium">
                Completes
              </th>
              <th role="columnheader" className="px-3 py-2 text-right font-medium">
                Still to invite
              </th>
              <th role="columnheader" className="px-3 py-2 text-right font-medium">
                Next batch
              </th>
              <th role="columnheader" className="py-2 pl-3 text-right font-medium">
                Held and ready
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="divide-y divide-border">
            {v.cells.map((c) => (
              <tr role="row" key={c.id}>
                <td role="cell" data-head="Quota" className="py-2 pr-3">
                  {cellText(c)}
                </td>
                <td role="cell" data-head="Completes" className="px-3 py-2 text-right tabular-nums">
                  {fmtN(c.completes)} / {fmtN(c.target)}
                </td>
                <td role="cell" data-head="Still to invite" className="px-3 py-2 text-right tabular-nums">
                  {fmtN(c.need)}
                </td>
                <td role="cell" data-head="Next batch" className="px-3 py-2 text-right font-semibold tabular-nums">
                  {fmtN(c.next)}
                </td>
                <td role="cell" data-head="Held and ready" className="py-2 pl-3 text-right tabular-nums">
                  {fmtN(c.ready)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function RaiseLimits({ v, on, set }: { v: SendingPlanView; on: boolean; set: (b: boolean) => void }) {
  const up = v.cells.filter((c) => c.raiseLimitTo !== null);
  const may = useCan('allocation.manage');
  if (!up.length || !may) return null;
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface-2 p-3 text-sm">
      <input type="checkbox" className="mt-0.5 size-4" checked={on} onChange={(e) => set(e.target.checked)} />
      <span>
        Raise the limit on people held
        <span className="block text-xs text-muted">
          This plan needs more than the limit allows:{' '}
          {up.map((c) => `${cellText(c)} to ${fmtN(c.raiseLimitTo!)}`).join(', ')}. Without it, fewer people are
          invited.
        </span>
      </span>
    </label>
  );
}

function PlanForm({
  projectId,
  first,
  onSaved,
  onCancel,
}: {
  projectId: string;
  first: SendingPlanView;
  onSaved: (r: SendingResult) => void;
  onCancel?: () => void;
}) {
  const can: Record<ExecutionMode, boolean> = {
    manual: useCan('invitations.dispatch'),
    semi_auto: true,
    auto: useCan('execution.approve'),
  };
  const [way, setWay] = useState<ExecutionMode>(first.way ?? 'manual');
  const [days, setDays] = useState(Math.min(30, Math.max(1, first.days)));
  const [title, setTitle] = useState(first.memberTitle);
  const [points, setPoints] = useState(first.memberPoints?.toString() ?? '');
  const [raise, setRaise] = useState(true);
  const mayRaise = useCan('allocation.manage');
  const okDays = Number.isInteger(days) && days >= 1 && days <= 30;
  const plan = useQuery({
    queryKey: ['execution', 'plan', projectId, days, way],
    queryFn: () => api<SendingPlanView>(`/projects/${projectId}/sending-plan?days=${days}&way=${way}`),
    enabled: okDays,
    placeholderData: keepPreviousData,
  });
  const v = plan.data ?? first;
  const start = useMutation({
    mutationFn: () => {
      const body: SendingPlanStart = {
        way,
        days,
        memberTitle: title.trim(),
        memberPoints: Number(points),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        raiseLimits: mayRaise && raise && v.cells.some((c) => c.raiseLimitTo !== null),
      };
      return api<SendingResult>(`/projects/${projectId}/sending-plan`, { method: 'POST', body });
    },
    onSuccess: onSaved,
    onError: (e) => toast.error(errMsg(e)),
  });
  const panels = v.limits.allowedPanels.map((p) => PANEL_LABELS[p as PanelCode] ?? p).join(', ');
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        start.mutate();
      }}
    >
      <p className="max-w-3xl text-base">
        To reach {fmtN(v.target)} completes, invite <strong data-testid="plan-need">about {people(v.need)}</strong>.
        Over {days} day{days === 1 ? '' : 's'}, that is <strong>{fmtN(v.next)} a day</strong>.
        {v.estimated && (
          <span className="text-muted">
            {' '}
            This is an estimate from the project&apos;s numbers. It gets better as answers come in.
          </span>
        )}
      </p>
      <div className="grid gap-4 sm:grid-cols-[7rem_minmax(0,1fr)_9rem]">
        <div>
          <Label htmlFor="plan-days">Days</Label>
          <Input
            id="plan-days"
            type="number"
            min={1}
            max={30}
            required
            value={days || ''}
            onChange={(e) => setDays(Number(e.target.value))}
          />
          {!okDays && <p className="mt-1 text-xs text-danger">1 to 30 days</p>}
        </div>
        <div>
          <Label htmlFor="plan-title">Survey name members see</Label>
          <Input
            id="plan-title"
            data-icon="tag"
            required
            minLength={2}
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="plan-points">Points</Label>
          <Input
            id="plan-points"
            type="number"
            min={0}
            max={100000}
            required
            placeholder="e.g. 500"
            value={points}
            onChange={(e) => setPoints(e.target.value)}
          />
        </div>
        <p className="text-xs text-muted sm:col-span-3">
          The name is made from the survey topic, so members never see the client or the full project name. Points go to
          members whose complete is approved.
        </p>
      </div>
      <fieldset>
        <legend className="mb-2 text-base font-bold">Who sends the batches?</legend>
        <div className="grid gap-2 lg:grid-cols-3">
          {(Object.keys(WAYS) as ExecutionMode[]).map((m) => (
            <label
              key={m}
              className={cn(
                'flex items-start gap-2.5 rounded-xl border-2 p-4 text-sm',
                can[m] ? 'cursor-pointer' : 'cursor-not-allowed',
                way === m ? 'border-accent bg-accent/10' : 'border-border bg-surface',
              )}
            >
              <input
                type="radio"
                name="way"
                className="mt-0.5 size-4"
                checked={way === m}
                disabled={!can[m]}
                onChange={() => setWay(m)}
              />
              <span>
                <span className="text-base font-bold">{MODE_LABELS[m]}</span>
                <span className="mt-0.5 block text-xs text-muted">{WAYS[m]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <RaiseLimits v={v} on={raise} set={setRaise} />
      <CellTable v={v} />
      <p className="text-xs text-muted">
        Goes to {panels}.{' '}
        {v.limits.quietStartHour === v.limits.quietEndHour
          ? 'No quiet hours.'
          : `Nothing is sent from ${hh(v.limits.quietStartHour)} to ${hh(v.limits.quietEndHour)} ${v.limits.quietHoursBy === 'country' ? "in each country's own time" : (v.limits.timezone ?? '')}.`}{' '}
        {v.limits.reminderOffsetsHours.length
          ? `Reminders after ${v.limits.reminderOffsetsHours.join(' and ')} hours.`
          : 'No reminders.'}{' '}
        At most {fmtN(v.dailyMax)} a day.{' '}
        <Link className="text-accent underline underline-offset-2" href={`/automation?project=${projectId}`}>
          Change these limits
        </Link>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="h-auto min-h-11 max-w-full py-2 whitespace-normal"
          disabled={start.isPending || !!v.stopped || !v.need || !can[way] || !okDays || plan.isPlaceholderData}
        >
          <Send />
          {start.isPending
            ? 'Working'
            : way === 'manual'
              ? `Send the first batch to ${people(v.next)}`
              : way === 'semi_auto'
                ? 'Start, and ask me for each batch'
                : 'Start automatic sending'}
        </Button>
        {onCancel && (
          <Button type="button" size="lg" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

/** After the plan is confirmed: how far it is, and the one thing to press, if there is one. */
function Running({
  projectId,
  v,
  onResult,
  onEdit,
}: {
  projectId: string;
  v: SendingPlanView;
  onResult: (r: SendingResult) => void;
  onEdit?: () => void;
}) {
  const canSend = useCan('invitations.dispatch');
  const [raise, setRaise] = useState(true);
  const mayRaise = useCan('allocation.manage');
  const { actions, dialog } = useBatchActions();
  const x = useQuery({
    queryKey: ['execution', 'project', projectId],
    queryFn: () => api<ProjectExecution>(`/projects/${projectId}/execution`),
  });
  const next = useMutation({
    mutationFn: () =>
      api<SendingResult>(`/projects/${projectId}/sending-plan/next-batch`, {
        method: 'POST',
        body: { raiseLimits: mayRaise && raise && v.cells.some((c) => c.raiseLimitTo !== null) },
      }),
    onSuccess: onResult,
    onError: (e) => toast.error(errMsg(e)),
  });
  const open = (x.data?.batches ?? []).filter((b) => ['proposed', 'approved', 'blocked'].includes(b.status));
  const done = (x.data?.batches ?? []).filter((b) => !open.includes(b));
  const cell = (id: string) => {
    const c = x.data?.cells.find((k) => k.id === id);
    return c ? { countryCode: c.countryCode, cellName: c.name } : {};
  };
  const waiting = open.filter((b) => b.status === 'proposed').length;
  // Every quota that needs people has its batch already: a second one would only be refused.
  const queued = v.cells.every(
    (c) => !c.next || open.some((b) => b.cellId === c.id && (b.status === 'proposed' || b.status === 'approved')),
  );
  return (
    <div className="space-y-5">
      <Numbers v={v} />
      <p className="flex items-start gap-2 text-sm">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
        <span>
          {!v.need
            ? 'Enough people are invited for now. Samp360 DIY works it out again when answers come in.'
            : v.way === 'manual'
              ? queued
                ? 'The batch below is ready and goes out by itself at its time. You have nothing to do.'
                : `The next batch is ${people(v.next)}. Send it tomorrow, or now if answers are slow.`
              : v.way === 'semi_auto'
                ? waiting
                  ? `${waiting} batch${waiting === 1 ? ' waits' : 'es wait'} for your approval below.`
                  : 'Samp360 DIY makes the next batch by itself, and it waits here for your approval.'
                : 'Samp360 DIY sends the batches by itself. You have nothing to do unless it asks.'}{' '}
          <span className="text-muted">Members see “{v.memberTitle}”.</span>
        </span>
      </p>
      {v.memberPoints === null && (
        <p
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-400/20 px-4 py-3 text-sm text-warning"
        >
          Points are not set, so people get only the mail and no points. Set them in Change the plan.
        </p>
      )}
      {v.way === 'manual' && v.need > 0 && !queued && <RaiseLimits v={v} on={raise} set={setRaise} />}
      {open.length > 0 && <BatchesTable rows={open.map((b) => ({ ...b, ...cell(b.cellId) }))} actions={actions} />}
      <CellTable v={v} />
      <div className="flex flex-wrap gap-2">
        {v.way === 'manual' && v.need > 0 && !queued && canSend && (
          <Button
            variant="primary"
            size="lg"
            className="h-auto min-h-11 max-w-full py-2 whitespace-normal"
            disabled={next.isPending || !!v.stopped}
            onClick={() => next.mutate()}
          >
            <Send /> {next.isPending ? 'Sending' : `Send the next batch to ${people(v.next)}`}
          </Button>
        )}
        {onEdit && (
          <Button size="lg" onClick={onEdit}>
            <PencilLine /> Change the plan
          </Button>
        )}
      </div>
      {x.data && (done.length > 0 || canSend) && (
        <details className="border-t border-border pt-4">
          <summary className="cursor-pointer rounded-md text-sm font-medium text-accent">
            Earlier batches and other ways to invite
          </summary>
          <div className="mt-4 space-y-5">
            {canSend && x.data.policy && (
              <section aria-labelledby="own-batch">
                <h3 id="own-batch" className="mb-2 text-sm font-semibold">
                  Send a separate batch
                </h3>
                <NewBatch d={x.data} policy={x.data.policy} />
              </section>
            )}
            {canSend && (
              <section aria-labelledby="again" className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 id="again" className="text-sm font-semibold">
                    Invite people again
                  </h3>
                  <p className="text-sm text-muted">
                    People from earlier projects, or those who left this one halfway.
                  </p>
                </div>
                <Button asChild>
                  <Link href={`/invitations/recontact?project=${projectId}`}>Recontact and reinvite</Link>
                </Button>
              </section>
            )}
            {done.length > 0 && (
              <section aria-labelledby="earlier">
                <h3 id="earlier" className="mb-2 text-sm font-semibold">
                  Earlier batches
                </h3>
                <BatchesTable rows={done.map((b) => ({ ...b, ...cell(b.cellId) }))} />
              </section>
            )}
          </div>
        </details>
      )}
      {dialog}
    </div>
  );
}

/** The step after Launch: how many people, in which batches, by whom, with one button at a time. */
export function SendingPlan({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const canPlan = useCan('automation.manage');
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<SendingResult | null>(null);
  const q = useQuery({
    queryKey: ['execution', 'plan', projectId],
    queryFn: () => api<SendingPlanView>(`/projects/${projectId}/sending-plan`),
    refetchInterval: 60_000,
  });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} />;
  const v = q.data;
  const done = (r: SendingResult) => {
    setResult(r);
    setEditing(false);
    toast.success(r.sent ? `Sent to ${people(r.sent)}` : 'Plan saved');
    for (const k of ['execution', 'invited', 'project', 'projects', 'quotas'])
      void qc.invalidateQueries({ queryKey: [k] });
  };
  const form = canPlan && (editing || !v.way || !!v.needsReview);
  return (
    <div className="space-y-4" data-testid="sending-plan">
      {[
        v.stopped,
        v.needsReview && `Sending stopped and waits for you: ${v.needsReview}. Check the plan and start it again.`,
      ]
        .filter(Boolean)
        .map((t) => (
          <p
            key={t as string}
            role="status"
            className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-400/20 px-4 py-3 text-sm text-warning"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {t}
          </p>
        ))}
      {result && result.notes.length > 0 && (
        <div role="status" className="rounded-lg border border-border bg-surface-2 px-4 py-3 text-sm">
          <p className="font-medium">Good to know about the last batch</p>
          <ul className="mt-1 list-disc pl-5 text-muted">
            {result.notes.map((n) => (
              <li key={`${n.cell}${n.detail}`}>
                {n.cell}: {n.detail}
              </li>
            ))}
          </ul>
        </div>
      )}
      {form ? (
        <PlanForm
          // The confirmed plan opens the form filled in; a new one starts from Samp360 DIY's suggestion.
          key={v.way ?? 'new'}
          projectId={projectId}
          first={v}
          onSaved={done}
          onCancel={editing ? () => setEditing(false) : undefined}
        />
      ) : v.way ? (
        <Running projectId={projectId} v={v} onResult={done} onEdit={canPlan ? () => setEditing(true) : undefined} />
      ) : (
        <p className="text-sm text-muted">
          Someone with permission to manage automation starts the sending plan. Nobody is invited until then.
        </p>
      )}
    </div>
  );
}
