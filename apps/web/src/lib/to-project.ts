import { redirect } from 'next/navigation';

/** Sends an old per-project address (`/quotas?project=…`) to that project's page or tab. */
export function toProject(project: string | string[] | undefined, tab?: 'audience' | 'results' | 'quality'): never {
  redirect(
    typeof project === 'string' && project
      ? `/projects/${encodeURIComponent(project)}${tab ? `/${tab}` : ''}`
      : '/projects',
  );
}
