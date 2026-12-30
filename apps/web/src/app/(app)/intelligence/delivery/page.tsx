import { DeliveryView } from '@/components/intelligence/delivery-view';
import { toProject } from '@/lib/to-project';

/** All projects together. For one project this is a tab of its own page. */
export default async function Page({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  const { project } = await searchParams;
  if (project) toProject(project, 'results');
  return <DeliveryView />;
}
