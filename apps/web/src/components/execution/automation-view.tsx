'use client';
import { ExecutionMode, MODE_LABELS, PANEL_LABELS, PanelCode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, OctagonX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ProjectPicker, useProjectParam } from '@/components/audience/project-picker';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { zonesWith } from '@/lib/zones';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ESCALATION_TEXT, when, type Overview, type Policy } from '@/lib/execution';
import { AutopilotCard } from './autopilot-card';
import { BatchesTable } from './batches-table';
import { SendState, useProjectExecution } from './send-state';
import { errMsg, useBatchActions } from './use-batch-actions';

const MODE_HELP: Record<ExecutionMode, string> = {
  manual: 'You press a button for every batch. Good for the first project.',
  semi_auto: 'Samp360 DIY prepares each batch. It goes out only after a person approves it.',
  auto: 'Samp360 DIY sends by itself within these limits, and stops when something looks wrong.',
};

type Form = Omit<Policy, 'escalatedAt' | 'escalationReason' | 'version' | 'lastReviewAt' | 'updatedAt'> & {
  reason: string;
};

/** No example value from the spec is a default: every limit starts empty and a person fills it in. */
const EMPTY = {
  mode: 'manual',
  batchSize: '',
  dailyMax: '',
  reviewIntervalMinutes: '',
  quietStartHour: '',
  quietEndHour: '',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  reminderOffsetsHours: '',
  allowedPanels: [] as string[],
  linkValidDays: '',
  escalateRefusalPercent: '',
  dripSize: '',
  dripEveryMinutes: '',
  quietHoursBy: 'project',
  marketTimezones: '',
  speederPercent: '',
  deliveryChannel: 'email',
  memberTitle: '',
  memberPoints: '',
  reason: '',
};
type Draft = typeof EMPTY;

const fromPolicy = (p: Policy): Draft => ({
  mode: p.mode,
  batchSize: String(p.batchSize),
  dailyMax: String(p.dailyMax),
  reviewIntervalMinutes: String(p.reviewIntervalMinutes),
  quietStartHour: String(p.quietStartHour),
  quietEndHour: String(p.quietEndHour),
  timezone: p.timezone,
  reminderOffsetsHours: p.reminderOffsetsHours.join(', '),
  allowedPanels: p.allowedPanels,
  linkValidDays: String(p.linkValidDays),
  escalateRefusalPercent: String(p.escalateRefusalPercent),
  dripSize: p.dripSize == null ? '' : String(p.dripSize),
  dripEveryMinutes: p.dripEveryMinutes == null ? '' : String(p.dripEveryMinutes),
  quietHoursBy: p.quietHoursBy ?? 'project',
  marketTimezones: Object.entries(p.marketTimezones ?? {})
    .map(([cc, tz]) => `${cc}=${tz}`)
    .join(', '),
  speederPercent: p.speederPercent == null ? '' : String(p.speederPercent),
  deliveryChannel: p.deliveryChannel ?? 'email',
  memberTitle: p.memberTitle ?? '',
  memberPoints: p.memberPoints == null ? '' : String(p.memberPoints),
  reason: '',
});

const toBody = (d: Draft): Form => ({
  mode: d.mode as ExecutionMode,
  batchSize: Number(d.batchSize),
  dailyMax: Number(d.dailyMax),
  reviewIntervalMinutes: Number(d.reviewIntervalMinutes),
  quietStartHour: Number(d.quietStartHour),
  quietEndHour: Number(d.quietEndHour),
  timezone: d.timezone,
  reminderOffsetsHours: d.reminderOffsetsHours
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map(Number),
  allowedPanels: d.allowedPanels as PanelCode[],
  linkValidDays: Number(d.linkValidDays),
  escalateRefusalPercent: Number(d.escalateRefusalPercent),
  dripSize: d.dripSize.trim() ? Number(d.dripSize) : null,
  dripEveryMinutes: d.dripSize.trim() ? Number(d.dripEveryMinutes) : null,
  quietHoursBy: d.quietHoursBy === 'country' ? 'country' : 'project',
  marketTimezones: Object.fromEntries(
    d.marketTimezones
      .split(',')
      .map((x) => x.split('=').map((y) => y.trim()))
      .filter((x) => x.length === 2 && /^[A-Za-z]{2}$/.test(x[0]!) && x[1])
      .map(([cc, tz]) => [cc!.toUpperCase(), tz!]),
  ),
  speederPercent: d.speederPercent.trim() ? Number(d.speederPercent) : null,
  deliveryChannel: d.deliveryChannel === 'sms' ? 'sms' : 'email',
  memberTitle: d.memberTitle.trim() || null,
  memberPoints: Number(d.memberPoints),
  reason: d.reason,
});

export function AutomationView() {
  const qc = useQueryClient();
  const canManage = useCan('automation.manage');
  const canApprove = useCan('execution.approve');
  const canStop = useCan('execution.emergency_stop');
  const { id, items, list, select } = useProjectParam();
  const q = useProjectExecution(id);
  const ov = useQuery({ queryKey: ['execution', 'overview'], queryFn: () => api<Overview>('/execution/overview') });
  const { actions, dialog } = useBatchActions();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [more, setMore] = useState(false);
  const [stopOpen, setStopOpen] = useState(false);
  const [stopReason, setStopReason] = useState('');
  useEffect(() => {
    if (!q.data) return;
    setDraft(q.data.policy ? fromPolicy(q.data.policy) : EMPTY);
    // Nothing is filled in for a new project, so everything a person has to set is in view.
    setMore(!q.data.policy);
  }, [q.data]);
  const save = useMutation({
    mutationFn: () =>
      api<{ policy: Policy; cancelledSystemBatches: number }>(`/projects/${id}/execution/policy`, {
        method: 'PUT',
        body: toBody(draft),
      }),
    onSuccess: (r) => {
      toast.success(
        `Policy saved as version ${r.policy.version}${r.cancelledSystemBatches ? `; ${r.cancelledSystemBatches} system batch(es) from the old mode cancelled` : ''}`,
      );
      void qc.invalidateQueries({ queryKey: ['execution'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const halt = useMutation({
    mutationFn: (halted: boolean) =>
      api('/execution/kill-switch', { method: 'PUT', body: { halted, reason: stopReason } }),
    onSuccess: (_, halted) => {
      toast[halted ? 'warning' : 'success'](halted ? 'Emergency stop on: nothing is sent' : 'Sending resumed');
      setStopOpen(false);
      setStopReason('');
      void qc.invalidateQueries({ queryKey: ['execution'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const set = (k: keyof Draft) => (e: { target: { value: string } }) =>
    setDraft((d) => ({ ...d, [k]: e.target.value }));
  const d = q.data;
  const halted = ov.data?.halted ?? d?.halted ?? false;

  return (
    <>
      <PageHeader
        title="Automation"
        description="Choose who sends the invitations of a project, and the limits they keep to."
        actions={
          canStop && (
            <Button variant={halted ? 'primary' : 'danger'} onClick={() => setStopOpen(true)}>
              <OctagonX /> {halted ? 'Lift emergency stop' : 'Emergency stop'}
            </Button>
          )
        }
      />
      {halted && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger"
        >
          <OctagonX className="mt-0.5 size-4 shrink-0" /> Emergency stop is on for every project: {ov.data?.haltReason}
        </div>
      )}
      <div className="mb-4">
        {list.isLoading ? <Loading /> : <ProjectPicker id={id} items={items} onSelect={select} />}
      </div>
      {q.error ? (
        <ErrorState error={q.error} />
      ) : !d ? (
        <Loading />
      ) : (
        <div className="space-y-4">
          <SendState d={d} />
          {d.policy?.escalatedAt && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-400/20 p-4 text-sm text-warning"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                Automation stopped on {when(d.policy.escalatedAt)}:{' '}
                {ESCALATION_TEXT[d.policy.escalationReason ?? ''] ?? d.policy.escalationReason}. It proposes nothing
                more until someone reviews the limits below and saves them.
              </span>
            </div>
          )}
          <Card>
            <CardHeader
              title="How invitations go out"
              description={
                d.policy
                  ? `Version ${d.policy.version}, saved ${when(d.policy.updatedAt)}`
                  : 'Not set: nothing can be sent until this is saved.'
              }
            />
            <CardBody>
              <form
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  save.mutate();
                }}
              >
                <fieldset className="grid gap-2 sm:grid-cols-3" disabled={!canManage}>
                  <legend className="mb-2 text-base font-bold">1. Who sends the invitations?</legend>
                  {ExecutionMode.options.map((m) => (
                    <label
                      key={m}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4 text-sm',
                        draft.mode === m ? 'border-accent bg-accent/10' : 'border-border',
                      )}
                    >
                      <input
                        type="radio"
                        name="mode"
                        checked={draft.mode === m}
                        disabled={m === 'auto' && !canApprove}
                        onChange={() => setDraft((x) => ({ ...x, mode: m }))}
                        className="mt-1 size-4 shrink-0 accent-[var(--accent)]"
                      />
                      <span>
                        <span className="text-base font-bold">{MODE_LABELS[m]}</span>
                        <span className="mt-0.5 block text-xs text-muted">{MODE_HELP[m]}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <fieldset className="grid gap-3 sm:grid-cols-4" disabled={!canManage}>
                  <legend className="mb-2 text-base font-bold">2. What do members see?</legend>
                  <div className="sm:col-span-3">
                    <Label htmlFor="p-title">Survey name (never the client or a health topic)</Label>
                    <Input
                      id="p-title"
                      data-icon="tag"
                      value={draft.memberTitle}
                      onChange={set('memberTitle')}
                      minLength={2}
                      maxLength={160}
                      placeholder="e.g. Your morning coffee"
                      required
                    />
                  </div>
                  <Num
                    id="p-points"
                    label="Points for a complete"
                    value={draft.memberPoints}
                    onChange={set('memberPoints')}
                    min={0}
                    max={100000}
                  />
                  <p className="text-xs text-muted sm:col-span-4">
                    Everyone you send to gets the mail and sees the survey on their panel&apos;s Surveys page with these
                    points. The points are added by themselves once the client approves the complete. People already
                    invited keep the points they were offered; a new name reaches them too, within a minute or so.
                  </p>
                </fieldset>
                <fieldset className="grid gap-3 sm:grid-cols-2" disabled={!canManage}>
                  <legend className="mb-2 text-base font-bold">3. How many people?</legend>
                  <Num
                    id="p-batch"
                    label="People in one batch"
                    value={draft.batchSize}
                    onChange={set('batchSize')}
                    min={1}
                    max={5000}
                  />
                  <Num
                    id="p-daily"
                    label="Most people in one day"
                    value={draft.dailyMax}
                    onChange={set('dailyMax')}
                    min={1}
                  />
                </fieldset>
                <details
                  className="fold rounded-xl border border-border"
                  open={more}
                  onToggle={(e) => setMore(e.currentTarget.open)}
                  // A field that is not filled in can't be shown while this is closed, so it opens by itself.
                  onInvalidCapture={() => setMore(true)}
                >
                  <summary className="text-base font-bold hover:bg-surface-2">
                    <span>
                      4. Times, reminders and safety limits
                      <span className="block text-sm font-normal text-muted">
                        {d.policy ? 'Already set. Open to change them.' : 'Fill these in once.'}
                      </span>
                    </span>
                  </summary>
                  <fieldset
                    className="grid gap-4 border-t border-border p-5 sm:grid-cols-2 xl:grid-cols-4"
                    disabled={!canManage}
                  >
                    <Num
                      id="p-review"
                      label="Check progress every (minutes)"
                      value={draft.reviewIntervalMinutes}
                      onChange={set('reviewIntervalMinutes')}
                      min={5}
                      max={1440}
                    />
                    <Num
                      id="p-esc"
                      label="Stop when more than this % refuse"
                      value={draft.escalateRefusalPercent}
                      onChange={set('escalateRefusalPercent')}
                      min={1}
                      max={100}
                    />
                    <Num
                      id="p-qs"
                      label="Send nothing from (hour, 0 to 23)"
                      value={draft.quietStartHour}
                      onChange={set('quietStartHour')}
                      min={0}
                      max={23}
                    />
                    <Num
                      id="p-qe"
                      label="Until (hour, 0 to 23)"
                      value={draft.quietEndHour}
                      onChange={set('quietEndHour')}
                      min={0}
                      max={23}
                    />
                    <div>
                      <Label htmlFor="p-tz">Time zone</Label>
                      <Select id="p-tz" data-icon="globe" value={draft.timezone} onChange={set('timezone')} required>
                        {zonesWith(draft.timezone).map((z) => (
                          <option key={z}>{z}</option>
                        ))}
                      </Select>
                    </div>
                    <Num
                      id="p-link"
                      label="Survey link works for (days)"
                      value={draft.linkValidDays}
                      onChange={set('linkValidDays')}
                      min={1}
                      max={60}
                    />
                    <div>
                      <Label htmlFor="p-speed">Flag answers faster than (% of the survey length)</Label>
                      <Input
                        id="p-speed"
                        type="number"
                        min={1}
                        max={100}
                        value={draft.speederPercent}
                        onChange={set('speederPercent')}
                        placeholder="Off"
                      />
                    </div>
                    <div>
                      <Label htmlFor="p-qby">Whose clock</Label>
                      <Select
                        id="p-qby"
                        data-icon="person"
                        value={draft.quietHoursBy}
                        onChange={(e) => setDraft((x) => ({ ...x, quietHoursBy: e.target.value }))}
                      >
                        <option value="project">The time zone above</option>
                        <option value="country">Each country&apos;s own local time</option>
                      </Select>
                    </div>
                    {draft.quietHoursBy === 'country' && (
                      <div>
                        <Label htmlFor="p-mtz">Other zone for a country (e.g. US=America/Chicago)</Label>
                        <Input
                          id="p-mtz"
                          data-icon="globe"
                          value={draft.marketTimezones}
                          onChange={set('marketTimezones')}
                          placeholder="Usual zone of each country"
                        />
                      </div>
                    )}
                    <Num
                      id="p-drip"
                      label="Send a batch in parts of (empty: all at once)"
                      value={draft.dripSize}
                      onChange={set('dripSize')}
                      min={1}
                      max={5000}
                      required={false}
                    />
                    <Num
                      id="p-drip-every"
                      label="One part every (minutes)"
                      value={draft.dripEveryMinutes}
                      onChange={set('dripEveryMinutes')}
                      min={5}
                      max={1440}
                      required={!!draft.dripSize.trim()}
                      disabled={!draft.dripSize.trim()}
                    />
                    <div>
                      <Label htmlFor="p-channel">Send by</Label>
                      <Select
                        id="p-channel"
                        value={draft.deliveryChannel}
                        onChange={(e) => setDraft((x) => ({ ...x, deliveryChannel: e.target.value }))}
                      >
                        <option value="email">E-mail</option>
                        <option value="sms">SMS</option>
                      </Select>
                    </div>
                    <div className="sm:col-span-2">
                      <Label htmlFor="p-rem">Reminders, hours after the invitation (empty for none)</Label>
                      <Input
                        id="p-rem"
                        data-icon="bell"
                        value={draft.reminderOffsetsHours}
                        onChange={set('reminderOffsetsHours')}
                        placeholder="e.g. 24, 72"
                      />
                    </div>
                    <fieldset className="sm:col-span-2">
                      <legend className="mb-1.5 text-sm font-medium">Which panels</legend>
                      <div className="flex flex-wrap gap-2">
                        {PanelCode.options.map((pc) => (
                          <label
                            key={pc}
                            className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={draft.allowedPanels.includes(pc)}
                              onChange={(e) =>
                                setDraft((x) => ({
                                  ...x,
                                  allowedPanels: e.target.checked
                                    ? [...x.allowedPanels, pc]
                                    : x.allowedPanels.filter((y) => y !== pc),
                                }))
                              }
                              className="accent-[var(--accent)]"
                            />
                            {PANEL_LABELS[pc]}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </fieldset>
                </details>
                {canManage && (
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-64 flex-1">
                      <Label htmlFor="p-reason">Why this change?</Label>
                      <Input
                        id="p-reason"
                        data-icon="note"
                        value={draft.reason}
                        onChange={set('reason')}
                        minLength={3}
                        required
                      />
                    </div>
                    <Button type="submit" variant="primary" disabled={save.isPending}>
                      Save
                    </Button>
                  </div>
                )}
                <p className="text-xs text-muted">
                  Changing the mode cancels batches the system proposed under the old mode. Invitations already sent,
                  reminders and history stay as they are.
                </p>
              </form>
            </CardBody>
          </Card>
          {id && <AutopilotCard projectId={id} />}
        </div>
      )}
      {/* Only once the part above has its height, so this is not pushed down. */}
      {!list.isLoading && (!id || d || q.error) && (
        <Card className="mt-4">
          <CardHeader
            title="Waiting for approval"
            description="Batches proposed in semi-automatic mode, or by people without approval rights, across all projects."
          />
          {ov.isLoading ? (
            <Loading />
          ) : ov.data?.approvals.length ? (
            <CardBody>
              <BatchesTable rows={ov.data.approvals} showProject actions={actions} />
            </CardBody>
          ) : (
            <Empty title="Nothing waits for approval" />
          )}
        </Card>
      )}
      {dialog}
      <Dialog
        open={stopOpen}
        onOpenChange={setStopOpen}
        title={halted ? 'Lift the emergency stop' : 'Emergency stop'}
        description={
          halted
            ? 'Approved batches and due reminders go again, each after its own checks.'
            : 'Stops every invitation and reminder in every project at once, in every mode, until lifted.'
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            halt.mutate(!halted);
          }}
        >
          <div>
            <Label htmlFor="stop-reason">Reason (kept in the audit log)</Label>
            <Input
              id="stop-reason"
              data-icon="note"
              value={stopReason}
              onChange={(e) => setStopReason(e.target.value)}
              minLength={3}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setStopOpen(false)}>
              Back
            </Button>
            <Button type="submit" variant={halted ? 'primary' : 'danger'} disabled={halt.isPending}>
              {halted ? 'Lift the stop' : 'Stop all sending'}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

function Num(p: {
  id: string;
  label: string;
  value: string;
  onChange: (e: { target: { value: string } }) => void;
  min?: number;
  max?: number;
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <div>
      <Label htmlFor={p.id}>{p.label}</Label>
      <Input
        id={p.id}
        type="number"
        value={p.value}
        onChange={p.onChange}
        min={p.min}
        max={p.max}
        required={p.required ?? true}
        disabled={p.disabled}
      />
    </div>
  );
}
