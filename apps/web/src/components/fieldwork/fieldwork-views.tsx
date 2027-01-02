'use client';
import {
  OUTCOME_LABELS,
  OUTCOMES,
  supplyCode,
  SURVEY_AUDIENCE_LABELS,
  type SourceKind,
  type SurveyAudience,
} from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheckBig, MousePointerClick, Play, Send } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { AUDIENCE_LOOK } from '@/components/audience/looks';
import { errMsg } from '@/components/execution/use-batch-actions';
import { IconTile } from '@/components/fun/icon-tile';
import { StepFunnel } from '@/components/charts/funnel';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { DataTable } from '@/components/ui/data-table';
import { Status } from '@/components/ui/status';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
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

/** A small table inside a card, drawn like the big ones. Lists of a whole page use DataTable. */
export const Th = ({ children, right }: { children?: ReactNode; right?: boolean }) => (
  <th scope="col" className={right ? 'text-right' : undefined}>
    {children}
  </th>
);
export const Td = ({ children, right, mono }: { children?: ReactNode; right?: boolean; mono?: boolean }) => (
  <td className={cn(right && 'dt-num', mono && 'font-mono text-xs')}>{children}</td>
);
export function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div className="dt dt-scroll -mx-5 -my-5" data-plain>
      <table className="w-full text-sm">
        <thead>
          <tr>{head}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="stat">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="font-display mt-1 text-xl font-bold tabular-nums">{value}</dd>
      {hint && <dd className="mt-0.5 text-xs text-muted">{hint}</dd>}
    </div>
  );
}

/** A horizontal bar with its value as text beside it, so the number never depends on the bar. */
export function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      role="img"
      aria-label={label}
      className="dotbar w-full min-w-16"
      style={{ '--p': w / 100 } as React.CSSProperties}
    />
  );
}

/** From invited to complete, with what those numbers say beside it. */
export function FunnelCard({ fw }: { fw: Fieldwork }) {
  const t = fw.total;
  return (
    <Card className="overflow-hidden">
      <CardHeader title="From invited to complete" description="Where people are lost on the way." />
      <CardBody className="grid gap-6 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <StepFunnel
          label="From invited to complete"
          steps={[
            { label: 'Invited', value: t.sent, icon: Send },
            { label: 'Opened the link', value: t.clicked, icon: MousePointerClick },
            { label: 'Started', value: t.started, icon: Play, hint: 'as the survey platform reports' },
            { label: 'Completed', value: t.complete, icon: CircleCheckBig },
          ]}
        />
        <dl className="grid content-start gap-3 min-[26rem]:grid-cols-3 lg:grid-cols-1">
          <Stat
            label="Approved by the client"
            value={fmtN(t.approved)}
            hint={`${fmtN(t.pendingApproval)} still to be decided`}
          />
          <Stat label="Qualify" value={pct(t.incidence)} hint="Completes ÷ (completes + terminates)" />
          <Stat
            label="Usual length"
            value={mins(fw.loi.median)}
            hint={`${fmtN(fw.loi.n)} completes with a start time`}
          />
        </dl>
      </CardBody>
    </Card>
  );
}

interface LiveAudience {
  audience: SurveyAudience;
  projects: number;
  sent: number;
  clicked: number;
  complete: number;
}

/** How many surveys went to adults, parents and teens, and how they did. Only once parents or teens got one. */
function LiveAudiences({ all }: { all: LiveAudience[] }) {
  if (!all.some((a) => a.audience !== 'adults')) return null;
  return (
    <div className="mb-6 grid gap-4 sm:grid-cols-3" data-testid="live-audiences">
      {all.map((a) => (
        <Card key={a.audience}>
          <div className="flex items-center gap-3 p-4">
            <IconTile {...AUDIENCE_LOOK[a.audience]} size="sm" />
            <div className="min-w-0">
              <p className="text-sm font-bold">{SURVEY_AUDIENCE_LABELS[a.audience]}</p>
              <p className="text-2xl leading-tight font-extrabold tabular-nums">{fmtN(a.sent)}</p>
              <p className="text-xs text-muted">
                sent in {fmtN(a.projects)} {a.projects === 1 ? 'project' : 'projects'} · {fmtN(a.clicked)} opened ·{' '}
                {fmtN(a.complete)} completed
              </p>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

export function LiveView() {
  const live = useQuery({
    queryKey: ['fieldwork', 'live'],
    queryFn: () => api<{ items: LiveRow[]; audiences?: LiveAudience[] }>('/fieldwork/live'),
    refetchInterval: 15_000,
  });
  return (
    <>
      <PageHeader
        title="Live fieldwork"
        description="How the running projects are doing. It refreshes by itself every 15 seconds."
      />
      {live.data?.audiences && <LiveAudiences all={live.data.audiences} />}
      <Card>
        <CardHeader title="All projects" description="Samp360 DIY's own completes against its vendor target." />
        {live.error ? (
          <ErrorState error={live.error} />
        ) : !live.data ? (
          <Loading />
        ) : (
          <DataTable
            id="live"
            label="All projects"
            rows={live.data.items}
            rowKey={(r) => r.id}
            search={(r) => `${supplyCode(r.projectCode)} ${r.name}`}
            searchLabel="Search topic or code"
            empty="No projects yet"
            columns={[
              {
                key: 'project',
                head: 'Project',
                wide: true,
                sort: (r) => r.name,
                cell: (r) => (
                  <Link
                    className="block font-semibold hover:text-accent hover:underline"
                    href={`/projects/${r.id}/results`}
                  >
                    {r.name}
                    <span className="block font-mono text-xs font-normal text-muted">{supplyCode(r.projectCode)}</span>
                  </Link>
                ),
              },
              { key: 'state', head: 'State', sort: (r) => r.lifecycle, cell: (r) => <Status value={r.lifecycle} /> },
              { key: 'sent', head: 'Invited', right: true, sort: (r) => r.sent, cell: (r) => fmtN(r.sent) },
              {
                key: 'opened',
                head: 'Opened',
                right: true,
                optional: true,
                sort: (r) => r.clicked,
                cell: (r) => fmtN(r.clicked),
              },
              {
                key: 'started',
                head: 'Started',
                right: true,
                optional: true,
                sort: (r) => r.started,
                cell: (r) => fmtN(r.started),
              },
              {
                key: 'completes',
                head: 'Completes',
                right: true,
                sort: (r) => (r.target ? r.complete / r.target : 0),
                cell: (r) => (
                  <span className="inline-flex min-w-28 flex-col gap-1.5">
                    <span>
                      <span className="font-semibold">{fmtN(r.complete)}</span> of {fmtN(r.target)}
                    </span>
                    <Bar value={r.complete} max={r.target} label={`${r.complete} of ${r.target} completes`} />
                  </span>
                ),
              },
              {
                key: 'qualify',
                head: 'Qualify',
                right: true,
                optional: true,
                sort: (r) => r.incidence,
                cell: (r) => pct(r.incidence),
              },
            ]}
          />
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
              <Th right>Qualify</Th>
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
            Play a respondent <Badge tone="demo">Demo data</Badge>
          </span>
        }
        description="Opens the person's link through the real survey router if they have not, then sends a signed S2S callback exactly as SampTrek would, so you can watch Samp360 DIY react."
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
              <Select id="sim-person" data-icon="person" value={inv} onChange={(e) => setInv(e.target.value)}>
                {people.map((p) => (
                  <option key={p.invitationId} value={p.invitationId}>
                    {p.countryCode} {p.person} ({p.dropout?.replaceAll('_', ' ')})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sim-status">Outcome at SampTrek</Label>
              <Select id="sim-status" data-icon="list" value={status} onChange={(e) => setStatus(e.target.value)}>
                {OUTCOMES.map((o) => (
                  <option key={o} value={o}>
                    {OUTCOME_LABELS[o]}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sim-loi">Survey length (minutes)</Label>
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
