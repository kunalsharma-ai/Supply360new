'use client';
import { FLAG_LABELS, supplyCode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { errMsg } from '@/components/execution/use-batch-actions';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { DataTable } from '@/components/ui/data-table';
import { Status } from '@/components/ui/status';
import { Input, Label, Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import { words } from '@/lib/status';
import { when } from '@/lib/execution';
import { OUTCOME_TONE, type FlagRow, type RewardRow, type RunView } from '@/lib/fieldwork';
import { Stat, Table, Td, Th, useFieldwork, useFixtureSource } from './fieldwork-views';

const FLAG_LABEL: Record<string, string> = {
  ...FLAG_LABELS,
  reward_after_reversal: 'Reward already acknowledged, then the outcome changed',
};

const flagDetail = (f: FlagRow) => {
  const d = f.detail as Record<string, unknown>;
  if (f.kind === 'speeder')
    return `${Math.round((Number(d.loiSeconds) / 60) * 10) / 10} min against ${String(d.expectedMinutes)} expected (rule: under ${String(d.thresholdPercent)}%)`;
  if (f.kind === 'conflicting_outcome')
    return `Had ${String(d.had)} from ${String(d.hadFrom ?? '?').replace(/^samp(trek|code)_/, '')}, then ${String(d.got)} from ${String(d.from).replace(/^samp(trek|code)_/, '')}`;
  if (f.kind === 'source_security') return `The survey platform said ${String(d.outcome).replace('_', ' ')}`;
  if (f.kind === 'approval_without_complete')
    return `Client ${String(d.approval)} a session that was ${String(d.outcome ?? 'not finished')}`;
  return JSON.stringify(d);
};

export function QualityView() {
  return (
    <>
      <PageHeader
        title="Quality flags"
        description="Answers that look wrong. You decide on each one: nothing is rejected by itself."
      />
      <QualityCard />
    </>
  );
}

/** Quality flags of one project, or of all of them. */
export function QualityCard({
  projectId: project,
  below,
}: {
  projectId?: string;
  /** Appears once the flags have their height, so it is not pushed down. */
  below?: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();
  const canReview = useCan('quality.review');
  const [status, setStatus] = useState<'open' | 'accepted' | 'dismissed' | ''>('open');
  const [pending, setPending] = useState<{ f: FlagRow; decision: 'accept' | 'dismiss' } | null>(null);
  const [reason, setReason] = useState('');
  const q = useQuery({
    queryKey: ['fieldwork', 'flags', status, project],
    queryFn: () =>
      api<{ open: number; items: FlagRow[] }>(
        `/quality/flags?${new URLSearchParams({ ...(status ? { status } : {}), ...(project ? { projectId: project } : {}) })}`,
      ),
  });
  if (!ready && !q.isLoading) setReady(true);
  const review = useMutation({
    mutationFn: () =>
      api(`/quality/flags/${pending!.f.id}/review`, { method: 'POST', body: { decision: pending!.decision, reason } }),
    onSuccess: () => {
      toast.success(pending!.decision === 'accept' ? 'Flag accepted' : 'Flag dismissed');
      setPending(null);
      setReason('');
      void qc.invalidateQueries({ queryKey: ['fieldwork'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <>
      <Card>
        <CardHeader
          title="Quality flags"
          description={
            project
              ? 'For a person to look at. A flag never rejects anyone by itself.'
              : q.data
                ? `${fmtN(q.data.open)} open across all projects`
                : undefined
          }
          action={
            <div className="w-40">
              <Label htmlFor="flag-status" className="sr-only">
                Show
              </Label>
              <Select
                id="flag-status"
                data-icon="list"
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
              >
                <option value="open">Open</option>
                <option value="accepted">Accepted</option>
                <option value="dismissed">Dismissed</option>
                <option value="">All</option>
              </Select>
            </div>
          }
        />
        {/* As high while loading as a short list, so that what is below stays put. */}
        <div className="min-h-56">
          {q.error ? (
            <ErrorState error={q.error} />
          ) : !q.data ? (
            <Loading />
          ) : !q.data.items.length ? (
            <Empty title="No flags here">Speeders, disagreeing sources and security outcomes appear here.</Empty>
          ) : (
            <DataTable
              id="flags"
              label="Quality flags"
              rows={q.data.items}
              rowKey={(f) => f.id}
              columns={[
                {
                  key: 'flag',
                  head: 'Flag',
                  wide: true,
                  sort: (f) => f.kind,
                  cell: (f) => (
                    <>
                      <span className="block font-semibold">{FLAG_LABEL[f.kind] ?? f.kind}</span>
                      <span className="block text-xs font-normal text-muted">{flagDetail(f)}</span>
                    </>
                  ),
                },
                ...(project
                  ? []
                  : [
                      {
                        key: 'project',
                        head: 'Project',
                        sort: (f: FlagRow) => f.projectCode,
                        cell: (f: FlagRow) => <span className="font-mono text-xs">{supplyCode(f.projectCode)}</span>,
                      },
                    ]),
                {
                  key: 'person',
                  head: 'Person',
                  optional: true as const,
                  cell: (f) => (
                    <span className="font-mono text-xs">
                      {f.countryCode} …{f.invitationId.slice(-8)}
                    </span>
                  ),
                },
                {
                  key: 'outcome',
                  head: 'Outcome',
                  sort: (f) => f.outcome,
                  cell: (f) => <Badge tone={OUTCOME_TONE(f.outcome)}>{f.outcome?.replace('_', ' ') ?? 'none'}</Badge>,
                },
                {
                  key: 'raised',
                  head: 'Raised',
                  optional: true as const,
                  sort: (f) => f.createdAt,
                  cell: (f) => <span className="whitespace-nowrap text-muted">{when(f.createdAt)}</span>,
                },
                {
                  key: 'review',
                  head: 'Review',
                  cell: (f) =>
                    f.status === 'open' ? (
                      canReview ? (
                        <div className="flex gap-1.5">
                          <Button size="sm" onClick={() => setPending({ f, decision: 'accept' })}>
                            Accept
                          </Button>
                          <Button size="sm" onClick={() => setPending({ f, decision: 'dismiss' })}>
                            Dismiss
                          </Button>
                        </div>
                      ) : (
                        <Status value="open" />
                      )
                    ) : (
                      <span className="text-xs text-muted">
                        <Status value={f.status} /> {f.reviewReason}
                      </span>
                    ),
                },
              ]}
            />
          )}
        </div>
      </Card>
      <Dialog
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending?.decision === 'accept' ? 'Accept this flag' : 'Dismiss this flag'}
        description={
          pending?.decision === 'accept'
            ? 'You agree there is a concern. Tell the client if the complete should be rejected; Samp360 DIY does not change it.'
            : 'You checked and see no concern.'
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            review.mutate();
          }}
        >
          <div>
            <Label htmlFor="flag-reason">Reason (kept in the audit log)</Label>
            <Input
              id="flag-reason"
              data-icon="note"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              minLength={3}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setPending(null)}>
              Back
            </Button>
            <Button type="submit" variant="primary" disabled={review.isPending}>
              {pending?.decision === 'accept' ? 'Accept' : 'Dismiss'}
            </Button>
          </div>
        </form>
      </Dialog>
      {ready && below}
    </>
  );
}

const DIFF_TEXT: Record<string, string> = {
  unknown_respondent: 'Session for someone Samp360 DIY did not invite',
  unverified_at_source: 'The source has not verified this outcome; not applied',
  outcome_mismatch: 'The source disagreed with a callback; the source wins, flagged',
  missing_at_source: 'Samp360 DIY has an outcome the source does not list',
};

/** Compares Samp360 DIY with SampTrek or SampCode, the source of record. Live projects are compared on a schedule too. */
export function Reconciliation({ id }: { id: string }) {
  const code = useFieldwork(id).data?.project.projectCode;
  const qc = useQueryClient();
  const canRun = useCan('reconciliation.manage');
  const canSim = useCan('integrations.manage');
  const src = useFixtureSource();
  const [open, setOpen] = useState<string | null>(null);
  const runs = useQuery({
    queryKey: ['fieldwork', 'runs', id],
    queryFn: () => api<{ items: RunView[] }>(`/reconciliation/runs?projectId=${id}`),
  });
  const detail = useQuery({
    queryKey: ['fieldwork', 'run', open ?? runs.data?.items[0]?.id],
    queryFn: () => api<RunView>(`/reconciliation/runs/${open ?? runs.data!.items[0]!.id}`),
    enabled: !!(open ?? runs.data?.items[0]?.id),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['fieldwork'] });
  const run = useMutation({
    mutationFn: () => api<RunView>(`/projects/${id}/reconciliation`, { method: 'POST' }),
    onSuccess: (r) => {
      toast.success(
        `Reconciled ${fmtN(r.summary.sessions)} sessions: ${fmtN(r.summary.applied)} changes, ${fmtN(r.summary.differences)} differences`,
      );
      setOpen(null);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const approve = useMutation({
    mutationFn: (decision: 'APPROVED' | 'REJECTED') =>
      api<{ changed: number }>(`/sources/${src!.id}/fixture/approve`, {
        method: 'POST',
        body: { projectCode: code, decision, count: 5 },
      }),
    onSuccess: (r) => {
      toast.success(`Client decided ${r.changed} completes at SampTrek; reconciled`);
      setOpen(null);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const last = runs.data?.items[0];
  const s = last?.summary;
  return (
    <section aria-labelledby="recon" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="recon" className="font-semibold">
            Check with the source
          </h2>
          <p className="text-sm text-muted">
            The project's source has the final word on every complete, with the client&apos;s approval. This also runs
            by itself.
          </p>
        </div>
        {canRun && (
          <Button variant="primary" onClick={() => run.mutate()} disabled={run.isPending}>
            Reconcile now
          </Button>
        )}
        {src && canSim && (
          <>
            <Button onClick={() => approve.mutate('APPROVED')} disabled={approve.isPending || !code}>
              Play client: approve 5 <Badge tone="demo">Demo data</Badge>
            </Button>
            <Button onClick={() => approve.mutate('REJECTED')} disabled={approve.isPending || !code}>
              Play client: reject 5 <Badge tone="demo">Demo data</Badge>
            </Button>
          </>
        )}
      </div>
      {s && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <Stat label="Sessions at the source" value={fmtN(s.sessions)} hint={`Last run ${when(last.startedAt)}`} />
          <Stat label="Matched" value={fmtN(s.matched)} />
          <Stat label="Changes applied" value={fmtN(s.applied)} />
          <Stat label="Already known" value={fmtN(s.duplicates)} hint="Stored once, not counted again" />
          <Stat label="Conflicts" value={fmtN(s.conflicts)} hint="Flagged for review" />
          <Stat label="Differences" value={fmtN(s.differences)} />
        </dl>
      )}
      <Card>
        <CardHeader
          title="Differences"
          description={detail.data ? `Run of ${when(detail.data.startedAt)}` : undefined}
        />
        {!last ? (
          <Empty title="Not reconciled yet" />
        ) : detail.data?.status === 'failed' ? (
          <ErrorState error={new Error(String(detail.data.summary.error ?? 'The run failed'))} />
        ) : !detail.data ? (
          <Loading tall />
        ) : !detail.data.differences?.length ? (
          <Empty title="No differences">Samp360 DIY and the source agree.</Empty>
        ) : (
          <CardBody>
            <Table
              head={
                <>
                  <Th>Difference</Th>
                  <Th>Person</Th>
                  <Th>Session</Th>
                  <Th>Detail</Th>
                </>
              }
            >
              {detail.data.differences.slice(0, 200).map((d, i) => (
                <tr key={i}>
                  <Td>{DIFF_TEXT[d.kind] ?? d.kind}</Td>
                  <Td mono>{d.invitationId ? `…${d.invitationId.slice(-8)}` : '—'}</Td>
                  <Td mono>{d.session ?? '—'}</Td>
                  <Td>
                    <span className="text-xs text-muted">
                      {[d.had && `had ${d.had}`, d.source && `source ${d.source}`, d.status && `status ${d.status}`]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </Td>
                </tr>
              ))}
            </Table>
          </CardBody>
        )}
      </Card>
      <Card>
        <CardHeader title="Runs" />
        {runs.data?.items.length ? (
          <CardBody>
            <Table
              head={
                <>
                  <Th>Started</Th>
                  <Th>Status</Th>
                  <Th right>Sessions</Th>
                  <Th right>Applied</Th>
                  <Th right>Differences</Th>
                  <Th />
                </>
              }
            >
              {runs.data.items.map((r) => (
                <tr key={r.id}>
                  <Td>{when(r.startedAt)}</Td>
                  <Td>
                    <Status value={r.status} />
                  </Td>
                  <Td right>{fmtN(r.summary.sessions)}</Td>
                  <Td right>{fmtN(r.summary.applied)}</Td>
                  <Td right>{fmtN(r.differenceCount)}</Td>
                  <Td right>
                    <Button size="sm" onClick={() => setOpen(r.id)}>
                      Show
                    </Button>
                  </Td>
                </tr>
              ))}
            </Table>
          </CardBody>
        ) : (
          <Empty title="No runs yet" />
        )}
      </Card>
    </section>
  );
}

export function RewardsView() {
  const qc = useQueryClient();
  const canSync = useCan('rewards.sync');
  const sync = useMutation({
    mutationFn: () =>
      api<{ acknowledged: number; unavailable: number; refused: number }>('/rewards/sync', {
        method: 'POST',
        body: {},
      }),
    onSuccess: (r) => {
      if (r.unavailable || r.refused)
        toast.warning(
          `${r.acknowledged} booked, ${r.unavailable} waiting, ${r.refused} refused by MADP. The reason is in the list.`,
        );
      else toast.success(`${r.acknowledged} booked by MADP`);
      void qc.invalidateQueries({ queryKey: ['fieldwork'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <>
      <PageHeader
        title="Rewards"
        description="Members get their points once the client approves their complete. This runs by itself."
        actions={
          canSync && (
            <Button variant="primary" onClick={() => sync.mutate()} disabled={sync.isPending}>
              Hand over now
            </Button>
          )
        }
      />
      <RewardsCard />
    </>
  );
}

/** Points booked for approved completes: of one project, or of all of them. */
export function RewardsCard({ projectId }: { projectId?: string }) {
  const q = useQuery({
    queryKey: ['fieldwork', 'rewards', projectId],
    queryFn: () =>
      api<{ totals: Record<string, number>; items: RewardRow[] }>(
        `/rewards${projectId ? `?projectId=${projectId}` : ''}`,
      ),
  });
  return (
    <div className="space-y-4">
      {q.data && (
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Stat label="Waiting" value={fmtN(q.data.totals.pending ?? 0)} />
          <Stat label="Booked by MADP" value={fmtN(q.data.totals.acknowledged ?? 0)} />
          <Stat
            label="MADP cannot take yet"
            value={fmtN(q.data.totals.unavailable ?? 0)}
            hint="Tried again every 10 minutes"
          />
          <Stat label="Refused by MADP" value={fmtN(q.data.totals.refused ?? 0)} hint="The reason is in the list" />
        </dl>
      )}
      <Card>
        <CardHeader
          title="Rewards"
          description="The points each person was offered, booked once after the client approves. This runs by itself."
        />
        {q.error ? (
          <ErrorState error={q.error} />
        ) : !q.data ? (
          <Loading tall />
        ) : !q.data.items.length ? (
          <Empty title="No reward events yet">
            They appear once the client approves or rejects completes at the source.
          </Empty>
        ) : (
          <DataTable
            id="rewards"
            label="Rewards"
            rows={q.data.items}
            rowKey={(r) => r.id}
            columns={[
              {
                key: 'person',
                head: 'Person',
                cell: (r) => (
                  <span className="font-mono text-xs">
                    {r.countryCode} …{r.invitationId.slice(-8)}
                  </span>
                ),
              },
              ...(projectId
                ? []
                : [
                    {
                      key: 'project',
                      head: 'Project',
                      sort: (r: RewardRow) => r.projectCode,
                      cell: (r: RewardRow) => <span className="font-mono text-xs">{supplyCode(r.projectCode)}</span>,
                    },
                  ]),
              { key: 'client', head: 'Client', sort: (r) => r.decision, cell: (r) => words(r.decision) },
              {
                key: 'points',
                head: 'Points',
                right: true,
                sort: (r) => r.points,
                cell: (r) => (r.points === null ? '—' : fmtN(r.points)),
              },
              {
                key: 'status',
                head: 'Status',
                wide: true,
                sort: (r) => r.status,
                cell: (r) => (
                  <span>
                    <Status value={r.status} />
                    {r.detail && <span className="mt-1 block text-xs text-muted">{r.detail}</span>}
                  </span>
                ),
              },
              {
                key: 'key',
                head: 'Idempotency key',
                optional: true as const,
                cell: (r) => <span className="font-mono text-xs">{r.idempotencyKey.slice(0, 24)}…</span>,
              },
              { key: 'tries', head: 'Attempts', right: true, optional: 'off' as const, cell: (r) => r.attempts },
              {
                key: 'created',
                head: 'Created',
                optional: true as const,
                sort: (r) => r.createdAt,
                cell: (r) => <span className="whitespace-nowrap text-muted">{when(r.createdAt)}</span>,
              },
            ]}
          />
        )}
      </Card>
    </div>
  );
}
