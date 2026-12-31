'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import type { BatchRow, Policy, ProjectExecution } from '@/lib/execution';
import { errMsg } from './use-batch-actions';

/** One batch of a person's own size and time, beside the sending plan. It goes through the same checks. */
export function NewBatch({ d, policy }: { d: ProjectExecution; policy: Policy }) {
  const qc = useQueryClient();
  const [cellId, setCellId] = useState('');
  const [size, setSize] = useState(10);
  const [at, setAt] = useState('');
  const [reason, setReason] = useState('');
  const create = useMutation({
    mutationFn: () =>
      api<BatchRow>(`/projects/${d.projectId}/batches`, {
        method: 'POST',
        body: { cellId, size, reason, ...(at ? { scheduledAt: new Date(at).toISOString() } : {}) },
      }),
    onSuccess: (b) => {
      if (b.status === 'sent')
        toast.success(`Sent ${b.sent} invitations${b.refused ? `, ${b.refused} refused by MADP` : ''}`);
      else if (b.status === 'proposed') toast.success('Proposed: it waits for someone who can approve');
      else if (b.blockedText) toast.warning(`${b.status === 'blocked' ? 'Stopped' : 'Waiting'}: ${b.blockedText}`);
      else toast.success(`Batch ${b.status}`);
      setReason('');
      for (const k of ['execution', 'invited']) void qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const cells = d.cells.filter((c) => c.mapped && c.isOpen);
  const chosen = cells.find((c) => c.id === cellId) ?? cells[0];
  return (
    <form
      className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,2fr)_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <div className="min-w-0">
        <Label htmlFor="b-cell">Quota</Label>
        <Select
          id="b-cell"
          data-icon="people"
          value={chosen?.id ?? ''}
          onChange={(e) => setCellId(e.target.value)}
          required
        >
          {cells.map((c) => (
            <option key={c.id} value={c.id}>
              {c.countryCode} · {c.name} ({fmtN(c.available)} to invite)
            </option>
          ))}
        </Select>
      </div>
      <div className="min-w-0">
        <Label htmlFor="b-size">Size</Label>
        <Input
          id="b-size"
          type="number"
          min={1}
          max={policy.batchSize}
          value={size}
          onChange={(e) => setSize(Number(e.target.value))}
          required
        />
      </div>
      <div className="min-w-0">
        <Label htmlFor="b-at">Send at (optional)</Label>
        <Input id="b-at" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
      </div>
      <div className="min-w-0">
        <Label htmlFor="b-reason">Reason</Label>
        <Input
          id="b-reason"
          data-icon="note"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          minLength={3}
          required
        />
      </div>
      <Button
        type="submit"
        variant="primary"
        disabled={create.isPending || !chosen}
        onClick={() => chosen && setCellId(chosen.id)}
      >
        {at ? 'Schedule' : 'Send'}
      </Button>
    </form>
  );
}
