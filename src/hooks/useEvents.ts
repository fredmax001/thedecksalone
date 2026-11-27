import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { buildQueryString } from '@/lib/url';

export interface EventFilters {
  city?: string;
  type?: string;
  status?: string;
  isOpenSlot?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

export function useEvents(filters: EventFilters = {}) {
  const { city, type, status, isOpenSlot, search, page = 1, limit = 12 } = filters;

  return useQuery({
    queryKey: ['events', filters],
    queryFn: async ({ signal }) => {
      const qs = buildQueryString({ page, limit, city, type, status, isOpenSlot, search });
      const res = await api.get(`/events${qs}`, { signal });
      return res.data;
    },
    staleTime: 1000 * 60 * 2,
  });
}

export function useEventTypes() {
  return useQuery({
    queryKey: ['eventTypes'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/events/types', { signal });
      return res.data.data || [];
    },
    staleTime: 1000 * 60 * 60, // 1 hour
  });
}

export function useEvent(id: string | undefined) {
  return useQuery({
    queryKey: ['event', id],
    queryFn: async ({ signal }) => {
      if (!id) return null;
      const res = await api.get(`/events/${id}`, { signal });
      return res.data.data;
    },
    enabled: !!id,
    staleTime: 1000 * 60 * 2,
  });
}
