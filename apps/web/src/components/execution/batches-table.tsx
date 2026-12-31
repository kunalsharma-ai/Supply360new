'use client';
import { supplyCode } from '@s360/contracts';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Status } from '@/components/ui/status';
import { fmtN } from '@/lib/audience';
import { BATCH_TONE, when, type BatchRow } from '@/lib/execution';

/** Batches with what happened to each: authorised by MADP, refused, sent, and why one waits or stopped. */
export function BatchesTable({
  rows,
  showProject,
  actions,
}: {
  rows: BatchRow[];
  showProject?: boolean;
  actions?: (b: BatchRow) => React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <DataTable
        id="batches"
        label="Batches"
        rows={rows}
        rowKey={(b) => b.id}
        columns={[
          {
            key: 'quota',
            head: 'Quota',
            wide: true,
            cell: (b) => (
              <>
                <span className="block font-semibold">
                  {b.countryCode ? `${b.countryCode} · ${b.cellName}` : b.cellId.slice(0, 8)}
                </span>
                {showProject && b.projectCode && (
                  <span className="block font-mono text-xs font-normal text-muted">{supplyCode(b.projectCode)}</span>
                )}
              </>
            ),
          },
          {
            key: 'status',
            head: 'Status',
            sort: (b) => b.status,
            cell: (b) => (
              <span>
                <Status value={b.status} tone={BATCH_TONE[b.status]} />
                {b.blockedText && (
                  <span className="mt-1 block text-xs text-muted">
                    {b.status === 'blocked' ? 'Stopped: ' : 'Waiting: '}
                    {b.blockedText}
                  </span>
                )}
              </span>
            ),
          },
          {
            key: 'from',
            head: 'From',
            optional: true,
            cell: (b) => (
              <span className="text-muted">
                {b.origin === 'system' ? `System (${b.mode.replace('_', '-')})` : 'Person'}
              </span>
            ),
          },
          { key: 'size', head: 'Size', right: true, sort: (b) => b.size, cell: (b) => fmtN(b.size) },
          { key: 'refused', head: 'Refused', right: true, optional: true, cell: (b) => fmtN(b.refused) },
          { key: 'sent', head: 'Sent', right: true, sort: (b) => b.sent, cell: (b) => fmtN(b.sent) },
          {
            key: 'when',
            head: 'When',
            optional: true,
            sort: (b) => b.scheduledAt ?? b.finishedAt ?? b.createdAt,
            cell: (b) => (
              <span className="text-muted">
                {b.scheduledAt && b.status === 'approved'
                  ? `Scheduled ${when(b.scheduledAt)}`
                  : when(b.finishedAt ?? b.createdAt)}
              </span>
            ),
          },
          ...(actions
            ? [{ key: 'do', head: 'Actions', quiet: true, className: 'text-right', cell: (b: BatchRow) => actions(b) }]
            : []),
        ]}
      />
    </div>
  );
}

export function BatchActions({
  b,
  canApprove,
  canDispatch,
  onDecide,
  onSend,
  busy,
}: {
  b: BatchRow;
  canApprove: boolean;
  canDispatch: boolean;
  onDecide: (b: BatchRow, d: 'approve' | 'reject' | 'cancel') => void;
  onSend: (b: BatchRow) => void;
  busy: boolean;
}) {
  return (
    <div className="flex justify-end gap-1.5">
      {b.status === 'proposed' && canApprove && (
        <>
          <Button size="sm" variant="primary" disabled={busy} onClick={() => onDecide(b, 'approve')}>
            Approve
          </Button>
          <Button size="sm" disabled={busy} onClick={() => onDecide(b, 'reject')}>
            Reject
          </Button>
        </>
      )}
      {b.status === 'approved' && canDispatch && (
        <Button size="sm" variant="primary" disabled={busy} onClick={() => onSend(b)}>
          Send now
        </Button>
      )}
      {(b.status === 'proposed' || b.status === 'approved') && canDispatch && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onDecide(b, 'cancel')}>
          Cancel
        </Button>
      )}
    </div>
  );
}
