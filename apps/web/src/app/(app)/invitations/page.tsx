import { redirect } from 'next/navigation';

/** Invitations are on the project's own page now; old links and alerts still lead there. */
export default async function Page({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  const { project } = await searchParams;
  redirect(typeof project === 'string' && project ? `/projects/${encodeURIComponent(project)}` : '/projects');
}
