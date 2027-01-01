'use client';
import type { SendPage, SendView } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { OctagonX, Send, TriangleAlert } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { BatchesTable } from '@/components/execution/batches-table';
import { useBatchActions } from '@/components/execution/use-batch-actions';
import { errMsg } from '@/components/quick/plan';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import type { ProjectExecution } from '@/lib/execution';
import { fmtTime } from '@/lib/ingestion';
import { people, refreshSends, useSends } from './use-sends';

const SendDialog = dynamic(() => import('./send-dialog').then((m) => m.SendDialog), { ssr: false });

const STYLE = { full: 'Full launch', soft: 'Soft launch', batches: 'In batches' } as const;
const STATUS = { running: 'Sending', waiting: 'First part sent', done: 'Done', stopped: 'Stopped' } as const;
const every = (m: number) => (m % 1440 === 0 ? `${m / 1440} day` : m % 60 === 0 ? `${m / 60} h` : `${m} min`);

function Now({ s, projectId }: { s: SendView; projectId: string }) {
  const qc = useQueryClient();
  const can = useCan('invitations.dispatch');
  const act = useMutation({
    mutationFn: (what: 'rest' | 'stop') =>
      api<SendPage>(`/projects/${projectId}/sends/${s.id}/${what}`, { method: 'POST', body: {} }),
    onSuccess: (_r, what) => toast.success(what === 'stop' ? 'Stopped. Nobody else gets it' : 'Sending the rest'),
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => refreshSends(qc),
  });
  const left = s.total - s.sent;
  const text =
    s.waiting ??
    (s.status === 'waiting'
      ? s.bySource
        ? 'The rest goes by itself when SampTrek releases more.'
        : 'Look at the first answers. When they are fine, send the rest.'
      : s.nextAt
        ? `Next ${people(Math.min(left, s.waveSize ?? left))} at ${fmtTime(s.nextAt)}.`
        : 'Going out now.');
  return (
    <div data-testid="send-now" className="rounded-2xl border-2 border-accent/40 bg-accent/5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-lg font-bold">
          {STYLE[s.style]}: {fmtN(s.sent)} of {fmtN(s.total)} sent
        </p>
        <Badge tone="accent">{s.waiting ? 'Waiting' : STATUS[s.status]}</Badge>
      </div>
      <div
        role="progressbar"
        aria-label="Sent"
        aria-valuemin={0}
        aria-valuemax={s.total}
        aria-valuenow={s.sent}
        className="mt-3 h-3 overflow-hidden rounded-full bg-surface-3"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-500"
          style={{ width: `${Math.round((s.sent / s.total) * 100)}%` }}
        />
      </div>
      <p className="mt-3 text-sm">{text}</p>
      {can && (
        <div className="mt-4 flex flex-wrap gap-2">
          {(s.status === 'waiting' || s.nextAt) && left > 0 && (
            <Button variant="primary" disabled={act.isPending} onClick={() => act.mutate('rest')}>
              <Send /> Send to the other {fmtN(left)} now
            </Button>
          )}
          <Button disabled={act.isPending} onClick={() => act.mutate('stop')}>
            <OctagonX /> Stop here
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Batches of a project that sends by itself: what waits for an approval, and the last one if it was stopped.
 * A stopped batch never goes again, so older ones, and those a person made before this screen, only confuse.
 */
function Automatic({ projectId }: { projectId: string }) {
  const { actions, dialog } = useBatchActions();
  const x = useQuery({
    queryKey: ['execution', 'project', projectId],
    queryFn: () => api<ProjectExecution>(`/projects/${projectId}/execution`),
  });
  const all = x.data?.batches ?? [];
  const newest = all.reduce<string>((t, b) => (b.createdAt > t ? b.createdAt : t), '');
  const open = all.filter(
    (b) =>
      ['proposed', 'approved'].includes(b.status) ||
      (b.status === 'blocked' && b.origin === 'system' && b.createdAt === newest),
  );
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        This project also sends by itself.{' '}
        <Link className="text-accent underline underline-offset-2" href={`/automation?project=${projectId}`}>
          Change it under Automation
        </Link>
      </p>
      {open.length > 0 && (
        <BatchesTable
          rows={open.map((b) => {
            const c = x.data?.cells.find((k) => k.id === b.cellId);
            return { ...b, ...(c ? { countryCode: c.countryCode, cellName: c.name } : {}) };
          })}
          actions={actions}
        />
      )}
      {dialog}
    </div>
  );
}

/** A live project: how far it is, what is going out now, and one button to send to more people. */
export function SendPanel({ projectId, projectName }: { projectId: string; projectName: string }) {
  const q = useSends(projectId);
  const can = useCan('invitations.dispatch');
  const [open, setOpen] = useState(false);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} />;
  const v = q.data;
  const now = v.sends.find((s) => s.status === 'running' || s.status === 'waiting');
  const last = v.sends[0];
  const past = v.sends.filter((s) => s !== now);
  return (
    <div className="space-y-5" data-testid="send-panel">
      {v.stopped && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-400/20 px-4 py-3 text-sm text-warning"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {v.stopped}
        </p>
      )}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {(
          [
            ['Got the survey', fmtN(v.sent)],
            ['Opened it', fmtN(v.clicked)],
            ['Completes', `${fmtN(v.completes)} of ${fmtN(v.target)}`],
          ] as const
        ).map(([k, x]) => (
          <div key={k} className="rounded-xl border border-border bg-surface-2 px-4 py-3">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="font-display mt-0.5 text-2xl font-extrabold tabular-nums">{x}</dd>
          </div>
        ))}
      </dl>
      {now && <Now s={now} projectId={projectId} />}
      {last && last.notes.length > 0 && (
        <div role="status" className="rounded-lg border border-border bg-surface-2 px-4 py-3 text-sm">
          <p className="font-medium">
            {fmtN(last.sent)} of {fmtN(last.total)} got it
          </p>
          <ul className="mt-1 list-disc pl-5 text-muted">
            {last.notes.map((n) => (
              <li key={n.cell}>
                {n.cell}: {n.detail}
              </li>
            ))}
          </ul>
        </div>
      )}
      {can && now?.status !== 'running' && (
        <Button variant={now ? 'secondary' : 'primary'} size="lg" disabled={!!v.stopped} onClick={() => setOpen(true)}>
          <Send /> {v.sent ? 'Send to more people' : 'Send the survey'}
        </Button>
      )}
      {v.automatic && <Automatic projectId={projectId} />}
      {past.length > 0 && (
        <details className="border-t border-border pt-4">
          <summary className="cursor-pointer rounded-md text-sm font-medium text-accent">Sent earlier</summary>
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
            {past.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span>
                  <span className="font-semibold">{people(s.sent)}</span>
                  <span className="text-muted">
                    {' '}
                    · {STYLE[s.style]}
                    {s.everyMinutes ? `, every ${every(s.everyMinutes)}` : ''} · {fmtN(s.memberPoints)} points ·{' '}
                    {fmtTime(s.createdAt)}
                  </span>
                </span>
                <Badge tone={s.status === 'done' ? 'success' : 'neutral'}>{STATUS[s.status]}</Badge>
              </li>
            ))}
          </ul>
        </details>
      )}
      {can && v.sent > 0 && (
        <p className="text-sm text-muted">
          Want people from an earlier project, or those who left halfway?{' '}
          <Link
            className="text-accent underline underline-offset-2"
            href={`/invitations/recontact?project=${projectId}`}
          >
            Recontact and reinvite
          </Link>
        </p>
      )}
      {open && <SendDialog projectId={projectId} projectName={projectName} onClose={() => setOpen(false)} />}
    </div>
  );
}
