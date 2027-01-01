import type { AudienceCriteria, ReachView, SendPage } from '@s360/contracts';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const people = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'person' : 'people'}`;

/** What was sent for a project. Looks again every few seconds while a send is going. */
export const useSends = (projectId: string, enabled = true) =>
  useQuery({
    queryKey: ['sends', projectId],
    queryFn: () => api<SendPage>(`/projects/${projectId}/sends`),
    enabled,
    refetchInterval: (q) => (q.state.data?.sends[0]?.status === 'running' ? 4000 : 60_000),
  });

/** How many people of an audience can get the survey now. */
export const reachQuery = (projectId: string, cellId: string, criteria: AudienceCriteria) => {
  const { countries: _market, ...own } = criteria;
  return {
    queryKey: ['reach', projectId, cellId, own],
    queryFn: () =>
      api<ReachView>(`/projects/${projectId}/quotas/${cellId}/reach`, { method: 'POST', body: { criteria: own } }),
    retry: false,
    staleTime: 60_000,
  };
};

export const refreshSends = (qc: QueryClient) => {
  for (const k of [
    'sends',
    'reach',
    'execution',
    'invited',
    'project',
    'projects',
    'quotas',
    'quick-setup',
    'sample-requests',
  ])
    void qc.invalidateQueries({ queryKey: [k] });
};
