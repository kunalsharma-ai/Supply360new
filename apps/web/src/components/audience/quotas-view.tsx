'use client';
import { type AudienceCriteria, type CellMapping, type QuickPlanCell, supplyCode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, CircleCheck, CircleDashed, Info, Sparkles, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { errMsg, QuickDialog, usePlan } from '@/components/quick/quick-dialog';
import { IconTile } from '@/components/fun/icon-tile';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import {
  cellLabel,
  describeConditions,
  describeCriteria,
  fmtN,
  unfinished,
  type Catalogue,
  type Counts,
  type ProjectQuotas,
  type QuotaCell,
} from '@/lib/audience';
import { countryName, fmtTime } from '@/lib/ingestion';
import { CountsView } from './counts-view';
import { CriteriaBuilder } from './criteria-builder';
import { ProjectPicker, useProjectParam } from './project-picker';

export function QuotasView() {
  const canRead = useCan('projects.read');
  const canMap = useCan('quotas.manage');
  const canSelect = useCan('audience.select');
  const canCount = useCan('audience.read');
  const canAllocate = useCan('allocation.manage');
  const qc = useQueryClient();
  const { id, items, list, select } = useProjectParam();
  const [mapping, setMapping] = useState<QuotaCell | null>(null);
  const [reserving, setReserving] = useState<QuotaCell | null>(null);
  const [quick, setQuick] = useState(false);
  const [releasing, setReleasing] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ['quotas', id],
    queryFn: () => api<ProjectQuotas>(`/projects/${id}/quotas`),
    enabled: canRead && !!id,
  });
  const catalogue = useQuery({
    queryKey: ['audience-attributes'],
    queryFn: () => api<Catalogue>('/audience/attributes'),
    enabled: canCount,
    retry: false,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['quotas', id] });
    void qc.invalidateQueries({ queryKey: ['project', id] });
    void qc.invalidateQueries({ queryKey: ['selections'] });
    void qc.invalidateQueries({ queryKey: ['quick-setup', id] });
  };
  const open = q.data?.cells.filter((c) => c.isOpen && !c.removed) ?? [];
  const todo = open.filter((c) => !c.criteria || !c.inviteCap || !c.held);
  // What SampTrek already says about each quota, so nobody has to pick it again.
  const plan = usePlan(id, canCount && !!q.data?.source && open.some((c) => !c.criteria));
  const suggested = (cellId: string) => plan.data?.cells.find((c) => c.id === cellId && !c.chosen);
  const canQuick = canMap && canAllocate && canSelect && !!q.data?.source;
  const stopped = ['closed', 'source_hold'].includes(q.data?.lifecycle ?? '');
  const release = useMutation({
    mutationFn: ({ rid, reason }: { rid: string; reason: string }) =>
      api<{ released: number }>(`/projects/${id}/reservations/${rid}/release`, { method: 'POST', body: { reason } }),
    onSuccess: (r) => {
      toast.success(`Released ${r.released} people`);
      setReleasing(null);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (!canRead) return <NoPermission permission="projects.read" />;
  const attrs = catalogue.data?.attributes ?? [];
  const data = q.data;

  return (
    <>
      <PageHeader
        title="Quota Management"
        description="For each quota the client set: who should answer, and how many people are held for it. Holding only sets people aside for this project; nobody is contacted."
        actions={
          id && (
            <Button asChild variant="secondary">
              <Link href={`/allocation?project=${id}`}>Change limits</Link>
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-4">
        {list.isLoading ? <Loading /> : <ProjectPicker id={id} items={items} onSelect={select} />}
        {data?.source ? (
          <span className="pb-2 text-xs text-muted">
            MADP: {data.source.name} {data.source.mode === 'fixture' && <Badge tone="demo">FIXTURE</Badge>}
            {data.panelInUse && <> · this project holds {data.panelInUse} people</>}
          </span>
        ) : (
          data && (
            <Link href="/integrations/madp" className="pb-2 text-xs text-accent underline underline-offset-2">
              Connect MADP to choose an audience
            </Link>
          )
        )}
      </div>
      {!items.length && !list.isLoading ? (
        <Card>
          <Empty title="No projects yet">Import projects from SampTrek first.</Empty>
        </Card>
      ) : q.isLoading || !data ? (
        q.error ? (
          <ErrorState error={q.error} />
        ) : (
          <Loading />
        )
      ) : (
        <div className="space-y-6">
          <Card>
            <CardBody className="flex flex-wrap items-center justify-between gap-4">
              <ul className="space-y-2 text-sm">
                {data.checks.map((c) => (
                  <li key={c.key} className="flex items-start gap-2">
                    {c.ok ? (
                      <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-label="Done" />
                    ) : (
                      <CircleDashed className="mt-0.5 size-4 shrink-0 text-warning" aria-label="Not yet" />
                    )}
                    <span>
                      {c.label}
                      {c.detail && <span className="block text-xs text-muted">{c.detail}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {todo.length > 0 && canQuick && !stopped && (
                <Button variant="primary" size="lg" onClick={() => setQuick(true)}>
                  <Sparkles /> Set it up for me
                </Button>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader
              title={`${supplyCode(data.projectCode)} · ${data.name}`}
              description="One row per quota from SampTrek."
            />
            {!data.cells.length ? (
              <Empty title="No quota cells">
                Supply360 is not a vendor in any market of this project, or the sync has not run.
              </Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted">
                      <th className="px-5 py-3 font-medium">Quota</th>
                      <th className="px-3 py-3 font-medium">Who should answer</th>
                      <th className="px-3 py-3 text-right font-medium">Done, all vendors</th>
                      <th className="px-3 py-3 text-right font-medium">We need</th>
                      <th className="px-3 py-3 text-right font-medium">People held</th>
                      <th className="px-5 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.cells.map((c) => (
                      <tr key={c.id} className={c.removed || !c.isOpen ? 'opacity-60' : ''}>
                        <td className="px-5 py-3">
                          <p className="font-medium">{cellLabel(c)}</p>
                          <p className="text-xs text-muted">
                            {c.group && `${c.group} · `}
                            {describeConditions(c.conditions)}
                          </p>
                          {(c.removed || !c.isOpen) && (
                            <Badge tone="neutral">{c.removed ? 'Removed at SampTrek' : 'Closed'}</Badge>
                          )}
                        </td>
                        <td className="max-w-xs px-3 py-3 text-xs">
                          {c.criteria ? (
                            describeCriteria(c.criteria as AudienceCriteria, attrs)
                          ) : (
                            <Suggested
                              s={suggested(c.id)}
                              loading={plan.isLoading}
                              text={(x) => describeCriteria(x, attrs)}
                            />
                          )}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {fmtN(c.sourceCompletes)} <span className="text-muted">/ {fmtN(c.sourceTarget)}</span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{fmtN(c.allocation)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {fmtN(c.held)} <span className="text-muted">/ {fmtN(c.inviteCap || c.suggestedCap)}</span>
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex justify-end gap-1">
                            {canMap && !c.removed && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setMapping(c)}
                                disabled={!data.source || plan.isLoading || c.held > 0}
                                title={
                                  c.held > 0 ? 'Release the held people first, then change who answers' : undefined
                                }
                              >
                                <Users /> {c.criteria ? 'Change' : 'Choose'}
                              </Button>
                            )}
                            {canSelect && !c.removed && c.isOpen && !!c.criteria && !!c.inviteCap && (
                              <Button size="sm" onClick={() => setReserving(c)} disabled={c.held >= c.inviteCap}>
                                <UserPlus /> Hold people
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card>
            <CardHeader
              title="Held people"
              description="Set aside in MADP for this project only. They are freed on their own on the date shown."
            />
            {!data.reservations.length ? (
              <Empty title="Nobody held yet" />
            ) : (
              <ul className="divide-y divide-border">
                {data.reservations.map((r) => {
                  const cell = data.cells.find((c) => c.id === r.cellId);
                  return (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                      <div>
                        <p>
                          <Users className="mr-1 inline size-3.5" aria-hidden />
                          {fmtN(r.held)} held for {cell ? cellLabel(cell) : 'a removed cell'}
                          {r.refused > 0 && <span className="text-muted"> · {r.refused} refused by MADP</span>}
                        </p>
                        <p className="text-xs text-muted">
                          {fmtTime(r.createdAt)} · expires {fmtTime(r.expiresAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={r.status === 'active' ? 'success' : 'neutral'}>{r.status}</Badge>
                        {canSelect && r.status === 'active' && (
                          <Button size="sm" variant="secondary" onClick={() => setReleasing(r.id)}>
                            Release
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
      {mapping && id && (
        <MapDialog
          cell={mapping}
          suggestion={suggested(mapping.id)}
          projectId={id}
          attrs={attrs}
          onClose={() => setMapping(null)}
          onSaved={refresh}
        />
      )}
      {quick && id && data && (
        <QuickDialog
          projectId={id}
          projectName={data.name}
          launch={false}
          onClose={() => setQuick(false)}
          onDone={refresh}
        />
      )}
      {reserving && id && (
        <ReserveDialog cell={reserving} projectId={id} onClose={() => setReserving(null)} onDone={refresh} />
      )}
      <Dialog open={!!releasing} onOpenChange={(o) => !o && setReleasing(null)} title="Release these people">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const reason = String(new FormData(e.currentTarget).get('reason'));
            if (releasing) release.mutate({ rid: releasing, reason });
          }}
        >
          <div>
            <Label htmlFor="rel-reason">Reason (kept in the audit log)</Label>
            <Input id="rel-reason" name="reason" required minLength={3} />
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="danger" disabled={release.isPending}>
              Release
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

function Suggested({
  s,
  loading,
  text,
}: {
  s: QuickPlanCell | undefined;
  loading: boolean;
  text: (c: AudienceCriteria) => string;
}) {
  if (!s) return <Badge tone="warning">{loading ? 'Looking it up' : 'Not chosen yet'}</Badge>;
  return (
    <>
      <Badge tone="accent">Suggested</Badge>
      <p className="mt-1">{text(s.criteria)}</p>
    </>
  );
}

function MapDialog({
  cell,
  suggestion,
  projectId,
  attrs,
  onClose,
  onSaved,
}: {
  cell: QuotaCell;
  suggestion: QuickPlanCell | undefined;
  projectId: string;
  attrs: Catalogue['attributes'];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [criteria, setCriteria] = useState<AudienceCriteria>(
    (cell.criteria as AudienceCriteria) ?? suggestion?.criteria ?? { panels: ['t2o'] },
  );
  const feas = useMutation({
    mutationFn: (criteria: AudienceCriteria) =>
      api<Counts>(`/projects/${projectId}/quotas/${cell.id}/feasibility`, { method: 'POST', body: { criteria } }),
    onError: (e) => toast.error(errMsg(e)),
  });
  const save = useMutation({
    mutationFn: () =>
      api(`/projects/${projectId}/quotas/${cell.id}/mapping`, {
        method: 'PUT',
        body: { criteria: { ...criteria, panels: criteria.panels ?? [] } } satisfies CellMapping,
      }),
    onSuccess: () => {
      toast.success(`Audience saved for ${cellLabel(cell)}`);
      onSaved();
      onClose();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const blocked = unfinished(criteria, attrs);
  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => !o && onClose()}
      title={`Who should answer: ${cellLabel(cell)}`}
      description={`Quota from SampTrek: ${describeConditions(cell.conditions)}. Only people in ${countryName(cell.countryCode)} are used.`}
    >
      <div className="-mx-6 max-h-[68vh] space-y-5 overflow-y-auto border-y border-border px-6 py-5">
        {!cell.criteria && suggestion?.basis && (
          <div className="flex items-start gap-3 rounded-2xl bg-accent/10 p-3 text-sm">
            <IconTile icon={Sparkles} tint="from-violet-500 to-fuchsia-600" size="sm" />
            <div>
              <p className="font-semibold">Already selected for you</p>
              <p className="text-xs text-muted">From SampTrek. {suggestion.basis}. Change anything you like.</p>
              {suggestion.notes.map((n) => (
                <p key={n} className="mt-1 flex items-start gap-1.5 text-xs text-muted">
                  <Info className="mt-px size-3.5 shrink-0" aria-hidden /> {n}
                </p>
              ))}
            </div>
          </div>
        )}
        <CriteriaBuilder value={criteria} onChange={setCriteria} attributes={attrs} forCell />
        {feas.data && (
          <div className="space-y-3 border-t border-border pt-4">
            {JSON.stringify(feas.variables) !== JSON.stringify(criteria) && (
              <p className="text-xs text-warning">You changed the audience after this count. Count again.</p>
            )}
            <CountsView counts={feas.data} />
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {blocked.length > 0 && (
          <p className="mr-auto text-xs text-warning">Finish or remove first: {blocked.join(', ')}</p>
        )}
        <Button onClick={() => feas.mutate(criteria)} disabled={feas.isPending || blocked.length > 0}>
          <Calculator /> Count people
        </Button>
        <Button
          variant="primary"
          onClick={() => save.mutate()}
          disabled={save.isPending || !criteria.panels?.length || blocked.length > 0}
        >
          Save audience
        </Button>
      </div>
    </Dialog>
  );
}

function ReserveDialog({
  cell,
  projectId,
  onClose,
  onDone,
}: {
  cell: QuotaCell;
  projectId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const room = Math.max(0, (cell.inviteCap ?? 0) - cell.held);
  const [count, setCount] = useState(Math.min(room, 500));
  const [days, setDays] = useState(7);
  const run = useMutation({
    mutationFn: () =>
      api<{ held: number; cappedTo: number; requested: number; eligible: number | null; dataMode: string }>(
        `/projects/${projectId}/quotas/${cell.id}/reserve`,
        { method: 'POST', body: { count, expiresInDays: days } },
      ),
    onSuccess: (r) => {
      toast.success(
        `Held ${r.held} people${r.cappedTo < r.requested ? ` (capped from ${r.requested})` : ''}${r.dataMode === 'demo' ? ' · DEMO' : ''}`,
      );
      onDone();
      onClose();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Hold people for ${cellLabel(cell)}`}
      description={`${fmtN(cell.held)} held, limit ${fmtN(cell.inviteCap)}. Room for ${fmtN(room)} more.`}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="res-count">People</Label>
            <Input
              id="res-count"
              type="number"
              min={1}
              max={Math.min(room, 5000)}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
          </div>
          <div>
            <Label htmlFor="res-days">Hold for (days, at most 14)</Label>
            <Input
              id="res-days"
              type="number"
              min={1}
              max={14}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            />
          </div>
        </div>
        <p className="text-xs text-muted">
          MADP picks people who fit and sets them aside for this project only. Nobody is contacted yet.
        </p>
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={run.isPending || count < 1 || count > room}>
            <UserPlus /> Hold people
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
