import { QualityCard, Reconciliation, RewardsCard } from '@/components/fieldwork/closeout-views';

/** Flags to review, SampTrek's final word on each complete, and the points booked. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="space-y-6">
      <QualityCard
        projectId={id}
        below={
          <>
            <Reconciliation id={id} />
            <RewardsCard projectId={id} />
          </>
        }
      />
    </div>
  );
}
