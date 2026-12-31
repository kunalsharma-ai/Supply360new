'use client';
import { Check, CirclePause, Layers, Rocket } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import {
  MatchTable,
  useMatching,
  useSampleRequests,
  type SampleRequest,
} from '@/components/marketplace/sample-requests-view';
import { errMsg } from '@/components/quick/quick-dialog';
import { SendingPlan } from '@/components/sending/sending-plan';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { countryName, sourceName, stepOf, type ProjectDetail } from '@/lib/ingestion';
import { Panel } from './parts';

const STEPS = ['People', 'Launch', 'Invitations'] as const;

function Stepper({ at, from }: { at: number; from: string }) {
  return (
    <ol className="grid grid-cols-4 bg-surface-2 px-2 pt-5 pb-4 sm:px-6" aria-label="Steps of this project">
      {[`From ${from}`, ...STEPS].map((label, i) => {
        const done = i < at;
        const now = i === at;
        return (
          <li
            key={label}
            aria-current={now ? 'step' : undefined}
            className={cn(
              'relative flex min-w-0 flex-col items-center gap-2 px-1 text-center text-xs sm:text-sm',
              now ? 'font-bold text-accent' : done ? 'font-medium text-text' : 'font-medium text-muted',
            )}
          >
            {i > 0 && (
              <span
                aria-hidden
                className={cn(
                  'absolute top-[1.2rem] right-[calc(50%+1.6rem)] left-[calc(-50%+1.6rem)] h-1 rounded-full',
                  i <= at ? 'bg-emerald-500' : 'bg-surface-3',
                )}
              />
            )}
            <span
              className={cn(
                'grid size-11 shrink-0 place-items-center rounded-full text-base font-bold',
                done
                  ? 'bg-emerald-700 text-white'
                  : now
                    ? 'bg-accent text-accent-contrast ring-4 ring-accent/20'
                    : 'border-2 border-border bg-surface text-muted',
              )}
            >
              {done ? <Check className="size-5" aria-label="Done" /> : i + 1}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

function Head({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-5">
      <h2 className="text-2xl font-extrabold tracking-tight">{title}</h2>
      {children && <p className="mt-1.5 max-w-3xl text-base text-muted">{children}</p>}
    </div>
  );
}

/** Matching the order's attributes with MADP, here and not on another page. */
function AudienceStep({ id, waiting }: { id: string; waiting: SampleRequest[] }) {
  const m = useMatching(true);
  const matching = waiting.filter((r) => r.state === 'needs_matching');
  const other = [...new Set(waiting.filter((r) => r.state !== 'needs_matching').flatMap((r) => r.blockers))];
  return (
    <>
      <Head title={matching.length ? 'Tell us who these people are' : 'Waiting for SampTrek'}>
        {matching.length
          ? 'SampTrek and MADP use different names for the same people. Choose the matching MADP name for each line. You do it once; the next project uses it by itself.'
          : undefined}
      </Head>
      {other.length > 0 && (
        <ul className="mb-4 list-disc space-y-1 pl-5 text-sm">
          {other.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      )}
      {matching.length > 0 &&
        (m.data ? (
          <>
            {!m.data.madpConnected && <p className="mb-3 text-sm text-warning">Connect MADP first, under Settings.</p>}
            <MatchTable m={m.data} codes={matching.map((r) => r.code)} />
          </>
        ) : (
          <Loading />
        ))}
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4 text-sm text-muted">
        <p className="min-w-0 flex-1 basis-64">MADP has nothing like it? Then choose the audience by hand instead.</p>
        <Button asChild>
          <Link href={`/projects/${id}/audience`}>Choose the audience myself</Link>
        </Button>
      </div>
    </>
  );
}

function NewBatch({ r }: { r: SampleRequest }) {
  const qc = useQueryClient();
  const quotas = useCan('quotas.manage');
  const can = useCan('allocation.manage') && quotas;
  const apply = useMutation({
    mutationFn: () => api(`/sample-requests/${r.id}/apply`, { method: 'POST', body: {} }),
    onSuccess: () => {
      toast.success('The new batch is on the project');
      for (const k of ['sample-requests', 'project', 'quotas', 'execution'])
        void qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const more = r.markets.reduce((a, m) => a + m.released, 0);
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-3 text-sm">
      <p>
        <strong>SampTrek released more.</strong> Request {r.code} now asks for {more.toLocaleString('en')} completes.
        {r.blocked && <span className="block text-warning">{r.blocked}</span>}
      </p>
      {can && (
        <Button variant="primary" disabled={apply.isPending} onClick={() => apply.mutate()}>
          <Layers /> Add it to the project
        </Button>
      )}
    </div>
  );
}

/** The whole way from arrival to invitations on one card, with one thing to press at a time. */
export function FlowCard({
  d,
  onLaunch,
  onResume,
  footer,
}: {
  d: ProjectDetail;
  onLaunch: () => void;
  onResume?: () => void;
  footer: ReactNode;
}) {
  const q = useSampleRequests(true, d.id);
  const requests = q.data?.data ?? [];
  const at = stepOf(d, requests);
  const l = d.launch;
  const waiting = requests.filter((r) => r.state === 'needs_matching' || r.state === 'needs_vendor');
  return (
    <Panel aria-label="Next step" data-testid="flow" className="mb-6 overflow-hidden">
      <Stepper at={at} from={sourceName(d)} />
      <div className="border-t border-border p-5 sm:p-7">
        {at === 4 && (
          <Head title="This project is closed">Its completes stay on record. There is nothing more to do here.</Head>
        )}
        {at === 1 && <AudienceStep id={d.id} waiting={waiting} />}
        {at === 2 && l && (
          <>
            <Head title={l.possible ? 'Ready to launch' : 'Not ready to launch yet'}>
              {!l.possible
                ? undefined
                : `${l.missingLinks.length ? `Paste the survey link for ${l.missingLinks.map(countryName).join(' and ')}, check the audience and launch.` : 'Check the audience and launch.'} Nobody is invited yet: that is the next step.`}
            </Head>
            {!l.possible && (
              <ul className="mb-4 list-disc space-y-1 pl-5 text-sm">
                {l.blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
            {l.skippable.length > 0 && (
              <div className="mb-5 rounded-lg border border-amber-500/40 bg-amber-400/20 px-4 py-3 text-sm">
                <p className="font-semibold">Not complete. You can ignore this and still launch:</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {l.skippable.map((c) => (
                    <li key={c.key}>{c.text}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" size="lg" disabled={!l.possible} onClick={onLaunch}>
                <Rocket /> Launch
              </Button>
              <Button asChild size="lg">
                <Link href={`/projects/${d.id}/audience`}>Change the audience</Link>
              </Button>
            </div>
          </>
        )}
        {at === 3 && (
          <>
            {d.lifecycle === 'paused' ? (
              <>
                <Head title="Paused">No invitation or reminder goes out until you resume it.</Head>
                {onResume && (
                  <Button variant="primary" size="lg" className="mb-5" onClick={onResume}>
                    <CirclePause /> Resume
                  </Button>
                )}
              </>
            ) : d.lifecycle === 'source_hold' ? (
              <Head title={`On hold at ${sourceName(d)}`}>
                Samp360 DIY has stopped it. When {sourceName(d)} resumes it, the project comes back as Paused and you
                resume it here.
              </Head>
            ) : (
              <>
                <Head title="Invite people" />
                {requests
                  .filter((r) => r.state === 'new_batch' || r.state === 'ready')
                  .map((r) => (
                    <NewBatch key={r.id} r={r} />
                  ))}
                {waiting.length > 0 && (
                  <details className="mb-5 rounded-lg border border-amber-500/40 bg-amber-400/20 px-4 py-3">
                    <summary className="cursor-pointer text-sm font-medium">
                      Sample request {waiting.map((r) => r.code).join(', ')} is not on this project yet
                    </summary>
                    <div className="mt-4 rounded-lg bg-surface p-4">
                      <AudienceStep id={d.id} waiting={waiting} />
                    </div>
                  </details>
                )}
                <SendingPlan projectId={d.id} />
              </>
            )}
          </>
        )}
      </div>
      <div className="border-t border-border bg-surface-2 px-5 py-3 sm:px-7">{footer}</div>
    </Panel>
  );
}
