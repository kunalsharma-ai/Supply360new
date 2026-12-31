import type { QuickPlan } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';

export const errMsg = (e: unknown) => (e instanceof ApiError ? (e.problem.detail ?? e.message) : 'Request failed');

export const usePlan = (projectId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: ['quick-setup', projectId],
    queryFn: () => api<QuickPlan>(`/projects/${projectId}/quick-setup`),
    enabled: enabled && !!projectId,
    retry: false,
    staleTime: 60_000,
  });
