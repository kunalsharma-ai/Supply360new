import { ResultsView } from '@/components/fieldwork/results-view';

/** How the survey is going: completes, qualifying rate, survey length, forecast and every event. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="space-y-6">
      <ResultsView projectId={id} />
    </div>
  );
}
