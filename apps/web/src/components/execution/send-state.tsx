'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import { hh, type ProjectExecution } from '@/lib/execution';

export function useProjectExecution(id: string | null) {
  return useQuery({
    queryKey: ['execution', 'project', id],
    queryFn: () => api<ProjectExecution>(`/projects/${id}/execution`),
    enabled: !!id,
  });
}

/** The checks that decide whether anything can be sent right now, in plain words. */
export function SendState({ d }: { d: ProjectExecution }) {
  const items: [string, boolean, string][] = [
    ['Emergency stop', !d.halted, d.halted ? `On: ${d.haltReason ?? ''}` : 'Off'],
    ['Project', d.dispatchAllowed, d.dispatchAllowed ? 'Live' : 'Not live yet'],
    ['Limits', !!d.policy, d.policy ? `Set (version ${d.policy.version})` : 'Not set yet'],
    [
      'Quiet hours',
      !d.quietNow,
      d.policy
        ? d.policy.quietStartHour === d.policy.quietEndHour
          ? 'None'
          : `${hh(d.policy.quietStartHour)}–${hh(d.policy.quietEndHour)} ${d.policy.timezone}${d.quietNow ? ' (now)' : ''}`
        : '—',
    ],
    ['Today', !d.today || d.today.sent < d.today.max, d.today ? `${fmtN(d.today.sent)} of ${fmtN(d.today.max)}` : '—'],
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-5">
      {items.map(([k, ok, v]) => (
        <div key={k} className="rounded-xl border border-border bg-surface px-4 py-3">
          <dt className="flex items-center gap-1.5 text-sm text-muted">
            <span className={`size-2 rounded-full ${ok ? 'bg-emerald-500' : 'bg-amber-500'}`} aria-hidden />
            {k}
          </dt>
          <dd className="mt-1 text-base font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
