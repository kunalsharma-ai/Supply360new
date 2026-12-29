import { Suspense } from 'react';
import { SampleRequestsView } from '@/components/marketplace/sample-requests-view';

export default function Page() {
  return (
    <Suspense>
      <SampleRequestsView />
    </Suspense>
  );
}
