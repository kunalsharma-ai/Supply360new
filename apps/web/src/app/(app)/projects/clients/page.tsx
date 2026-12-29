import { Suspense } from 'react';
import { ClientView } from '@/components/projects/client-view';

export default function ClientPage() {
  return (
    <Suspense>
      <ClientView />
    </Suspense>
  );
}
