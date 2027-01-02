import type { PriceRequests } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useCan } from '../session';

/** What the workspace asked the Samp360 DIY team a price for. */
export function usePrices(wanted = true) {
  const may = useCan('projects.read');
  return useQuery({
    queryKey: ['prices'],
    queryFn: () => api<PriceRequests>('/prices'),
    enabled: may && wanted,
    refetchInterval: 60_000,
  });
}
