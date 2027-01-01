import { AllocationView } from '@/components/audience/allocation-view';
import { QuotasView } from '@/components/audience/quotas-view';

/** Who should answer each quota, and how its completes are shared. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="space-y-6">
      <QuotasView projectId={id} />
      <AllocationView projectId={id} />
    </div>
  );
}
