'use client';
import { useCan } from '@/components/session';
import { useSampleRequests, type SampleRequest } from './sample-requests-view';

const WHAT: Partial<Record<SampleRequest['state'], string>> = {
  waiting_project: 'Its project has not arrived from SampTrek yet',
  needs_vendor: 'Add Samp360 DIY as a vendor in SampTrek',
  needs_matching: 'Say who its people are in MADP',
};

/** Marketplace orders that wait for a person, with what to do about each. */
export function useWaitingRequests(): { r: SampleRequest; what: string }[] {
  const q = useSampleRequests(useCan('projects.read'));
  return (q.data?.data ?? []).flatMap((r) => {
    const what =
      WHAT[r.state] ??
      // Before the launch, Launch itself puts the request on the project.
      (r.state === 'new_batch' && (r.blocked || q.data!.settings.apply === 'manual')
        ? 'SampTrek released a new batch. Put it on the project'
        : null);
    return what ? [{ r, what }] : [];
  });
}
