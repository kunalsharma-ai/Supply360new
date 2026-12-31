'use client';
import { ALLOCATION_LABELS, AllocationMode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import { cellLabel, fmtN, type ProjectQuotas } from '@/lib/audience';

const errMsg = (e: unknown) => (e instanceof ApiError ? (e.problem.detail ?? e.message) : 'Request failed');

/** Completes per quota and the most people held for each. */
export function AllocationView({ projectId: id }: { projectId: string }) {
  const canManage = useCan('allocation.manage');
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['quotas', id],
    queryFn: () => api<ProjectQuotas>(`/projects/${id}/quotas`),
    enabled: canManage,
  });
  const [mode, setMode] = useState<AllocationMode>('proportional');
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [caps, setCaps] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!q.data) return;
    setMode(q.data.allocationMode);
    const live = q.data.cells.filter((c) => !c.removed);
    setTargets(Object.fromEntries(live.map((c) => [c.id, c.allocation])));
    setCaps(Object.fromEntries(live.map((c) => [c.id, c.inviteCap ?? c.suggestedCap])));
  }, [q.data]);
  const save = useMutation({
    mutationFn: () =>
      api<{ targets: Record<string, number> }>(`/projects/${id}/allocation`, {
        method: 'PUT',
        body: { mode, caps, ...(mode === 'manual' ? { targets } : {}) },
      }),
    onSuccess: () => {
      toast.success('Limits saved');
      void qc.invalidateQueries({ queryKey: ['quotas', id] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (!canManage || !q.data) return null; // the quotas above show loading and errors
  const cells = q.data.cells.filter((c) => !c.removed);

  if (!cells.length) return null;

  return (
    <Card id="limits">
      <CardHeader
        title="Limits per quota"
        description={`Samp360 DIY's targets: ${q.data.markets.map((m) => `${m.countryCode} ${fmtN(m.vendorTarget)}`).join(' · ')}`}
      />
      <CardBody className="space-y-5">
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-1.5 text-xs font-medium text-muted">Mode</legend>
          {AllocationMode.options.map((m) => (
            <label key={m} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
              <input
                type="radio"
                name="mode"
                checked={mode === m}
                onChange={() => setMode(m)}
                className="accent-[var(--accent)]"
              />
              {ALLOCATION_LABELS[m]}
            </label>
          ))}
        </fieldset>
        <p className="text-xs text-muted">
          Quotas in the same group share their market&apos;s target; different groups overlap by design. Preferred and
          exclusive allocation across several suppliers are not built yet.
        </p>
        <div className="dt dt-scroll rounded-xl border border-border" tabIndex={0}>
          <table role="table" className="w-full text-sm">
            <thead role="rowgroup">
              <tr role="row" className="border-b border-border text-left text-xs text-muted">
                <th role="columnheader" className="py-2 pr-3 font-medium">
                  Quota
                </th>
                <th role="columnheader" className="px-3 py-2 text-right font-medium">
                  Target
                </th>
                <th role="columnheader" className="px-3 py-2 text-right font-medium">
                  Samp360 DIY completes
                </th>
                <th role="columnheader" className="px-3 py-2 text-right font-medium">
                  Cap on people held
                </th>
                <th role="columnheader" className="py-2 pl-3 text-right font-medium">
                  Held now
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-border">
              {cells.map((c) => (
                <tr role="row" key={c.id}>
                  <td role="cell" data-head="Quota" className="py-2 pr-3">
                    {cellLabel(c)}
                    {c.group && <span className="ml-1 text-xs text-muted">({c.group})</span>}
                  </td>
                  <td role="cell" data-head="Target" className="px-3 py-2 text-right tabular-nums">
                    {fmtN(c.sourceTarget)}
                  </td>
                  <td role="cell" data-head="Samp360 DIY completes" className="px-3 py-2 text-right">
                    {mode === 'manual' ? (
                      <Input
                        aria-label={`Samp360 DIY completes for ${cellLabel(c)}`}
                        type="number"
                        min={0}
                        className="ml-auto w-28 text-right"
                        value={targets[c.id] ?? 0}
                        onChange={(e) => setTargets({ ...targets, [c.id]: Number(e.target.value) })}
                      />
                    ) : (
                      <span className="tabular-nums">{fmtN(c.allocation)}</span>
                    )}
                  </td>
                  <td role="cell" data-head="Cap on people held" className="px-3 py-2 text-right">
                    <Input
                      aria-label={`Cap for ${cellLabel(c)}`}
                      type="number"
                      min={0}
                      className="ml-auto w-28 text-right"
                      value={caps[c.id] ?? 0}
                      onChange={(e) => setCaps({ ...caps, [c.id]: Number(e.target.value) })}
                    />
                    {!c.inviteCap && <p className="mt-1 text-xs text-muted">suggested {fmtN(c.suggestedCap)}</p>}
                  </td>
                  <td role="cell" data-head="Held now" className="py-2 pl-3 text-right tabular-nums">
                    {fmtN(c.held)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted">
          Suggested caps are three times the completes needed after incidence. They are a starting point, not a
          forecast.
        </p>
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>
            Save limits
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
