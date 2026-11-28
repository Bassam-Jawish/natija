import { useQuery } from '@tanstack/react-query';
import type { BenchResult, CultureResult, MicroLists } from '@natija/contracts';
import { api } from '@/lib/api';

/** Query keys start with "micro" so the live event "micro.changed" refreshes them. */
export const microKeys = { lists: ['micro', 'lists'] as const };

export function useMicroLists() {
  return useQuery({ queryKey: microKeys.lists, queryFn: () => api.get<MicroLists>('/micro/lists'), staleTime: 5 * 60_000 });
}

type Kind = 'organisms' | 'antibiotics' | 'specimens';

export const microApi = {
  create: (kind: Kind, body: unknown) => api.post(`/micro/${kind}`, body),
  update: (kind: Kind, id: string, body: unknown) => api.put(`/micro/${kind}/${id}`, body),
  remove: (kind: Kind, id: string) => api.del(`/micro/${kind}/${id}`),
  saveCulture: (resultId: string, body: CultureResult) => api.put<BenchResult>(`/results/${resultId}/culture`, body),
};
