'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gauge, PauseCircle, Rocket, ShieldCheck, Sparkles, Timer, TrendingUp, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CountUp } from '@/components/fun/count-up';
import { FunSwitch } from '@/components/fun/fun-switch';
import { ProgressRing } from '@/components/fun/progress-ring';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { when } from '@/lib/execution';
import { errMsg } from './use-batch-actions';

interface Settings {
  enabled: boolean;
  pace: 'even' | 'front_loaded';
  maxWaveSize: number;
  excludeQualityFailPercent: number;
  autoReinvite: boolean;
  reinviteAfterHours: number;
  behindAlertPercent: number;
  pauseQualityPercent: number;
  pausedAt: string | null;
  pausedReason: string | null;
  lastRunAt: string | null;
  version: number;
}
interface PlanCell {
  cellId: string;
  cell: string;
  target: number;
  completes: number;
  ratePercent: number;
  need: number;
  wavesLeft: number;
  size: number;
  available: number;
  limitedBy: string;
}
export interface AutopilotView {
  mode: string | null;
  deliveryChannel: 'email' | 'sms';
  canRun: boolean;
  status: 'off' | 'paused' | 'waiting_for_auto_mode' | 'running';
  settings: Settings;
  progress: {
    target: number;
    completes: number;
    expectedByNow: number;
    behindPercent: number;
    elapsedPercent: number;
    fieldEndAt: string | null;
  };
  cells: {
    id: string;
    countryCode: string;
    name: string;
    target: number;
    completes: number;
    sent: number;
    outstanding: number;
  }[];
  lastPlan: { at: string; cells: PlanCell[] } | null;
  delivery: Record<string, number>;
  quality: { outcomes: number; failedOrFlagged: number; speeders: number; badPercent: number };
  actions: { id: string; kind: string; summary: string; at: string }[];
  limits: string[];
}

const STATUS: Record<AutopilotView['status'], { label: string; tone: 'neutral' | 'success' | 'warning' | 'accent' }> = {
  off: { label: 'Off', tone: 'neutral' },
  running: { label: 'Flying', tone: 'success' },
  paused: { label: 'Paused for quality', tone: 'warning' },
  waiting_for_auto_mode: { label: 'Waiting for automatic mode', tone: 'accent' },
};
const LIMITED: Record<string, string> = {
  target_reached: 'target reached',
  need: 'paced to the deadline',
  batch_size: 'policy batch size',
  people_held: 'people held',
  daily_max: 'daily maximum',
  wave_cap: 'wave cap',
  nothing_needed_now: 'invitations out should be enough',
};
const ACTION_ICON: Record<string, typeof Rocket> = {
  wave: Rocket,
  reinvite: Undo2,
  behind_schedule: Timer,
  quality_pause: PauseCircle,
  settings: Sparkles,
};
const DELIVERY_ORDER = ['awaiting_report', 'sent', 'delivered', 'opened', 'bounced', 'complained', 'failed', 'dropped'];

type Draft = Omit<Settings, 'pausedAt' | 'pausedReason' | 'lastRunAt' | 'version'> & { reason: string };

/**
 * Autopilot for one project: a switch, a few dials, the progress against the straight line to the field end,
 * each cell's next wave and why it is that size, delivery and quality at a glance, and what it did.
 */
export function AutopilotCard({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const canManage = useCan('automation.manage');
  const canApprove = useCan('execution.approve');
  const q = useQuery({
    queryKey: ['execution', 'autopilot', projectId],
    queryFn: () => api<AutopilotView>(`/projects/${projectId}/autopilot`),
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    if (q.data) {
      const { pausedAt: _a, pausedReason: _b, lastRunAt: _c, version: _d, ...rest } = q.data.settings;
      setDraft({ ...rest, reason: '' });
    }
  }, [q.data]);
  const save = useMutation({
    mutationFn: (body: Draft) => api<Settings>(`/projects/${projectId}/autopilot`, { method: 'PUT', body }),
    onSuccess: (s) => {
      toast.success(s.enabled ? 'Autopilot is flying this project' : 'Autopilot is off');
      void qc.invalidateQueries({ queryKey: ['execution'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (q.error) return <ErrorState error={q.error} />;
  if (!q.data || !draft) return <Loading />;
  const v = q.data;
  const st = STATUS[v.status];
  const pct = v.progress.target ? v.progress.completes / v.progress.target : 0;
  const num = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => (d ? { ...d, [k]: Number(e.target.value) } : d));
  const canTurnOn = canApprove && v.canRun;

  return (
    <Card className="relative overflow-hidden">
      <span
        aria-hidden
        className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-gradient-to-br from-sky-400 via-cyan-300 to-amber-300 opacity-20 blur-2xl"
      />
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Rocket className="size-4 text-accent" aria-hidden /> Autopilot
            <Badge tone={st.tone}>{st.label}</Badge>
          </span>
        }
        description="Grows real completes on its own: paced waves to the field end date, the most responsive members first, reinvites within the limits, alerts when behind, and a pause when quality drops."
      />
      <CardBody className="space-y-5">
        {v.status === 'paused' && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-400/20 p-3 text-sm text-warning"
          >
            <PauseCircle className="mt-0.5 size-4 shrink-0" />
            <span>
              Paused {v.settings.pausedAt ? when(v.settings.pausedAt) : ''}: {v.settings.pausedReason}. Review the
              quality flags, then save Autopilot again to resume.
            </span>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-[auto_1fr]">
          <div className="flex items-center gap-4">
            <ProgressRing value={pct} id="ring-autopilot" size={96} stroke={10}>
              <span className="text-center text-xs leading-tight font-bold">
                <CountUp value={v.progress.completes} />
                <span className="block text-xs font-medium text-muted">of {v.progress.target}</span>
              </span>
            </ProgressRing>
            <div className="space-y-1 text-sm">
              <p className="font-bold">Real completes</p>
              <p className="text-xs text-muted">
                {v.progress.fieldEndAt
                  ? `${v.progress.elapsedPercent} % of the field time gone, about ${v.progress.expectedByNow} expected by now`
                  : 'No field end date: Autopilot paces to finish within 3 days'}
              </p>
              {v.progress.behindPercent > 0 ? (
                <Badge tone="warning">
                  <Timer className="size-3" aria-hidden /> {v.progress.behindPercent} % behind
                </Badge>
              ) : (
                <Badge tone="success">
                  <TrendingUp className="size-3" aria-hidden /> On track
                </Badge>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat icon={Gauge} label="Last day outcomes" value={v.quality.outcomes} />
            <Stat
              icon={ShieldCheck}
              label="Failed or flagged"
              value={v.quality.failedOrFlagged}
              hint={`${v.quality.badPercent} %`}
            />
            <Stat icon={Timer} label="Speeders" value={v.quality.speeders} />
            <Stat
              icon={Rocket}
              label={`Delivered (${v.deliveryChannel === 'sms' ? 'SMS' : 'e-mail'})`}
              value={(v.delivery.delivered ?? 0) + (v.delivery.opened ?? 0)}
              hint={`${v.delivery.opened ?? 0} opened, ${v.delivery.bounced ?? 0} bounced`}
            />
          </div>
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(draft);
          }}
        >
          <fieldset disabled={!canManage} className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <FunSwitch
                checked={draft.enabled}
                onCheckedChange={(enabled) => setDraft({ ...draft, enabled })}
                label={draft.enabled ? 'Autopilot on' : 'Autopilot off'}
                className={!draft.enabled && !canTurnOn ? 'opacity-60' : undefined}
              />
              <FunSwitch
                checked={draft.autoReinvite}
                onCheckedChange={(autoReinvite) => setDraft({ ...draft, autoReinvite })}
                label="Reinvite dropouts"
              />
              <div
                role="radiogroup"
                aria-label="Pace"
                className="flex gap-1 rounded-full bg-surface-3 p-1 text-xs font-semibold"
              >
                {(['even', 'front_loaded'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={draft.pace === p}
                    onClick={() => setDraft({ ...draft, pace: p })}
                    className={`rounded-full px-3 py-1.5 transition ${draft.pace === p ? 'bg-[linear-gradient(120deg,#8b5cf6,#ec4899)] text-white shadow' : 'text-muted'}`}
                  >
                    {p === 'even' ? 'Even pace' : 'Front-loaded'}
                  </button>
                ))}
              </div>
            </div>
            {!v.canRun && (
              <p className="text-xs text-muted">Set the project's mode to Automatic above to let Autopilot fly it.</p>
            )}
            {v.canRun && !canApprove && (
              <p className="text-xs text-muted">Turning Autopilot on needs the execution.approve permission.</p>
            )}
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Dial
                id="ap-wave"
                label="Wave cap"
                value={draft.maxWaveSize}
                onChange={num('maxWaveSize')}
                min={1}
                max={5000}
              />
              <Dial
                id="ap-reinv"
                label="Reinvite after (hours)"
                value={draft.reinviteAfterHours}
                onChange={num('reinviteAfterHours')}
                min={24}
                max={336}
              />
              <Dial
                id="ap-behind"
                label="Alert when behind by %"
                value={draft.behindAlertPercent}
                onChange={num('behindAlertPercent')}
                min={1}
                max={100}
              />
              <Dial
                id="ap-pause"
                label="Pause when bad outcomes %"
                value={draft.pauseQualityPercent}
                onChange={num('pauseQualityPercent')}
                min={1}
                max={100}
              />
              <Dial
                id="ap-skip"
                label="Skip members failing % of surveys"
                value={draft.excludeQualityFailPercent}
                onChange={num('excludeQualityFailPercent')}
                min={1}
                max={100}
              />
            </div>
          </fieldset>
          {canManage && (
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-64 flex-1">
                <Label htmlFor="ap-reason">Reason for this change</Label>
                <Input
                  id="ap-reason"
                  data-icon="note"
                  value={draft.reason}
                  onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
                  minLength={3}
                  required
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                disabled={save.isPending || (draft.enabled && !canTurnOn && !v.settings.enabled)}
              >
                <Rocket /> Save Autopilot
              </Button>
            </div>
          )}
        </form>

        {v.lastPlan?.cells.length ? (
          <div>
            <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
              Next waves ({when(v.lastPlan.at)})
            </p>
            <div className="dt dt-scroll rounded-xl border border-border" tabIndex={0}>
              <table role="table" className="w-full text-sm">
                <thead role="rowgroup" className="text-left text-xs text-muted">
                  <tr role="row">
                    <th role="columnheader" className="py-1 pr-3">
                      Cell
                    </th>
                    <th role="columnheader" className="py-1 pr-3">
                      Completes
                    </th>
                    <th role="columnheader" className="py-1 pr-3">
                      Completion rate
                    </th>
                    <th role="columnheader" className="py-1 pr-3">
                      Still to invite
                    </th>
                    <th role="columnheader" className="py-1 pr-3">
                      This wave
                    </th>
                    <th role="columnheader" className="py-1">
                      Limited by
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {v.lastPlan.cells.map((c) => (
                    <tr role="row" key={c.cellId} className="border-t border-border">
                      <td role="cell" data-head="Cell" className="py-1.5 pr-3 font-medium">
                        {c.cell}
                      </td>
                      <td role="cell" data-head="Completes" className="py-1.5 pr-3">
                        {c.completes} / {c.target}
                      </td>
                      <td role="cell" data-head="Completion rate" className="py-1.5 pr-3">
                        {c.ratePercent} %
                      </td>
                      <td role="cell" data-head="Still to invite" className="py-1.5 pr-3">
                        {c.need}
                      </td>
                      <td role="cell" data-head="This wave" className="py-1.5 pr-3 font-bold">
                        {c.size}
                      </td>
                      <td role="cell" data-head="Limited by" className="py-1.5">
                        <Badge tone={c.limitedBy === 'target_reached' ? 'success' : 'neutral'}>
                          {LIMITED[c.limitedBy] ?? c.limitedBy}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">What Autopilot did</p>
            {v.actions.length ? (
              <ol className="space-y-2">
                {v.actions.slice(0, 8).map((a) => {
                  const Icon = ACTION_ICON[a.kind] ?? Sparkles;
                  return (
                    <li key={a.id} className="flex gap-2 text-sm">
                      <Icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                      <span>
                        {a.summary}
                        <span className="block text-xs text-muted">{when(a.at)}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-sm text-muted">Nothing yet.</p>
            )}
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Delivery reports from MADP</p>
            <div className="flex flex-wrap gap-1.5">
              {DELIVERY_ORDER.filter((k) => v.delivery[k]).map((k) => (
                <Badge
                  key={k}
                  tone={
                    k === 'bounced' || k === 'complained' || k === 'failed'
                      ? 'danger'
                      : k === 'opened' || k === 'delivered'
                        ? 'success'
                        : 'neutral'
                  }
                >
                  {k.replace('_', ' ')}: {v.delivery[k]}
                </Badge>
              ))}
              {!Object.keys(v.delivery).length && <p className="text-sm text-muted">No invitations sent yet.</p>}
            </div>
            <p className="mt-4 mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Ground rules</p>
            <ul className="list-disc space-y-1 pl-4 text-xs text-muted">
              {v.limits.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Rocket;
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-2 p-3">
      <Icon className="size-4 text-accent" aria-hidden />
      <p className="mt-1 text-xl font-extrabold">
        <CountUp value={value} />
      </p>
      <p className="text-xs text-muted">
        {label}
        {hint ? ` · ${hint}` : ''}
      </p>
    </div>
  );
}

function Dial(p: {
  id: string;
  label: string;
  value: number;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  min: number;
  max: number;
}) {
  return (
    <div>
      <Label htmlFor={p.id}>{p.label}</Label>
      <Input id={p.id} type="number" value={p.value} onChange={p.onChange} min={p.min} max={p.max} required />
    </div>
  );
}
