import { Suspense } from 'react';
import { CentreView } from '@/components/projects/centre-view';

export default function ProjectsPage() {
  return (
    <Suspense>
      <CentreView />
    </Suspense>
  );
}
