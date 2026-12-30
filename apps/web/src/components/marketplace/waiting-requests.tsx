'use client';
import { supplyCode } from '@s360/contracts';
import { PackageOpen } from 'lucide-react';
import Link from 'next/link';
import { RowAction, ROW_LINK, Panel } from '@/components/projects/parts';
import { useCan } from '@/components/session';
import { useSampleRequests, type SampleRequest } from './sample-requests-view';

const WHAT: Partial<Record<SampleRequest['state'], string>> = {
  waiting_project: 'Its project has not arrived from SampTrek yet',
  needs_vendor: 'Add Supply360 as a vendor in SampTrek',
  needs_matching: 'Match its attributes with MADP',
};

/** Marketplace orders that wait for a person. Nothing is shown when none does. */
export function WaitingRequests() {
  const q = useSampleRequests(useCan('projects.read'));
  const waits = (q.data?.data ?? []).flatMap((r) => {
    const what =
      WHAT[r.state] ??
      // Before the launch, Launch itself puts the request on the project.
      (r.state === 'new_batch' && (r.blocked || q.data!.settings.apply === 'manual')
        ? 'SampTrek released a new batch. Put it on the project'
        : null);
    return what ? [{ r, what }] : [];
  });
  if (!waits.length) return null;
  return (
    <Panel aria-labelledby="waiting-requests" className="overflow-hidden">
      <h2 id="waiting-requests" className="px-5 pt-4 pb-2 text-base font-semibold">
        Sample requests that wait <span className="font-medium text-muted tabular-nums">{waits.length}</span>
      </h2>
      <ul className="divide-y divide-border">
        {waits.map(({ r, what }) => (
          <li key={r.id} className="relative flex items-center gap-3 px-5 py-3 hover:bg-surface-2">
            <PackageOpen className="size-4 shrink-0 text-accent" aria-hidden />
            <div className="min-w-0 flex-1">
              <Link
                href={r.project ? `/projects/${r.project.id}` : '/sample-requests'}
                className={`block truncate text-sm font-medium ${ROW_LINK}`}
              >
                {r.project?.name ?? r.audience.name}{' '}
                <span className="font-mono text-xs text-muted">{supplyCode(r.sourceProjectCode)}</span>
              </Link>
              <p className="truncate text-xs text-muted">{what}</p>
            </div>
            <RowAction strong>Open</RowAction>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
