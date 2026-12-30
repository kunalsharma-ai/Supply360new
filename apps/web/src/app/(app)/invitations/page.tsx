import { toProject } from '@/lib/to-project';

/** Invitations are on the project's own page; old links and alerts still lead there. */
export default async function Page({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  toProject((await searchParams).project);
}
