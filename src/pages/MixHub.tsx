import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Play,
  Pause,
  Heart,
  Grid2X2,
  List,
  LayoutList,
  Loader2,
  Shuffle,
  Radio,
  Download,
  Lock,
  Clock,
  Flame,
  Check,
  ChevronDown,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import api, { downloadMixFile, getMediaUrl } from '@/lib/api';
import { type MixTrack } from '@/stores/playerStore';
import { useMixes, useTrendingMixes, useLikeMix, useMixLike, useMixGenres, type GenreWithCount } from '@/hooks/useMixes';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useAuthStore } from '@/stores/authStore';
import { usePlayerStore } from '@/stores/playerStore';
import { GENRES } from '@/constants/genres';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/formatting';
import { computeGenreRanks } from '@/utils/mixRanking';
import ReachListenersModal from '@/components/ReachListenersModal';
import DjSupportModal from '@/components/DjSupportModal';
import MixDownloadModal from '@/components/MixDownloadModal';
import EmbedMixModal from '@/components/EmbedMixModal';
import { getMixUrl } from '@/lib/slug';
import MixFeedRow from '@/components/feed/MixFeedRow';
import { toast } from 'sonner';
import { getApiErrorMessage } from '@/lib/apiErrors';
import { FeedSectionSkeleton } from '@/components/ui/page-skeletons';
import { useDelayedLoading } from '@/hooks/use-delayed-loading';
import SEOHead from '@/components/SEOHead';
import { VerifiedBadge } from '@/components/VerifiedBadge';

/* ──────────────────────── Helpers ──────────────────────── */
function formatDuration(seconds: number): string {
  if (!seconds) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

async function triggerMixDownload(mix: { id: string; title: string; audioUrl?: string }) {
  toast.info(`Preparing download for "${mix.title}"...`);
  const res = await api.post(`/mixes/${mix.id}/download`);
  const downloadEndpoint = res.data.downloadUrl || `/api/mixes/${mix.id}/download-file`;
  await downloadMixFile(downloadEndpoint, mix.audioUrl, `${mix.title}.mp3`);
  toast.success(`Download started! Enjoy the mix.`);
}

function toMixTrack(mix: any): MixTrack {
  return {
    id: mix.id,
    title: mix.title,
    dj: mix.dj?.stageName || (typeof mix.dj === 'string' ? mix.dj : '') || mix.djName || mix.dj?.user?.username || mix.dj?.user?.name || (mix.dj as any)?.stage_name || 'DJ Fredmax',
    djId: mix.dj?.id || mix.djId,
    djAvatar: mix.dj?.avatar,
    djUsername: mix.dj?.user?.username || mix.dj?.username,
    duration: mix.duration || 0,
    cover: getMediaUrl(mix.coverImage || mix.dj?.avatar, 400) || '/mix-placeholder.jpg',
    genre: mix.genre || mix.category || 'Mix',
    audioUrl: mix.audioUrl,
    audioSource: mix.audioSource,
    originalUrl: mix.originalUrl,
    plays: mix.plays || 0,
    downloads: mix.downloads || 0,
    likes: mix.likes || mix._count?.mixLikes || 0,
    reups: mix._count?.reups || 0,
    djTier: mix.dj?.subscriptionTier || 'free',
    djVerified: !!mix.dj?.verified,
    isExclusive: mix.isExclusive || false,
    promotedUntil: mix.promotedUntil,
    createdAt: mix.createdAt,
  } as MixTrack;
}

/* ──────────────────────── Animated Wave Equalizer (Deck Gold) ──────────────────────── */
function PlayingWaveIndicator() {
  return (
    <div className="flex items-end gap-[3px] h-3.5">
      <motion.div
        className="w-[2.5px] bg-[#f4e059] rounded-full"
        animate={{ height: ['4px', '14px', '6px', '12px', '4px'] }}
        transition={{ duration: 0.8, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="w-[2.5px] bg-[#f4e059] rounded-full"
        animate={{ height: ['12px', '4px', '14px', '6px', '12px'] }}
        transition={{ duration: 0.7, repeat: Infinity, ease: 'easeInOut', delay: 0.15 }}
      />
      <motion.div
        className="w-[2.5px] bg-[#f4e059] rounded-full"
        animate={{ height: ['6px', '14px', '4px', '10px', '6px'] }}
        transition={{ duration: 0.85, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
      />
    </div>
  );
}

/* ────────────────────────  2. SPOTIFY / AUDIOMACK GRID CARD ──────────────────────── */
function MixGridCard({
  mix,
  rank,
  onPlay,
  isCurrent,
  isPlaying,
  onOpenSubscribe,
}: {
  mix: MixTrack;
  rank?: number;
  onPlay: (mix: MixTrack) => void;
  isCurrent?: boolean;
  isPlaying?: boolean;
  onOpenSubscribe: (mix: MixTrack) => void;
}) {
  const { data: likeState } = useMixLike(mix.id, mix.likes || 0);
  const liked = likeState?.liked ?? false;
  const { mutate: likeMix, isPending: isLikePending } = useLikeMix();
  const { isAuthenticated } = useAuthStore();

  const handleLike = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthenticated) {
      toast.info('Sign in to like mixes');
      return;
    }
    if (isLikePending) return;
    likeMix(mix.id);
  }, [mix.id, isAuthenticated, isLikePending, likeMix]);

  const handleCardPlay = () => {
    if (mix.isExclusive) {
      onOpenSubscribe(mix);
      return;
    }
    onPlay(mix);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4 }}
      transition={{ duration: 0.2 }}
      className="group relative rounded-2xl bg-[#101010] border border-white/[0.06] hover:border-[#f4e059]/40 hover:bg-[#141414] transition-all p-3 sm:p-3.5 flex flex-col justify-between"
    >
      <div className="space-y-3">
        {/* Cover Art + Floating Play Button */}
        <div className="relative aspect-square rounded-xl overflow-hidden bg-[#050505]">
          <img
            src={mix.cover}
            alt={mix.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-60 group-hover:opacity-80 transition-opacity" />

          {/* Rank Badge */}
          {rank && rank <= 10 && (
            <div className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-black/85 text-[#f4e059] border border-[#f4e059]/40 text-[0.625rem] font-black tracking-wider shadow-lg z-10">
              #{rank}
            </div>
          )}

          {/* Exclusive VIP Lock */}
          {mix.isExclusive && (
            <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-[#f4e059] text-black text-[0.5625rem] font-extrabold tracking-wider shadow">
              VIP ONLY
            </div>
          )}

          {/* Spotify Style Floating Play Button */}
          <button
            onClick={handleCardPlay}
            aria-label={isCurrent && isPlaying ? 'Pause mix' : 'Play mix'}
            className={cn(
              'absolute bottom-3 right-3 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#f4e059] text-black flex items-center justify-center shadow-2xl transition-all duration-300 z-10 hover:scale-110 active:scale-95',
              isCurrent && isPlaying ? 'opacity-100 scale-100' : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
            )}
          >
            {isCurrent && isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>

          {/* Playing wave overlay */}
          {isCurrent && isPlaying && (
            <div className="absolute bottom-3 left-3 px-2 py-1 rounded-md bg-black/80 backdrop-blur-md flex items-center gap-1.5 z-10">
              <PlayingWaveIndicator />
              <span className="text-[0.625rem] font-bold text-[#f4e059] uppercase tracking-wider">Playing</span>
            </div>
          )}
        </div>

        {/* Title & DJ */}
        <div className="space-y-1">
          <Link to={getMixUrl(mix as any)}>
            <h4 className="font-display text-sm font-bold text-text-primary uppercase tracking-tight truncate hover:text-[#f4e059] transition-colors">
              {mix.title}
            </h4>
          </Link>
          <p className="text-xs text-text-secondary truncate flex items-center gap-1">
            <Link
              to={`/dj/${mix.djUsername || mix.djId || mix.dj}`}
              onClick={(e) => e.stopPropagation()}
              className="hover:text-[#f4e059] hover:underline transition-colors"
            >
              {mix.dj}
            </Link>
            {mix.djTier === 'legend' && (
              <span className="text-[0.5625rem] px-1 py-0.2 rounded bg-[#f4e059]/15 text-[#f4e059] font-bold border border-[#f4e059]/30">PRO+</span>
            )}
          </p>
        </div>
      </div>

      {/* Metadata & Actions Footer */}
      <div className="pt-3 mt-3 border-t border-white/[0.04] flex items-center justify-between text-xs">
        <div className="flex items-center gap-2 text-[0.625rem] text-text-muted font-mono">
          <span>{formatCompactNumber(mix.plays || 0)} plays</span>
          <span>•</span>
          <span className="flex items-center gap-0.5">
            <Clock className="w-3 h-3 text-text-muted" />
            {formatDuration(mix.duration)}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={handleLike}
            className="p-1.5 rounded-full hover:bg-white/[0.08] transition-colors"
            title="Like mix"
          >
            <Heart className={cn('w-3.5 h-3.5', liked ? 'text-red-500 fill-red-500' : 'text-text-muted')} />
          </button>
        </div>
      </div>
    </motion.div>
  );
}

/* ────────────────────────  3. APPLE MUSIC & MOBILE COMPACT TRACKLIST ROW ──────────────────────── */
function MixTracklistRow({
  mix,
  onPlay,
  isCurrent,
  isPlaying,
  onOpenSubscribe,
}: {
  mix: MixTrack;
  onPlay: (mix: MixTrack) => void;
  isCurrent?: boolean;
  isPlaying?: boolean;
  onOpenSubscribe: (mix: MixTrack) => void;
}) {
  const { data: likeState } = useMixLike(mix.id, mix.likes || 0);
  const liked = likeState?.liked ?? false;
  const { mutate: likeMix, isPending: isLikePending } = useLikeMix();
  const { isAuthenticated } = useAuthStore();

  const handleLike = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthenticated) {
      toast.info('Sign in to like mixes');
      return;
    }
    if (isLikePending) return;
    likeMix(mix.id);
  }, [mix.id, isAuthenticated, isLikePending, likeMix]);

  const handleRowClick = () => {
    if (mix.isExclusive) {
      onOpenSubscribe(mix);
      return;
    }
    onPlay(mix);
  };

  const playing = !!isCurrent && !!isPlaying;
  const djVerified = !!(mix as any).djVerified;

  return (
    <div
      onClick={handleRowClick}
      className={cn(
        'group flex items-center gap-3.5 p-3 rounded-2xl transition-all cursor-pointer border',
        isCurrent
          ? 'bg-gold/[0.07] border-gold/40'
          : 'bg-[#0d0d0d] hover:bg-[#141414] border-white/[0.08] hover:border-white/[0.14]'
      )}
    >
      {/* Artwork */}
      <div className="relative w-[72px] h-[72px] rounded-xl overflow-hidden shrink-0 bg-black">
        <img src={mix.cover} alt={mix.title} className="w-full h-full object-cover" loading="lazy" />
        {mix.isExclusive && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <Lock className="w-4 h-4 text-gold" />
          </div>
        )}
      </div>

      {/* Title, DJ, meta */}
      <div className="min-w-0 flex-1">
        <Link
          to={getMixUrl(mix as any)}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'text-[0.9375rem] leading-tight font-extrabold line-clamp-2 transition-colors',
            isCurrent ? 'text-gold' : 'text-white hover:text-gold'
          )}
        >
          {mix.title}
        </Link>
        <p className="text-[0.75rem] text-text-secondary truncate mt-1 flex items-center gap-1">
          <Link
            to={`/dj/${mix.djUsername || mix.djId || mix.dj}`}
            onClick={(e) => e.stopPropagation()}
            className="hover:text-gold transition-colors truncate"
          >
            {mix.dj}
          </Link>
          {djVerified && <VerifiedBadge dj={{ verified: true, subscriptionTier: mix.djTier }} size={13} />}
          <span className="text-text-muted shrink-0">
            {isCurrent && isPlaying ? '' : `· ${formatCompactNumber(mix.plays || 0)} plays`}
          </span>
        </p>
        <div className="mt-1.5 flex items-center gap-2 min-w-0 font-mono text-[0.625rem]">
          <span className="font-bold uppercase tracking-wide text-gold truncate max-w-[110px]">{mix.genre}</span>
          <span className="text-text-muted shrink-0">{formatDuration(mix.duration)}</span>
          {playing && <PlayingWaveIndicator />}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
        <button onClick={handleLike} aria-label="Like mix" className="p-1.5 rounded-full hover:bg-white/[0.08] transition-colors">
          <Heart className={cn('w-[18px] h-[18px]', liked ? 'text-red-500 fill-red-500' : 'text-text-muted')} />
        </button>
        <button
          onClick={handleRowClick}
          aria-label={playing ? 'Pause mix' : 'Play mix'}
          className="w-9 h-9 rounded-full bg-gold text-black flex items-center justify-center active:scale-95 transition-transform"
        >
          {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>
      </div>
    </div>
  );
}

const SORT_OPTIONS: Array<{ value: string; label: string; icon?: React.ComponentType<{ className?: string }> }> = [
  { value: 'newest', label: 'Newest Uploads' },
  { value: 'plays', label: 'Most Streamed', icon: Flame },
  { value: 'downloads', label: 'Most Downloaded', icon: Download },
  { value: 'likes', label: 'Most Liked', icon: Heart },
];

/* ═══════════════════════════ MAIN MIX HUB PAGE ═══════════════════════════ */
export default function MixHub() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const play = usePlayerStore((s) => s.play);
  const pause = usePlayerStore((s) => s.pause);
  const setQueue = usePlayerStore((s) => s.setQueue);

  const [searchParams, setSearchParams] = useSearchParams();

  const initialGenre = useMemo(() => {
    const rawParam = searchParams.get('genre') || searchParams.get('category');
    if (!rawParam) return 'all';
    const normalized = rawParam.replace(/-/g, ' ').toLowerCase();
    return GENRES.find((g) => g.toLowerCase() === normalized) || rawParam;
  }, [searchParams]);

  const [activeGenre, setActiveGenre] = useState(initialGenre);
  const [sortBy, setSortBy] = useState(searchParams.get('sortBy') || 'newest');
  const [viewMode, setViewMode] = useState<'waveform' | 'grid' | 'list'>(
    (searchParams.get('view') as 'waveform' | 'grid' | 'list') || 'list'
  );
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 300);

  // Accumulate loaded pages for true "Load More" behavior
  const [allMixes, setAllMixes] = useState<MixTrack[]>([]);

  // Modals state
  const [promoteModalMix, setPromoteModalMix] = useState<MixTrack | null>(null);
  const [supportModalDj, setSupportModalDj] = useState<any | null>(null);
  const [embedModalMix, setEmbedModalMix] = useState<MixTrack | null>(null);
  const [downloadModalData, setDownloadModalData] = useState<{ mix: any; mode: 'auth' | 'subscribe' | 'repost' | 'follow' } | null>(null);

  // Sync incoming searchParams when navigating via Links (e.g. /mixes?genre=Afrobeats)
  useEffect(() => {
    const rawParam = searchParams.get('genre') || searchParams.get('category');
    if (rawParam) {
      const normalized = rawParam.replace(/-/g, ' ').toLowerCase();
      const matched = GENRES.find((g) => g.toLowerCase() === normalized) || rawParam;
      if (matched !== activeGenre) {
        setActiveGenre(matched);
        setPage(1);
      }
    }
    const incomingSearch = searchParams.get('search') || '';
    if (incomingSearch !== searchQuery) {
      setSearchQuery(incomingSearch);
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset pagination when debounced search or sort changes
  useEffect(() => {
    setPage(1);
  }, [debouncedSearchQuery, sortBy]);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (activeGenre === 'all') {
      next.delete('genre');
      next.delete('category');
    } else {
      next.set('genre', activeGenre);
    }
    if (debouncedSearchQuery) {
      next.set('search', debouncedSearchQuery);
    } else {
      next.delete('search');
    }
    if (sortBy && sortBy !== 'newest') {
      next.set('sortBy', sortBy);
    } else {
      next.delete('sortBy');
    }
    setSearchParams(next, { replace: true });
  }, [activeGenre, debouncedSearchQuery, sortBy]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: genres = [] } = useMixGenres();
  const { data: trendingData = [] } = useTrendingMixes(
    10,
    activeGenre !== 'all' ? activeGenre : undefined
  );

  const { data: latestData, isLoading: latestLoading, isFetching: latestFetching, refetch: refetchLatest } = useMixes({
    genre: activeGenre !== 'all' ? activeGenre : undefined,
    search: debouncedSearchQuery || undefined,
    sortBy,
    page,
    limit: 16,
  });

  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const hasMorePages = (latestData?.meta?.totalPages || 0) > page;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMorePages && !latestFetching) {
          setPage((p) => p + 1);
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMorePages, latestFetching]);

  const trending = useMemo(() => (trendingData || []).map(toMixTrack), [trendingData]);

  // Accumulate paginated mixes so "Load More" appends instead of replacing
  useEffect(() => {
    if (!latestData?.data) return;
    const pageMixes: MixTrack[] = (latestData.data || []).map(toMixTrack);
    if (page === 1) {
      setAllMixes(pageMixes);
    } else {
      setAllMixes((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const newMixes = pageMixes.filter((m) => !existingIds.has(m.id));
        return [...prev, ...newMixes];
      });
    }
  }, [latestData, page]);

  const sortedLatest = useMemo(() => {
    const list = [...allMixes];
    if (sortBy === 'plays') return list.sort((a, b) => (b.plays || 0) - (a.plays || 0));
    if (sortBy === 'downloads') return list.sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
    if (sortBy === 'likes') return list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    // For "newest", preserve the API order: promoted mixes first, then createdAt desc
    return list;
  }, [allMixes, sortBy]);

  const allMixesForRank = useMemo(() => {
    const combined = [...trending, ...sortedLatest];
    return combined.filter((m, idx, arr) => arr.findIndex((x) => x.id === m.id) === idx);
  }, [trending, sortedLatest]);

  const genreRanks = useMemo(() => computeGenreRanks(allMixesForRank), [allMixesForRank]);

  // Handle Play
  const handlePlay = useCallback(
    (mix: MixTrack) => {
      if (currentTrack?.id === mix.id) {
        if (isPlaying) pause();
        else play();
        return;
      }
      const allVisible = [...trending, ...sortedLatest];
      const uniqueQueue = allVisible.filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i);
      setQueue(uniqueQueue);
      play(mix);
    },
    [currentTrack, isPlaying, trending, sortedLatest, play, pause, setQueue]
  );

  // Handle Shuffle Play
  const handleShufflePlay = useCallback(() => {
    const allVisible = [...trending, ...sortedLatest];
    if (allVisible.length === 0) return;
    const shuffled = [...allVisible].sort(() => Math.random() - 0.5);
    setQueue(shuffled);
    play(shuffled[0]);
  }, [trending, sortedLatest, setQueue, play]);

  const featuredMix = trending[0] || allMixes[0];

  const showSkeleton = useDelayedLoading(latestLoading && page === 1);

  return (
    <div className="min-h-[100dvh] bg-bg-page pb-32">
      <SEOHead
        title="Sets"
        description="Stream and download high quality Sierra Leonean DJ sets, Afrobeats, Amapiano, Dancehall, and Salone club mixes."
      />

      {/* ════════ Page Header Banner ════════ */}
      <section className="border-b border-dark-gray bg-black pt-4 pb-2">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <h1 className="font-display text-2xl sm:text-4xl font-black tracking-tight text-white">
              Sets
            </h1>
            <div className="flex items-center gap-2">
              {featuredMix && (
                <button
                  onClick={() => handlePlay(featuredMix)}
                  className="inline-flex items-center justify-center gap-2 w-10 h-10 sm:w-auto sm:h-auto sm:px-4 sm:py-2 rounded-full bg-gold text-black font-bold text-xs uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all shadow-md shadow-gold/20"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden sm:inline">Play Spotlight</span>
                </button>
              )}
              <button
                onClick={handleShufflePlay}
                className="inline-flex items-center justify-center gap-2 w-10 h-10 sm:w-auto sm:h-auto sm:px-3.5 sm:py-2 rounded-full bg-[#111111] hover:bg-[#1B1B1B] border border-white/10 text-xs font-bold text-white transition-all"
              >
                <Shuffle className="w-3.5 h-3.5 text-gold" />
                <span className="hidden sm:inline">Shuffle</span>
              </button>
            </div>
          </div>

          {/* Top Navigation Strip (Music | Sets | DJs | Playlists) */}
          <div className="flex items-center gap-6 border-b border-white/10 -mb-2">
            {[
              { label: 'Music', to: '/playlists', active: false },
              { label: 'Sets', to: '/mixes', active: true },
              { label: 'DJs', to: '/discover', active: false },
              { label: 'Playlists', to: '/playlists', active: false },
            ].map((tab) => (
              <Link
                key={tab.label}
                to={tab.to}
                className={cn(
                  'pb-2.5 text-sm font-bold border-b-2 transition-colors',
                  tab.active
                    ? 'border-gold text-gold'
                    : 'border-transparent text-text-muted hover:text-white'
                )}
              >
                {tab.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ─── ️ GENRE CAPSULES & CONTROLS BAR ─── */}
      <section className="sticky sticky-below-header z-20 bg-black/95 backdrop-blur-xl border-b border-dark-gray mb-8 py-3">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Genre Capsules Bar */}
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide py-1">
              <button
                onClick={() => {
                  setActiveGenre('all');
                  setPage(1);
                }}
                className={cn(
                  'btn-press-subtle px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all',
                  activeGenre === 'all'
                    ? 'bg-[#f4e059] text-black shadow-md shadow-[#f4e059]/20'
                    : 'bg-white/[0.04] text-text-secondary hover:text-white hover:bg-white/[0.08] border border-white/[0.06]'
                )}
              >
                All genres
              </button>

              {genres.map((g: GenreWithCount) => (
                <button
                  key={g.name}
                  onClick={() => {
                    setActiveGenre(g.name);
                    setPage(1);
                  }}
                  className={cn(
                    'btn-press-subtle px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5',
                    activeGenre === g.name
                      ? 'bg-[#f4e059] text-black shadow-md shadow-[#f4e059]/20'
                      : 'bg-white/[0.04] text-text-secondary hover:text-white hover:bg-white/[0.08] border border-white/[0.06]'
                  )}
                >
                  <span>{g.name}</span>
                  <span
                    className={cn(
                      'text-[0.625rem] font-mono',
                      activeGenre === g.name ? 'text-black/80' : 'text-text-muted'
                    )}
                  >
                    {g.count}
                  </span>
                </button>
              ))}
            </div>

            {/* View Toggle & Sort Options */}
            <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
              {/* Mobile segmented sort */}
              <div className="md:hidden grid grid-cols-3 w-full rounded-xl bg-white/[0.04] border border-white/[0.08] p-1">
                {([['newest', 'Newest'], ['plays', 'Most played'], ['likes', 'Most liked']] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setSortBy(val);
                      setPage(1);
                    }}
                    className={cn(
                      'py-2 rounded-lg text-xs font-bold transition-all',
                      sortBy === val ? 'bg-white/[0.08] text-gold' : 'text-text-secondary'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="hidden md:flex btn-press-subtle h-9 px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.08] hover:border-[#f4e059]/50 text-xs font-bold text-text-primary flex items-center gap-2 transition-all cursor-pointer shadow-sm"
                    aria-label="Sort mixes"
                  >
                    {(() => {
                      const current = SORT_OPTIONS.find((s) => s.value === sortBy) || SORT_OPTIONS[0];
                      const Icon = current.icon;
                      return (
                        <>
                          {Icon && <Icon className="w-3.5 h-3.5 text-[#f4e059]" />}
                          <span>{current.label}</span>
                          <ChevronDown className="w-3.5 h-3.5 text-text-muted ml-0.5" />
                        </>
                      );
                    })()}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="bg-[#121212] border-white/10 w-52 max-w-[calc(100vw-1.5rem)] shadow-2xl z-[160] p-1.5 rounded-2xl">
                  {SORT_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const isSelected = sortBy === opt.value;
                    return (
                      <DropdownMenuItem
                        key={opt.value}
                        onClick={() => {
                          setSortBy(opt.value);
                          setPage(1);
                        }}
                        className={cn(
                          'flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors',
                          isSelected
                            ? 'bg-[#f4e059]/15 text-[#f4e059]'
                            : 'text-text-secondary hover:text-white hover:bg-white/[0.06]'
                        )}
                      >
                        <div className="flex items-center gap-2.5">
                          {Icon && <Icon className={cn('w-4 h-4', isSelected ? 'text-[#f4e059]' : 'text-text-muted')} />}
                          <span>{opt.label}</span>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-[#f4e059]" />}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>

              {/* 3-Way Layout Switcher (Waveform Cards | Grid | Tracklist) */}
              <div className="hidden md:flex rounded-xl bg-white/[0.04] border border-white/[0.08] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('waveform')}
                  className={cn(
                    'btn-press-subtle px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5',
                    viewMode === 'waveform' ? 'bg-[#f4e059] text-black shadow' : 'text-text-muted hover:text-white'
                  )}
                  title="Full Waveform Cards"
                >
                  <LayoutList className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cards</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={cn(
                    'btn-press-subtle px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5',
                    viewMode === 'grid' ? 'bg-[#f4e059] text-black shadow' : 'text-text-muted hover:text-white'
                  )}
                  title="Grid Cards"
                >
                  <Grid2X2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Grid</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={cn(
                    'btn-press-subtle px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5',
                    viewMode === 'list' ? 'bg-[#f4e059] text-black shadow' : 'text-text-muted hover:text-white'
                  )}
                  title="Compact Tracklist"
                >
                  <List className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">List</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ───  ALL RELEASES / SETS LIST ─── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-white">
              {activeGenre !== 'all' ? `${activeGenre} Sets` : 'Popular Sets'}
            </h2>
          </div>

          {activeGenre !== 'all' && (
            <button
              onClick={() => {
                setActiveGenre('all');
                setPage(1);
              }}
              className="text-xs text-[#f4e059] hover:underline font-bold"
            >
              Reset to All Genres
            </button>
          )}
        </div>

        {/* Loading Skeleton */}
        {latestLoading && page === 1 ? (
          showSkeleton ? <FeedSectionSkeleton /> : null
        ) : viewMode === 'waveform' ? (
          /* 1. Full Waveform Cards (Unified with Feed layout) */
          <div className="space-y-3.5">
            {sortedLatest.map((mix: MixTrack, i: number) => {
              const rank = (page - 1) * 16 + (i + 1);

              return (
                <MixFeedRow
                  key={mix.id}
                  mix={mix as any}
                  index={i}
                  rank={rank}
                  variant="waveform"
                  onOpenPromote={(m) => setPromoteModalMix(m as any)}
                  onOpenEmbed={(m) => setEmbedModalMix(m as any)}
                  onOpenDjSupport={(m) =>
                    setSupportModalDj({
                      id: (m as any).djId || m.id,
                      stageName: (m as any).dj || m.title,
                      avatar: (m as any).djAvatar || (m as any).cover,
                    })
                  }
                />
              );
            })}
          </div>
        ) : viewMode === 'grid' ? (
          /* 2. Grid Cards (6-Column Grid) */
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 sm:gap-5">
            {sortedLatest.map((mix: MixTrack, i: number) => {
              const rank = genreRanks[mix.id] || (page - 1) * 16 + (i + 1);
              return (
                <MixGridCard
                  key={mix.id}
                  mix={mix}
                  rank={rank}
                  onPlay={handlePlay}
                  isCurrent={currentTrack?.id === mix.id}
                  isPlaying={isPlaying}
                  onOpenSubscribe={(m) =>
                    setSupportModalDj({
                      id: m.djId,
                      stageName: m.dj,
                      avatar: m.djAvatar || m.cover,
                    })
                  }
                />
              );
            })}
          </div>
        ) : (
          /* 3. Compact List / Tracklist Table (Apple Music & Mobile List) */
          <div className="space-y-2">
            {sortedLatest.map((mix: MixTrack) => (
              <MixTracklistRow
                key={mix.id}
                mix={mix}
                onPlay={handlePlay}
                isCurrent={currentTrack?.id === mix.id}
                isPlaying={isPlaying}
                onOpenSubscribe={(m) =>
                  setSupportModalDj({
                    id: m.djId,
                    stageName: m.dj,
                    avatar: m.djAvatar || m.cover,
                  })
                }
              />
            ))}
          </div>
        )}

        {/* Empty State */}
        {sortedLatest.length === 0 && !latestLoading && (
          <div className="rounded-3xl border border-white/[0.06] bg-[#101010] p-12 text-center max-w-lg mx-auto my-8">
            <Radio className="w-12 h-12 text-[#f4e059] mx-auto mb-3 opacity-60" />
            <h3 className="text-base font-bold text-white uppercase">No mixes found</h3>
            <p className="text-xs text-text-muted mt-1">
              {activeGenre !== 'all' ? `No ${activeGenre} mixes found yet.` : 'No mixes found for this filter.'}
            </p>
          </div>
        )}

        {/* Infinite Scroll Sentinel */}
        <div ref={loadMoreRef} className="flex justify-center py-8">
          {latestFetching && page > 1 && (
            <div className="inline-flex items-center gap-2 text-xs font-medium text-text-muted">
              <Loader2 className="w-4 h-4 animate-spin text-gold" />
              <span>Loading more sets...</span>
            </div>
          )}
        </div>
      </section>

      {/* ───  PROMOTION MODAL (PRO & PRO+ FEATURE) ─── */}
      {promoteModalMix && (
        <ReachListenersModal
          isOpen={!!promoteModalMix}
          onClose={() => setPromoteModalMix(null)}
          mix={promoteModalMix}
          onPromoted={() => {
            refetchLatest();
          }}
        />
      )}

      {/* ───  DJ FAN SUBSCRIBE MODAL (EXCLUSIVE MIXES) ─── */}
      {supportModalDj && (
        <DjSupportModal
          isOpen={!!supportModalDj}
          onClose={() => setSupportModalDj(null)}
          dj={supportModalDj}
          onSuccess={() => {
            refetchLatest();
          }}
        />
      )}

      {/* ─── </> EMBED CODE MODAL ─── */}
      {embedModalMix && (
        <EmbedMixModal
          isOpen={!!embedModalMix}
          onClose={() => setEmbedModalMix(null)}
          mix={embedModalMix}
        />
      )}

      {/* ───  MIX DOWNLOAD MODAL (AUTH & SUBSCRIBE) ─── */}
      <MixDownloadModal
        isOpen={!!downloadModalData}
        onClose={() => setDownloadModalData(null)}
        mode={downloadModalData?.mode || 'auth'}
        mix={
          downloadModalData?.mix
            ? {
                id: downloadModalData.mix.id,
                title: downloadModalData.mix.title,
                djName: downloadModalData.mix.dj,
                dj: {
                  id: downloadModalData.mix.djId,
                  stageName: downloadModalData.mix.dj,
                  avatar: downloadModalData.mix.djAvatar || downloadModalData.mix.cover,
                },
              }
            : null
        }
        onOpenDjSupport={(dj) => setSupportModalDj(dj)}
        onActionComplete={() => {
          if (downloadModalData?.mix) {
            triggerMixDownload(downloadModalData.mix).catch((err: any) => {
              if (err.response?.status !== 403) {
                toast.error('Download failed', { description: getApiErrorMessage(err, 'Please try again.') });
              }
            });
          }
        }}
      />
    </div>
  );
}
