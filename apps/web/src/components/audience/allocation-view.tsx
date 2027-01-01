'use client';
import { ALLOCATION_LABELS, AllocationMode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import { cellLabel, fmtN, type ProjectQuotas } from '@/lib/audience';

const errMsg = (e: unknown) => (e instanceof ApiError ? (e.problem.detail ?? e.message) : 'Request failed');

/** How many completes each quota brings. Folded away: the usual share fits nearly every project. */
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
  useEffect(() => {
    if (!q.data) return;
    setMode(q.data.allocationMode);
    const live = q.data.cells.filter((c) => !c.removed);
    setTargets(Object.fromEntries(live.map((c) => [c.id, c.allocation])));
  }, [q.data]);
  const save = useMutation({
    mutationFn: () =>
      api<{ targets: Record<string, number> }>(`/projects/${id}/allocation`, {
        method: 'PUT',
        body: { mode, caps: {}, ...(mode === 'manual' ? { targets } : {}) },
      }),
    onSuccess: () => {
      toast.success('Completes saved');
      void qc.invalidateQueries({ queryKey: ['quotas', id] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (!canManage || !q.data) return null; // the quotas above show loading and errors
  const cells = q.data.cells.filter((c) => !c.removed);

  if (!cells.length) return null;

  return (
    <details className="fold min-w-0 rounded-2xl border border-border bg-surface">
      <summary className="text-sm font-semibold hover:bg-surface-2">Change the completes of each quota</summary>
      <div className="space-y-5 border-t border-border p-5">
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>
            Save
          </Button>
        </div>
      </div>
    </details>
  );
}
