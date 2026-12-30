'use client';
import { OUTCOME_LABELS, OUTCOMES, supplyCode, type SourceKind } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { errMsg } from '@/components/execution/use-batch-actions';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import { when } from '@/lib/execution';
import {
  effectText,
  mins,
  OUTCOME_TONE,
  pct,
  SOURCE_LABEL,
  type Dropout,
  type EventRow,
  type Fieldwork,
  type LiveRow,
} from '@/lib/fieldwork';

export function useFieldwork(id: string) {
  return useQuery({
    queryKey: ['fieldwork', 'project', id],
    queryFn: () => api<Fieldwork>(`/projects/${id}/fieldwork`),
    refetchInterval: 15_000,
  });
}

export const Th = ({ children, right }: { children?: ReactNode; right?: boolean }) => (
  <th className={`px-3 py-2 font-medium first:pl-0 ${right ? 'text-right' : ''}`}>{children}</th>
);
export const Td = ({ children, right, mono }: { children?: ReactNode; right?: boolean; mono?: boolean }) => (
  <td className={`px-3 py-2 first:pl-0 ${right ? 'text-right tabular-nums' : ''} ${mono ? 'font-mono text-xs' : ''}`}>
    {children}
  </td>
);
export function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted">{head}</tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
      {hint && <dd className="text-xs text-muted">{hint}</dd>}
    </div>
  );
}

/** A horizontal bar with its value as text beside it, so the number never depends on the bar. */
export function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div role="img" aria-label={label} className="h-2 w-full min-w-16 overflow-hidden rounded-full bg-surface-3">
      <div className="h-full rounded-full bg-accent" style={{ width: `${w}%` }} />
    </div>
  );
}

export function Funnel({ fw }: { fw: Fieldwork }) {
  const t = fw.total;
  return (
    <dl className="grid gap-3 grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
      <Stat label="Invited" value={fmtN(t.sent)} />
      <Stat label="Opened link" value={fmtN(t.clicked)} hint="From Supply360's router" />
      <Stat label="Started" value={fmtN(t.started)} hint="Reported by the survey platform, never inferred" />
      <Stat
        label="Completes"
        value={fmtN(t.complete)}
        hint={`${fmtN(t.approved)} approved · ${fmtN(t.pendingApproval)} pending`}
      />
      <Stat label="Incidence" value={pct(t.incidence)} hint="Completes ÷ (completes + terminates)" />
      <Stat label="Median LOI" value={mins(fw.loi.median)} hint={`${fmtN(fw.loi.n)} completes with a start time`} />
    </dl>
  );
}

export function LiveView() {
  const live = useQuery({
    queryKey: ['fieldwork', 'live'],
    queryFn: () => api<{ items: LiveRow[] }>('/fieldwork/live'),
    refetchInterval: 15_000,
  });
  return (
    <>
      <PageHeader
        title="Live Fieldwork Monitoring"
        description="Progress from verified sources only: signed callbacks and response lists of SampTrek and SampCloud. Refreshes every 15 seconds."
      />
      <Card>
        <CardHeader title="All projects" description="Supply360's own completes against its vendor target." />
        {live.error ? (
          <ErrorState error={live.error} />
        ) : !live.data ? (
          <Loading />
        ) : (
          <CardBody>
            <Table
              head={
                <>
                  <Th>Project</Th>
                  <Th>State</Th>
                  <Th right>Invited</Th>
                  <Th right>Opened</Th>
                  <Th right>Started</Th>
                  <Th right>Completes</Th>
                  <Th>Progress</Th>
                  <Th right>Incidence</Th>
                </>
              }
            >
              {live.data.items.map((r) => (
                <tr key={r.id}>
                  <Td>
                    <Link className="block hover:underline" href={`/projects/${r.id}/results`}>
                      <span className="font-mono text-xs">{supplyCode(r.projectCode)}</span>
                      <span className="block text-xs text-muted">{r.name}</span>
                    </Link>
                  </Td>
                  <Td>
                    <Badge tone={r.lifecycle === 'live' ? 'success' : 'neutral'}>{r.lifecycle.replace('_', ' ')}</Badge>
                  </Td>
                  <Td right>{fmtN(r.sent)}</Td>
                  <Td right>{fmtN(r.clicked)}</Td>
                  <Td right>{fmtN(r.started)}</Td>
                  <Td right>
                    {fmtN(r.complete)} / {fmtN(r.target)}
                  </Td>
                  <Td>
                    <Bar value={r.complete} max={r.target} label={`${r.complete} of ${r.target} completes`} />
                  </Td>
                  <Td right>{pct(r.incidence)}</Td>
                </tr>
              ))}
            </Table>
          </CardBody>
        )}
      </Card>
    </>
  );
}

export function CellsCard({ fw }: { fw: Fieldwork }) {
  return (
    <Card>
      <CardHeader title="Quotas" description="A quota with all the completes it needs stops sending." />
      <CardBody>
        <Table
          head={
            <>
              <Th>Quota</Th>
              <Th right>Completes</Th>
              <Th>Progress</Th>
              <Th right>Terminates</Th>
              <Th right>Incidence</Th>
              <Th>State</Th>
            </>
          }
        >
          {fw.cells.map((c) => (
            <tr key={c.id}>
              <Td>
                {c.countryCode} · {c.group ? `${c.group}: ` : ''}
                {c.name}
              </Td>
              <Td right>
                {fmtN(c.complete)} / {fmtN(c.target)}
              </Td>
              <Td>
                <Bar value={c.complete} max={c.target ?? 0} label={`${c.complete} of ${c.target ?? 0}`} />
              </Td>
              <Td right>{fmtN(c.terminate)}</Td>
              <Td right>{pct(c.incidence)}</Td>
              <Td>
                {c.reached ? (
                  <Badge tone="success">target reached</Badge>
                ) : c.isOpen ? (
                  <Badge>open</Badge>
                ) : (
                  <Badge tone="warning">closed at source</Badge>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </CardBody>
    </Card>
  );
}

interface Source {
  id: string;
  kind: SourceKind;
  mode: 'fixture' | 'live';
  enabled: boolean;
}
export function useFixtureSource() {
  const q = useQuery({ queryKey: ['sources'], queryFn: () => api<{ items: Source[] }>('/sources') });
  return q.data?.items.find((s) => s.kind === 'samptrek' && s.mode === 'fixture' && s.enabled) ?? null;
}

/** FIXTURE only: plays a respondent finishing, through SampTrek's real signed callback path. */
function Simulator({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const src = useFixtureSource();
  const canManage = useCan('integrations.manage');
  const opened = useQuery({
    queryKey: ['fieldwork', 'dropouts', projectId, 'not_started'],
    queryFn: () =>
      api<{ items: Dropout[] }>(`/projects/${projectId}/dropouts?kinds=not_clicked,not_started,not_finished,partial`),
    enabled: !!src && canManage,
  });
  const [inv, setInv] = useState('');
  const [status, setStatus] = useState('complete');
  const [loi, setLoi] = useState(12);
  const play = useMutation({
    mutationFn: () =>
      api<{ status: string; effect?: string }>(`/sources/${src!.id}/fixture/outcome`, {
        method: 'POST',
        body: { invitationId: inv || opened.data!.items[0]!.invitationId, status, loiMinutes: loi },
      }),
    onSuccess: (r) => {
      toast.success(`SampTrek callback ${r.status}${r.effect ? `: ${effectText(r.effect)}` : ''}`);
      setInv('');
      void qc.invalidateQueries({ queryKey: ['fieldwork'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (!src || !canManage) return null;
  const people = opened.data?.items ?? [];
  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            Play a respondent <Badge tone="demo">FIXTURE</Badge>
          </span>
        }
        description="Opens the person's link through the real survey router if they have not, then sends a signed S2S callback exactly as SampTrek would, so you can watch Supply360 react."
      />
      <CardBody>
        {!people.length ? (
          <p className="text-sm text-muted">Nobody in this project is waiting to finish.</p>
        ) : (
          <form
            className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1fr)_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              play.mutate();
            }}
          >
            <div>
              <Label htmlFor="sim-person">Person</Label>
              <Select id="sim-person" value={inv} onChange={(e) => setInv(e.target.value)}>
                {people.map((p) => (
                  <option key={p.invitationId} value={p.invitationId}>
                    {p.countryCode} {p.person} ({p.dropout?.replaceAll('_', ' ')})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sim-status">Outcome at SampTrek</Label>
              <Select id="sim-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                {OUTCOMES.map((o) => (
                  <option key={o} value={o}>
                    {OUTCOME_LABELS[o]}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sim-loi">LOI (minutes)</Label>
              <Input
                id="sim-loi"
                type="number"
                min={0.1}
                step={0.1}
                value={loi}
                onChange={(e) => setLoi(Number(e.target.value))}
              />
            </div>
            <Button type="submit" variant="primary" disabled={play.isPending}>
              Send callback
            </Button>
          </form>
        )}
      </CardBody>
    </Card>
  );
}

export function Participation({ id }: { id: string }) {
  const [cursor, setCursor] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['fieldwork', 'events', id, cursor],
    queryFn: () =>
      api<{ items: EventRow[]; nextCursor: string | null }>(
        `/projects/${id}/participation?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      ),
    refetchInterval: cursor ? false : 15_000,
  });
  return (
    <div className="space-y-4">
      <Simulator projectId={id} />
      <Card>
        <CardHeader
          title="Events"
          description="Newest first. People are shown by invitation only: no names or emails."
        />
        {q.error ? (
          <ErrorState error={q.error} />
        ) : !q.data ? (
          <Loading />
        ) : !q.data.items.length ? (
          <Empty title="No participation events yet">
            They arrive from signed callbacks, and from the response list when the project is reconciled.
          </Empty>
        ) : (
          <CardBody>
            <Table
              head={
                <>
                  <Th>Received</Th>
                  <Th>Person</Th>
                  <Th>Event</Th>
                  <Th>Source</Th>
                  <Th>Effect</Th>
                  <Th>Session</Th>
                </>
              }
            >
              {q.data.items.map((e) => (
                <tr key={e.id}>
                  <Td>
                    <span className="text-xs text-muted">{when(e.receivedAt)}</span>
                  </Td>
                  <Td mono>
                    {e.countryCode} …{e.invitationId.slice(-8)}
                  </Td>
                  <Td>
                    <Badge tone={OUTCOME_TONE(e.kind)}>{e.kind.replaceAll('_', ' ')}</Badge>
                  </Td>
                  <Td>
                    <span className="text-xs">{SOURCE_LABEL[e.source] ?? e.source}</span>
                  </Td>
                  <Td>
                    <span className={`text-xs ${e.effect === 'conflict' ? 'text-danger' : 'text-muted'}`}>
                      {effectText(e.effect)}
                    </span>
                  </Td>
                  <Td mono>{e.sessionRef ?? '—'}</Td>
                </tr>
              ))}
            </Table>
            <div className="mt-3 flex justify-end gap-2">
              {cursor && (
                <Button size="sm" onClick={() => setCursor(null)}>
                  Newest
                </Button>
              )}
              {q.data.nextCursor && (
                <Button size="sm" onClick={() => setCursor(q.data.nextCursor)}>
                  Older
                </Button>
              )}
            </div>
          </CardBody>
        )}
      </Card>
    </div>
  );
}
