import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function useHomeData() {
  const featuredDJs = useQuery({
    queryKey: ['featuredDJs'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/djs?limit=6&sortBy=ranking', { signal });
      return res.data.data || [];
    },
  });

  const rankings = useQuery({
    queryKey: ['rankings', 'home'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/rankings?limit=10', { signal });
      return res.data.data || [];
    },
  });

  const mixCategories = useQuery({
    queryKey: ['mixCategories'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/mixes/categories', { signal });
      return res.data.data || [];
    },
  });

  const events = useQuery({
    queryKey: ['events', 'home'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/events?limit=8&status=upcoming', { signal });
      return res.data.data || [];
    },
  });

  const currentBattle = useQuery({
    queryKey: ['currentBattle'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/battles/current', { signal });
      return res.data.data || null;
    },
    enabled: false, // Deferred: not rendered on Home page
  });

  const homeAdBoard = useQuery({
    queryKey: ['homeAdBoard'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/campaigns/home-board', { signal });
      return res.data.data || { paidAds: [], events: [], djRankings: [], mixes: [] };
    },
    staleTime: 60_000, // refresh every minute
  });

  const platformStats = useQuery({
    queryKey: ['platformStats'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/campaigns/stats', { signal });
      return res.data.data || { totalDjs: 0, verifiedDjs: 0, totalMixes: 0, totalEvents: 0, citiesCount: 0 };
    },
    enabled: false, // Deferred: not rendered on Home page
    staleTime: 60_000,
  });

  const officialPlaylists = useQuery({
    queryKey: ['officialPlaylists', 'home'],
    queryFn: async ({ signal }) => {
      try {
        const [officialRes, smartRes] = await Promise.all([
          api.get('/official-playlists', { signal }).catch(() => ({ data: { data: [] } })),
          api.get('/smart-playlists', { signal }).catch(() => ({ data: { data: [] } })),
        ]);
        const official = officialRes.data?.data || [];
        const smart = smartRes.data?.data || [];
        const merged = [...official, ...smart];
        return merged
          .sort((a: any, b: any) => {
            if (Boolean(a.isFeatured) !== Boolean(b.isFeatured)) return a.isFeatured ? -1 : 1;
            if (Boolean(a.isSmart) !== Boolean(b.isSmart)) return a.isSmart ? -1 : 1;
            return 0;
          })
          .slice(0, 8);
      } catch {
        return [];
      }
    },
    staleTime: 1000 * 60 * 5,
  });

  const trendingMixes = useQuery({
    queryKey: ['trendingMixes', 'home'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/mixes/trending?limit=10', { signal });
      return res.data.data || [];
    },
    staleTime: 60_000,
  });

  return {
    featuredDJs,
    rankings,
    mixCategories,
    events,
    currentBattle,
    homeAdBoard,
    platformStats,
    officialPlaylists,
    trendingMixes,
    isLoading:
      featuredDJs.isLoading ||
      rankings.isLoading ||
      mixCategories.isLoading ||
      events.isLoading ||
      homeAdBoard.isLoading ||
      officialPlaylists.isLoading,
  };
}
