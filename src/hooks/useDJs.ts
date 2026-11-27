import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { buildQueryString } from '@/lib/url';
import { toast } from 'sonner';
import { getApiErrorMessage } from '@/lib/apiErrors';

export interface DJFilters {
  search?: string;
  city?: string;
  community?: string;
  genre?: string;
  sortBy?: string;
  minFee?: number;
  maxFee?: number;
  page?: number;
  limit?: number;
}

export function useDJs(filters: DJFilters = {}) {
  const { search, city, community, genre, sortBy, minFee, maxFee, page = 1, limit = 12 } = filters;

  return useQuery({
    queryKey: ['djs', filters],
    queryFn: async ({ signal }) => {
      const qs = buildQueryString({ page, limit, search, city, community, genre, sortBy, minFee, maxFee });
      const res = await api.get(`/discover/djs${qs}`, { signal });
      const response = res.data;

      // Defensive: backend may return { success: false, error: '...' } on non-500 errors
      if (response && typeof response === 'object' && response.success === false) {
        throw new Error(response.error || 'Failed to fetch DJs');
      }

      // Normalize: backend returns { success: true, data: [...], meta: {...} }
      // We want to return { data: [...], meta: {...} }
      if (response && typeof response === 'object' && Array.isArray(response.data)) {
        return {
          data: response.data,
          meta: response.meta || { total: response.data.length, page, limit, totalPages: 1 },
        };
      }

      // If we got an unexpected shape, throw so error UI is shown
      throw new Error('Unexpected response format from DJ list endpoint');
    },
    retry: 2,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

export function useDJ(identifier: string | undefined) {
  return useQuery({
    queryKey: ['dj', identifier],
    queryFn: async ({ signal }) => {
      if (!identifier) return null;
      const res = await api.get(`/djs/${identifier}`, { signal });
      return res.data.data;
    },
    enabled: !!identifier,
    staleTime: 1000 * 60 * 2,
  });
}

export function useDJCities() {
  return useQuery({
    queryKey: ['djCities'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/djs/cities', { signal });
      return res.data.data || [];
    },
    staleTime: 1000 * 60 * 30, // 30 minutes
  });
}

export function useDJGenres() {
  return useQuery({
    queryKey: ['djGenres'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/djs/genres', { signal });
      return res.data.data || [];
    },
    staleTime: 1000 * 60 * 15, // 15 minutes
  });
}

export function useIsFollowingDj(djId: string | undefined) {
  return useQuery({
    queryKey: ['dj-follow-status', djId],
    queryFn: async ({ signal }) => {
      if (!djId) return { following: false };
      const res = await api.get(`/djs/${djId}/follow-status`, { signal });
      return res.data.data;
    },
    enabled: !!djId,
  });
}

export function useFollowDj(djId: string | undefined) {
  const queryClient = useQueryClient();

  const adjustFollowerCount = (delta: number) => {
    queryClient.setQueriesData({ queryKey: ['dj'] }, (old: any) => {
      if (!old || typeof old !== 'object') return old;
      if (old.id !== djId) return old;
      return {
        ...old,
        totalFollowers: Math.max(0, (old.totalFollowers ?? 0) + delta),
      };
    });
  };

  const follow = useMutation({
    mutationFn: async () => {
      if (!djId) throw new Error('No DJ ID');
      const res = await api.post(`/djs/${djId}/follow`);
      if (res.data?.success === false) {
        throw new Error(res.data.error || 'Failed to follow DJ');
      }
      return res.data.data;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['dj-follow-status', djId] });
      const previousStatus = queryClient.getQueryData<{ following: boolean }>(['dj-follow-status', djId]);
      queryClient.setQueryData(['dj-follow-status', djId], { following: true });
      adjustFollowerCount(1);
      return { previousStatus };
    },
    onError: (err, _variables, context) => {
      if (context?.previousStatus) {
        queryClient.setQueryData(['dj-follow-status', djId], context.previousStatus);
      } else {
        queryClient.setQueryData(['dj-follow-status', djId], { following: false });
      }
      adjustFollowerCount(-1);
      toast.error(getApiErrorMessage(err, 'Failed to follow DJ'));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['dj-follow-status', djId] });
      queryClient.invalidateQueries({ queryKey: ['dj'] });
      queryClient.invalidateQueries({ queryKey: ['following'] });
    },
  });

  const unfollow = useMutation({
    mutationFn: async () => {
      if (!djId) throw new Error('No DJ ID');
      const res = await api.delete(`/djs/${djId}/follow`);
      if (res.data?.success === false) {
        throw new Error(res.data.error || 'Failed to unfollow DJ');
      }
      return res.data.data;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['dj-follow-status', djId] });
      const previousStatus = queryClient.getQueryData<{ following: boolean }>(['dj-follow-status', djId]);
      queryClient.setQueryData(['dj-follow-status', djId], { following: false });
      adjustFollowerCount(-1);
      return { previousStatus };
    },
    onError: (err, _variables, context) => {
      if (context?.previousStatus) {
        queryClient.setQueryData(['dj-follow-status', djId], context.previousStatus);
      } else {
        queryClient.setQueryData(['dj-follow-status', djId], { following: true });
      }
      adjustFollowerCount(1);
      toast.error(getApiErrorMessage(err, 'Failed to unfollow DJ'));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['dj-follow-status', djId] });
      queryClient.invalidateQueries({ queryKey: ['dj'] });
      queryClient.invalidateQueries({ queryKey: ['following'] });
    },
  });

  return { follow, unfollow };
}

export function useHallOfFameDJs(limit = 6) {
  return useQuery({
    queryKey: ['hallOfFameDJs', limit],
    queryFn: async ({ signal }) => {
      const res = await api.get(`/djs/hall-of-fame?limit=${limit}`, { signal });
      return res.data.data || [];
    },
    staleTime: 1000 * 60 * 10,
  });
}

export interface HallOfFameLegend {
  id: string;
  name: string;
  era: string | null;
  status: 'living' | 'deceased' | 'unknown';
  story: string;
  contribution: string;
  quote: string | null;
  image: string | null;
  city: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export function useHallOfFameLegends() {
  return useQuery<{ data: HallOfFameLegend[] }>({
    queryKey: ['hallOfFameLegends'],
    queryFn: async () => {
      const res = await api.get('/hall-of-fame/legends');
      return res.data;
    },
  });
}
