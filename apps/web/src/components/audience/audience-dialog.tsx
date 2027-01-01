'use client';
import type { AudienceCriteria, CellMapping, QuickPlanCell, ReachView } from '@s360/contracts';
import { useMutation } from '@tanstack/react-query';
import { Calculator, Info, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { IconTile } from '@/components/fun/icon-tile';
import { errMsg } from '@/components/quick/plan';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import {
  cellLabel,
  describeConditions,
  fmtN,
  unfinished,
  type Catalogue,
  type Counts,
  type QuotaCell,
} from '@/lib/audience';
import { countryName } from '@/lib/ingestion';
import { CountsView } from './counts-view';
import { CriteriaBuilder } from './criteria-builder';

/** Who should answer one quota: the filters, and how many of those people can get the survey now. */
export function AudienceDialog({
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
    mutationFn: async (criteria: AudienceCriteria) => {
      const post = <T,>(what: string) =>
        api<T>(`/projects/${projectId}/quotas/${cell.id}/${what}`, { method: 'POST', body: { criteria } });
      const [counts, reach] = await Promise.all([post<Counts>('feasibility'), post<ReachView>('reach')]);
      return { counts, reach };
    },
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
      description={`Quota: ${describeConditions(cell.conditions)}. Only people in ${countryName(cell.countryCode)} are used.`}
    >
      <div className="-mx-6 max-h-[68vh] space-y-5 overflow-y-auto border-y border-border px-6 py-5">
        {!cell.criteria && suggestion?.basis && (
          <div className="flex items-start gap-3 rounded-2xl bg-accent/10 p-3 text-sm">
            <IconTile icon={Sparkles} tint="bg-blue-600" size="sm" />
            <div>
              <p className="font-semibold">Already selected for you</p>
              <p className="text-xs text-muted">From the brief. {suggestion.basis}. Change anything you like.</p>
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
            <p className="text-sm text-muted">
              {feas.data.reach.canInvite == null ? (
                `Fewer than ${feas.data.reach.minimum} people can get the survey now.`
              ) : (
                <>
                  <strong className="font-display mr-1.5 text-3xl font-extrabold text-text tabular-nums">
                    {fmtN(feas.data.reach.canInvite)}
                  </strong>
                  people can get the survey now
                </>
              )}
            </p>
            <CountsView counts={feas.data.counts} />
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
