'use client';
import { type AudienceCriteria, type QuickPlanCell } from '@s360/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState } from 'react';
import { usePlan } from '@/components/quick/plan';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import {
  cellLabel,
  describeConditions,
  describeCriteria,
  fmtN,
  type Catalogue,
  type ProjectQuotas,
  type QuotaCell,
} from '@/lib/audience';
import { AudienceDialog } from './audience-dialog';

export function QuotasView({ projectId: id }: { projectId: string }) {
  const canRead = useCan('projects.read');
  const canMap = useCan('quotas.manage');
  const canCount = useCan('audience.read');
  const qc = useQueryClient();
  const [mapping, setMapping] = useState<QuotaCell | null>(null);

  const q = useQuery({
    queryKey: ['quotas', id],
    queryFn: () => api<ProjectQuotas>(`/projects/${id}/quotas`),
    enabled: canRead,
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
    void qc.invalidateQueries({ queryKey: ['reach', id] });
    void qc.invalidateQueries({ queryKey: ['quick-setup', id] });
  };
  const open = q.data?.cells.filter((c) => c.isOpen && !c.removed) ?? [];
  // What the source already says about each quota, so nobody has to pick it again.
  const plan = usePlan(id, canCount && !!q.data?.source && open.some((c) => !c.criteria));
  const suggested = (cellId: string) => plan.data?.cells.find((c) => c.id === cellId && !c.chosen);
  if (!canRead) return <NoPermission permission="projects.read" />;
  const attrs = catalogue.data?.attributes ?? [];
  const data = q.data;

  return (
    <>
      <div className="mb-4">
        {data?.source ? (
          <span className="text-xs text-muted">
            MADP: {data.source.name} {data.source.mode === 'fixture' && <Badge tone="demo">Demo data</Badge>}
          </span>
        ) : (
          data && (
            <Link href="/integrations/madp" className="text-xs text-accent underline underline-offset-2">
              Connect MADP to choose an audience
            </Link>
          )
        )}
      </div>
      {q.isLoading || !data ? (
        q.error ? (
          <ErrorState error={q.error} />
        ) : (
          <Loading />
        )
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Who should answer"
              description="The audience of each quota. You choose how many people get the survey when you launch or send."
            />
            {!data.cells.length ? (
              <Empty title="No quota cells">
                Samp360 DIY is not a vendor in any market of this project, or the sync has not run.
              </Empty>
            ) : (
              <div className="dt dt-scroll" tabIndex={0}>
                <table role="table" className="w-full text-sm">
                  <thead role="rowgroup">
                    <tr role="row" className="border-b border-border text-left text-xs text-muted">
                      <th role="columnheader" className="px-5 py-3 font-medium">
                        Quota
                      </th>
                      <th role="columnheader" className="px-3 py-3 font-medium">
                        Who should answer
                      </th>
                      <th role="columnheader" className="px-3 py-3 text-right font-medium">
                        Done, all vendors
                      </th>
                      <th role="columnheader" className="px-3 py-3 text-right font-medium">
                        We need
                      </th>
                      <th role="columnheader" className="px-5 py-3 text-right font-medium">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup" className="divide-y divide-border">
                    {data.cells.map((c) => (
                      <tr role="row" key={c.id} className={c.removed || !c.isOpen ? 'opacity-60' : ''}>
                        <td role="cell" data-head="Quota" className="px-5 py-3">
                          <p className="font-medium">{cellLabel(c)}</p>
                          <p className="text-xs text-muted">
                            {c.group && `${c.group} · `}
                            {describeConditions(c.conditions)}
                          </p>
                          {(c.removed || !c.isOpen) && (
                            <Badge tone="neutral">{c.removed ? 'Removed at the source' : 'Closed'}</Badge>
                          )}
                        </td>
                        <td role="cell" data-head="Who should answer" className="max-w-xs px-3 py-3 text-xs">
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
                        <td role="cell" data-head="Done, all vendors" className="px-3 py-3 text-right tabular-nums">
                          {fmtN(c.sourceCompletes)} <span className="text-muted">/ {fmtN(c.sourceTarget)}</span>
                        </td>
                        <td role="cell" data-head="We need" className="px-3 py-3 text-right tabular-nums">
                          {fmtN(c.allocation)}
                        </td>
                        <td role="cell" data-head="Actions" className="px-5 py-3">
                          <div className="flex justify-end gap-1">
                            {canMap && !c.removed && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setMapping(c)}
                                disabled={!data.source || plan.isLoading}
                              >
                                <Users /> {c.criteria ? 'Change' : 'Choose'}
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
        </div>
      )}
      {mapping && (
        <AudienceDialog
          cell={mapping}
          suggestion={suggested(mapping.id)}
          projectId={id}
          attrs={attrs}
          onClose={() => setMapping(null)}
          onSaved={refresh}
        />
      )}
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
