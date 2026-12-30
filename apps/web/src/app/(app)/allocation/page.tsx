import { toProject } from '@/lib/to-project';

/** Part of the project's page now; old links and alerts still lead there. */
export default async function Page({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  toProject((await searchParams).project, 'audience');
}
