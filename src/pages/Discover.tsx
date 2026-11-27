import React, { useMemo, useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Play,
  Users,
  Music2,
  Star,
  MapPin,
  ChevronRight,
  RefreshCw,
  AlertCircle,
  Disc3,
  Loader2,
} from 'lucide-react';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import SEOHead from '@/components/SEOHead';
import SearchModal from '@/components/SearchModal';
import { Search as SearchIcon, ArrowUpRight } from 'lucide-react';
import { useDJs } from '@/hooks/useDJs';
import { useMixes, useTrendingMixes } from '@/hooks/useMixes';
import { useRecommendedDjs } from '@/hooks/useRecommendations';
import { usePlayerStore, type MixTrack } from '@/stores/playerStore';
import { imageFallback, getAvatarImageUrl, stripEmojis } from '@/lib/utils';
import { getMediaUrl } from '@/lib/api';
import { formatCurrency } from '@/lib/formatting';
import { FeedSectionSkeleton } from '@/components/ui/page-skeletons';
import { useDelayedLoading } from '@/hooks/use-delayed-loading';
import { useLocationStore } from '@/stores/locationStore';

/* ─────────────────── Helpers ─────────────────── */

function formatNumber(n: number | string | null | undefined): string {
  const num = typeof n === 'number' ? n : parseFloat(String(n || 0)) || 0;
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return num.toLocaleString();
}

function formatPrice(dj: any): string {
  if (!dj) return 'Contact for Rates';
  const min = typeof dj.bookingFeeMin === 'number' ? dj.bookingFeeMin : parseFloat(dj.bookingFeeMin) || 0;
  const max = typeof dj.bookingFeeMax === 'number' ? dj.bookingFeeMax : parseFloat(dj.bookingFeeMax) || 0;
  if (max && max > min) {
    return `${formatCurrency(min)} - ${formatCurrency(max)}`;
  }
  if (min > 0) {
    return `${formatCurrency(min)}+`;
  }
  return 'Contact for Rates';
}

function toMixTrack(m: any): MixTrack {
  if (!m) {
    return {
      id: '',
      title: 'Mix',
      dj: 'DJ',
      duration: 0,
      cover: '',
      genre: '',
      plays: 0,
      audioUrl: '',
    };
  }
  return {
    id: m.id || '',
    title: stripEmojis(m.title) || 'Mix',
    dj: stripEmojis(m.dj?.stageName || m.dj) || 'DJ',
    duration: typeof m.duration === 'number' ? m.duration : parseInt(m.duration) || 0,
    cover: getMediaUrl(m.coverImage || m.cover, 400) || '',
    genre: m.genre || '',
    plays: typeof m.plays === 'number' ? m.plays : parseInt(m.plays) || 0,
    audioUrl: getMediaUrl(m.audioUrl) || '',
    djAvatar: m.dj?.avatar,
    djUsername: m.dj?.username,
  };
}

/* ─────────────────── Section Header ─────────────────── */

const EXPLORE_CATEGORIES = [
  {
    name: 'Afrobeats',
    subtitle: 'West African Heat',
    query: 'Afrobeats',
    bgStyle: 'linear-gradient(135deg, #9a3412 0%, #ea580c 45%, #f59e0b 100%)',
  },
  {
    name: 'Amapiano',
    subtitle: 'SA Piano House',
    query: 'Amapiano',
    bgStyle: 'linear-gradient(135deg, #4c1d95 0%, #9333ea 50%, #ec4899 100%)',
  },
  {
    name: 'R&B',
    subtitle: 'Slow Jamz & Soul',
    query: 'R&B',
    bgStyle: 'linear-gradient(135deg, #881337 0%, #e11d48 50%, #fb7185 100%)',
  },
  {
    name: 'Hip Hop',
    subtitle: 'Street & Club',
    query: 'Hip Hop',
    bgStyle: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 50%, #22d3ee 100%)',
  },
  {
    name: 'Dancehall',
    subtitle: 'Island Energy',
    query: 'Dancehall',
    bgStyle: 'linear-gradient(135deg, #064e3b 0%, #059669 50%, #84cc16 100%)',
  },
  {
    name: 'Old School',
    subtitle: 'Classic Throwbacks',
    query: 'Throwback',
    bgStyle: 'linear-gradient(135deg, #78350f 0%, #b45309 50%, #fde047 100%)',
  },
];

function DiscoverSectionHeader({
  title,
  viewAllLink,
  viewAllLabel = 'View All',
}: {
  title: string;
  viewAllLink?: string;
  viewAllLabel?: string;
}) {
  return (
    <div className="flex items-center justify-between mb-3 sm:mb-4">
      <h2 className="font-display text-lg sm:text-xl md:text-2xl font-black uppercase tracking-tight text-white">
        {title}
      </h2>
      {viewAllLink && (
        <Link
          to={viewAllLink}
          className="text-xs sm:text-sm font-bold text-white/80 hover:text-gold transition-colors inline-flex items-center gap-1"
        >
          {viewAllLabel}
          <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </Link>
      )}
    </div>
  );
}

/* ─────────────────── Recommended DJ Feature Card ─────────────────── */

function RecommendedDjCard({
  dj,
  onPlay,
}: {
  dj: any;
  onPlay: (dj: any, e: React.MouseEvent) => void;
}) {
  if (!dj) return null;
  const avatarUrl = getAvatarImageUrl(dj.avatar);
  const playsCount = dj.totalPlays || 0;
  const mixesCount = dj.totalMixes || dj._count?.mixes || 0;
  const djIdentifier = dj.user?.username || dj.username || dj.id || '';

  return (
    <div className="w-full rounded-2xl sm:rounded-3xl bg-black border border-white/10 hover:border-gold/40 p-3 sm:p-4 flex items-center gap-3 sm:gap-4 transition-all duration-300 hover:shadow-card group">
      {/* Left Avatar */}
      <Link
        to={`/dj/${djIdentifier}`}
        className="relative w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 rounded-xl sm:rounded-2xl overflow-hidden shrink-0 bg-neutral-900 border border-white/5 block"
      >
        <img
          src={avatarUrl}
          alt={stripEmojis(dj.stageName) || 'DJ'}
          onError={imageFallback}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
        />
      </Link>

      {/* Right Details */}
      <div className="flex-1 min-w-0 flex flex-col justify-center">
        <div className="flex items-center gap-1.5 min-w-0">
          <Link
            to={`/dj/${djIdentifier}`}
            className="block min-w-0"
          >
            <h3 className="font-display text-sm sm:text-base font-bold text-white uppercase tracking-tight truncate group-hover:text-gold transition-colors">
              {stripEmojis(dj.stageName) || 'DJ'}
            </h3>
          </Link>
          {dj.verified && <VerifiedBadge dj={dj} size={15} className="shrink-0" />}
        </div>

        {/* Plays / Mixes (real data only) */}
        <div className="font-bold text-xs sm:text-sm text-white/90 mt-1 truncate">
          {playsCount > 0 ? `${formatNumber(playsCount)} Plays` : `${formatNumber(mixesCount)} Mixes`}
        </div>

        {/* Action Row */}
        <div className="flex items-center gap-2 mt-2.5">
          <Link
            to={`/dj/${djIdentifier}`}
            className="px-3 sm:px-4 py-1.5 rounded-full bg-gold hover:brightness-110 text-black text-xs font-bold uppercase tracking-wider transition-transform hover:scale-105 shrink-0"
          >
            VIEW PROFILE
          </Link>
          <button
            onClick={(e) => onPlay(dj, e)}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gold hover:brightness-110 flex items-center justify-center text-black shrink-0 transition-transform hover:scale-105 shadow cursor-pointer"
            title="Play Top Mix"
          >
            <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────── Rounded Mix Card ─────────────────── */

function RoundedMixCard({
  mix,
  onClick,
}: {
  mix: any;
  onClick: (mix: any) => void;
}) {
  if (!mix) return null;
  const coverUrl = getMediaUrl(mix.coverImage || mix.cover, 400) || '/images/genres/salone-mix.jpg';
  const title = mix.genre || mix.title || 'Mix';
  const subtitle = mix.title || `${mix.genre || 'Afrobeats'} Mix`;

  return (
    <div
      onClick={() => onClick(mix)}
      className="shrink-0 w-32 xs:w-36 sm:w-44 md:w-48 group cursor-pointer select-none"
    >
      {/* Artwork with smooth rounded-2xl / rounded-3xl corners */}
      <div className="relative aspect-[4/5] sm:aspect-square w-full rounded-2xl sm:rounded-3xl overflow-hidden bg-neutral-900 border border-white/10 group-hover:border-gold/40 transition-all shadow-md">
        <img
          src={coverUrl}
          alt={title}
          onError={imageFallback}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
        />
        {/* Subtle Play Overlay */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gold text-black flex items-center justify-center shadow-lg transform translate-y-2 group-hover:translate-y-0 transition-transform">
            <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-black ml-0.5" />
          </div>
        </div>
      </div>

      {/* Info Underneath */}
      <div className="mt-1.5 sm:mt-2 px-0.5">
        <h4 className="font-display font-bold text-xs sm:text-sm md:text-base text-white truncate group-hover:text-gold transition-colors">
          {title}
        </h4>
        <p className="text-[0.6875rem] sm:text-xs text-text-secondary truncate mt-0.5">
          {subtitle}
        </p>
      </div>
    </div>
  );
}

/* ─────────────────── Ranked DJ Leaderboard Row ─────────────────── */

function RankedDjRow({ dj, rank }: { dj: any; rank: number }) {
  if (!dj) return null;
  const avatarUrl = getAvatarImageUrl(dj.avatar);
  const location = [dj.community, dj.city].filter(Boolean).join(', ') || 'Sierra Leone';
  const followersCount = dj.totalFollowers || dj._count?.followers || 0;
  const mixesCount = dj.totalMixes || dj._count?.mixes || 0;
  const rawRating = dj.averageRating ?? dj.rating ?? 0;
  const ratingNum = typeof rawRating === 'number' ? rawRating : parseFloat(String(rawRating)) || 0;
  const genres = Array.isArray(dj.genres) ? dj.genres : [];
  const djIdentifier = dj.user?.username || dj.username || dj.id || '';

  return (
    <div className="rounded-2xl bg-black hover:bg-[#141414] border border-white/10 hover:border-gold/40 p-3 sm:p-4 flex items-center gap-3 sm:gap-4 transition-all duration-300 shadow-md group">
      {/* Rank Badge */}
      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gold text-black font-black text-xs sm:text-sm flex items-center justify-center shrink-0 shadow">
        {rank}
      </div>

      {/* DJ Avatar */}
      <Link
        to={`/dj/${djIdentifier}`}
        className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full overflow-hidden shrink-0 border border-white/10 block"
      >
        <img
          src={avatarUrl}
          alt={stripEmojis(dj.stageName) || 'DJ'}
          onError={imageFallback}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />
      </Link>

      {/* DJ Main Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Link
            to={`/dj/${djIdentifier}`}
            className="font-display text-sm sm:text-base font-bold text-white uppercase tracking-tight truncate group-hover:text-gold transition-colors"
          >
            {stripEmojis(dj.stageName) || 'DJ'}
          </Link>
          {dj.verified && <VerifiedBadge dj={dj} size={15} className="shrink-0" />}
        </div>

        {/* Location & followers */}
        <div className="flex items-center gap-1 text-[0.6875rem] sm:text-xs text-text-muted mt-0.5 truncate">
          <MapPin className="w-3 h-3 text-text-muted shrink-0" />
          <span className="truncate">{location}</span>
          <span className="text-text-muted/50">·</span>
          <span className="shrink-0">{followersCount} followers</span>
        </div>

        {/* Genre Tags */}
        {genres.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {genres.slice(0, 3).map((g: string) => (
              <span
                key={g}
                className="px-2 py-0.5 text-[0.5625rem] sm:text-[0.625rem] font-bold uppercase tracking-wider rounded-md bg-white/[0.06] text-text-secondary border border-white/5"
              >
                {g}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Stats (Followers, Mixes, Rating) */}
      <div className="hidden sm:flex items-center gap-3 sm:gap-4 text-xs text-text-secondary shrink-0 font-medium">
        <div className="flex items-center gap-1" title="Followers">
          <Users className="w-3.5 h-3.5 text-text-muted" />
          <span>{followersCount}</span>
        </div>
        <div className="flex items-center gap-1" title="Total Mixes">
          <Music2 className="w-3.5 h-3.5 text-text-muted" />
          <span>{mixesCount}</span>
        </div>
        <div className="flex items-center gap-1" title="Rating">
          <Star className="w-3.5 h-3.5 text-gold fill-gold/20" />
          <span>{ratingNum.toFixed(1)}</span>
        </div>
      </div>

      {/* Price & Book Button */}
      <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2 sm:gap-3 shrink-0">
        <span className="font-semibold text-xs sm:text-sm text-white/90 hidden md:block">
          {formatPrice(dj)}
        </span>
        <Link
          to={`/dj/${djIdentifier}`}
          className="px-4 sm:px-5 py-1.5 text-xs font-bold uppercase tracking-wider rounded-full border border-gold text-gold hover:bg-gold hover:text-black transition-colors shrink-0"
        >
          BOOK
        </Link>
      </div>
    </div>
  );
}

/* ─────────────────── Main Discover Component ─────────────────── */

export default function Discover() {
  const play = usePlayerStore((s) => s.play);
  const setQueue = usePlayerStore((s) => s.setQueue);
  const selectedCity = useLocationStore((s) => s.selectedCity);
  const availableCities = useLocationStore((s) => s.availableCities);
  const setSelectedCity = useLocationStore((s) => s.setSelectedCity);
  const [forceShow, setForceShow] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const cityFilterParam = selectedCity && selectedCity !== 'All Cities' ? selectedCity : undefined;

  // Safety net: never block the page for more than 4s under poor network conditions
  useEffect(() => {
    const timer = setTimeout(() => setForceShow(true), 4000);
    return () => clearTimeout(timer);
  }, []);

  /* ── 1. Recommended DJs ── */
  const recDjsQuery = useRecommendedDjs(6);
  const recommendedDjs = recDjsQuery.data || [];

  /* ── 2. All/Top DJs for circular avatars & leaderboard ── */
  const djsFilter = useMemo(() => ({ limit: 16, sortBy: 'ranking', city: cityFilterParam }), [cityFilterParam]);
  const djsQuery = useDJs(djsFilter);
  const djs: any[] = (djsQuery.data as any)?.data || [];

  /* ── 3. Todays Hits (Trending Mixes) ── */
  const trendingQuery = useTrendingMixes(10);
  const trendingMixes: any[] = (trendingQuery.data as any) || [];

  /* ── 4. Recently Added (Newest Mixes) & Infinite Scroll ── */
  const [discoverPage, setDiscoverPage] = useState(1);
  const [infiniteMixes, setInfiniteMixes] = useState<any[]>([]);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDiscoverPage(1);
    setInfiniteMixes([]);
  }, [cityFilterParam]);

  const newestFilter = useMemo(
    () => ({ sortBy: 'newest', page: discoverPage, limit: 12, city: cityFilterParam }),
    [discoverPage, cityFilterParam]
  );
  const newestMixesQuery = useMixes(newestFilter);
  const newestMixesData: any = newestMixesQuery.data;
  const newestMixes: any[] = infiniteMixes.length > 0 ? infiniteMixes : newestMixesData?.data || [];
  const hasMoreDiscoverMixes = (newestMixesData?.meta?.totalPages || 0) > discoverPage;

  useEffect(() => {
    const pageItems = newestMixesData?.data;
    if (!Array.isArray(pageItems) || pageItems.length === 0) return;
    if (discoverPage === 1) {
      setInfiniteMixes(pageItems);
    } else {
      setInfiniteMixes((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const next = pageItems.filter((m: any) => m?.id && !seen.has(m.id));
        return [...prev, ...next];
      });
    }
  }, [newestMixesData, discoverPage]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMoreDiscoverMixes && !newestMixesQuery.isFetching) {
          setDiscoverPage((p) => p + 1);
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMoreDiscoverMixes, newestMixesQuery.isFetching]);

  /* ── 5. Recently Played (read once on track change to avoid 3s playback position re-renders) ── */
  const currentTrackId = usePlayerStore((s) => s.currentTrack?.id);
  const recentlyPlayedList = useMemo(() => {
    const playerHistory = usePlayerStore.getState().history;
    const list = Object.values(playerHistory || {})
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .map((item) => item?.track)
      .filter(Boolean);

    if (list.length > 0) return list.slice(0, 10);
    // Fallback to top mixes if history is empty
    return trendingMixes.slice(0, 10);
  }, [currentTrackId, trendingMixes]);

  /* ── Playback Handlers ── */
  const handlePlayMix = (mix: any) => {
    if (!mix) return;
    const track = toMixTrack(mix);
    const queue = [
      track,
      ...trendingMixes.map(toMixTrack).filter((t) => t.id && t.id !== track.id),
    ];
    setQueue(queue);
    play(track);
  };

  const handlePlayDj = (dj: any, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (dj?.mixes && Array.isArray(dj.mixes) && dj.mixes.length > 0) {
      const topMix = dj.mixes[0];
      handlePlayMix(topMix);
      return;
    }
    // Fallback: play first available trending mix
    if (trendingMixes.length > 0) {
      handlePlayMix(trendingMixes[0]);
    }
  };

  const handleRefetchAll = () => {
    recDjsQuery.refetch?.();
    djsQuery.refetch?.();
    trendingQuery.refetch?.();
    newestMixesQuery.refetch?.();
  };

  /* ── Loading and Error States ── */
  const isInitialLoading =
    !forceShow &&
    djs.length === 0 &&
    trendingMixes.length === 0 &&
    (djsQuery.isLoading || trendingQuery.isLoading || newestMixesQuery.isLoading);

  const showSkeleton = useDelayedLoading(isInitialLoading);

  const isAllError =
    !isInitialLoading &&
    djs.length === 0 &&
    trendingMixes.length === 0 &&
    newestMixes.length === 0 &&
    (djsQuery.isError && trendingQuery.isError);

  const hasAnyContent =
    recommendedDjs.length > 0 ||
    djs.length > 0 ||
    trendingMixes.length > 0 ||
    recentlyPlayedList.length > 0 ||
    newestMixes.length > 0;

  return (
    <div className="min-h-[100dvh] bg-black pb-32 text-white">
      <SEOHead
        title="Explore"
        description="Explore music categories, trending Sierra Leonean DJs, popular sets, and book verified DJs on Deck Salone."
      />

      {/* Main Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-10 sm:space-y-12">
        {/* ════════ Page Header: Explore ════════ */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl sm:text-4xl font-black tracking-tight text-white">
            Explore
          </h1>
          <div className="flex items-center gap-2">
            <div className="relative flex items-center">
              <MapPin className="w-3.5 h-3.5 text-gold absolute left-3 pointer-events-none" />
              <select
                aria-label="Select city"
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                className="h-9 pl-8 pr-3 rounded-full bg-white/[0.06] border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-gold cursor-pointer"
              >
                {availableCities.map((city) => (
                  <option key={city} value={city} className="bg-black text-white">
                    {city}
                  </option>
                ))}
              </select>
            </div>
            {/* Subtle refresh button */}
            <button
              onClick={handleRefetchAll}
              className="p-2 rounded-full bg-white/[0.04] hover:bg-white/[0.1] text-text-muted hover:text-gold transition-colors cursor-pointer"
              title="Refresh Feed"
              aria-label="Refresh Feed"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ════════ Search & Categories Grid ════════ */}
        <div className="space-y-6 -mt-4 sm:-mt-6">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="w-full flex items-center gap-3 rounded-2xl bg-[#1B1B1B] border border-white/[0.08] px-4 h-12 text-left text-text-muted hover:border-gold/40 transition-colors"
            aria-label="Search for music, DJs, sets, events"
          >
            <SearchIcon className="w-[18px] h-[18px] shrink-0" />
            <span className="text-sm">Search for music, DJs, sets, events...</span>
          </button>

          <div>
            <DiscoverSectionHeader title="Categories" viewAllLink="/mixes" viewAllLabel="See All" />
            <div className="grid grid-cols-3 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {EXPLORE_CATEGORIES.map((cat) => (
                <Link
                  key={cat.name}
                  to={`/mixes?genre=${encodeURIComponent(cat.query)}`}
                  style={{ background: cat.bgStyle }}
                  className="group relative aspect-[4/3] rounded-2xl overflow-hidden border border-white/15 hover:border-gold/60 transition-all shadow-lg"
                >
                  {/* Subtle centered watermark text matching the genre covers */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none px-2 text-center opacity-20 group-hover:opacity-30 group-hover:scale-105 transition-all duration-300">
                    <span className="text-[0.6875rem] sm:text-xs font-bold uppercase tracking-widest text-white">
                      {cat.name}
                    </span>
                    <span className="text-[0.5rem] sm:text-[0.5625rem] font-medium text-white/80 mt-0.5 truncate max-w-full">
                      {cat.subtitle}
                    </span>
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                  <span className="absolute bottom-2.5 left-3 right-3 text-xs sm:text-sm font-bold text-white truncate drop-shadow">
                    {cat.name}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* ════════ SKELETON LOADER ════════ */}
        {showSkeleton && (
          <div className="space-y-10">
            <FeedSectionSkeleton sections={2} />
          </div>
        )}

        {/* ════════ ERROR STATE FALLBACK ════════ */}
        {!showSkeleton && isAllError && (
          <div className="rounded-3xl border border-red-500/20 bg-red-950/10 p-8 sm:p-12 text-center space-y-4 max-w-xl mx-auto">
            <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-400 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h3 className="font-display text-lg sm:text-xl font-bold uppercase tracking-tight text-white">
              Unable to load discover feed
            </h3>
            <p className="text-sm text-text-muted">
              Please check your internet connection and try refreshing again.
            </p>
            <button
              onClick={handleRefetchAll}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gold text-black font-bold text-xs uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all shadow-md shadow-gold/20 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try Again
            </button>
          </div>
        )}

        {/* ════════ EMPTY CONTENT FALLBACK ════════ */}
        {!isInitialLoading && !showSkeleton && !isAllError && !hasAnyContent && (
          <div className="rounded-3xl border border-white/10 bg-neutral-900/50 p-8 sm:p-12 text-center space-y-4 max-w-xl mx-auto">
            <div className="w-12 h-12 rounded-full bg-gold/10 text-gold flex items-center justify-center mx-auto">
              <Disc3 className="w-6 h-6" />
            </div>
            <h3 className="font-display text-lg sm:text-xl font-bold uppercase tracking-tight text-white">
              Discover Sierra Leone DJs & Mixes
            </h3>
            <p className="text-sm text-text-muted">
              Explore the hottest mixes, official playlists, and verified DJs across Sierra Leone.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <Link
                to="/mixes"
                className="px-5 py-2.5 rounded-full bg-gold text-black font-bold text-xs uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all shadow-md shadow-gold/20"
              >
                Browse Mix Hub
              </Link>
              <Link
                to="/rankings"
                className="px-5 py-2.5 rounded-full border border-white/20 text-white hover:border-gold hover:text-gold font-bold text-xs uppercase tracking-wider transition-all"
              >
                View Rankings
              </Link>
            </div>
          </div>
        )}

        {/* ════════ Section 1: Recommended for You ════════ */}
        {!showSkeleton && recommendedDjs.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-display text-lg sm:text-xl font-bold uppercase tracking-tight text-white">
              Recommended for You
            </h2>
            <div className="flex items-center gap-3 sm:gap-4 md:gap-5 overflow-x-auto scrollbar-hide py-1">
              {recommendedDjs.map((dj: any) => (
                <div key={dj.id} className="w-[min(280px,82vw)] sm:w-[360px] md:w-[380px] shrink-0">
                  <RecommendedDjCard dj={dj} onPlay={handlePlayDj} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ════════ Section 2: Trending DJs (5 DJs) ════════ */}
        {!showSkeleton && djs.length > 0 && (
          <section>
            <DiscoverSectionHeader title="Trending DJs" viewAllLink="/rankings" viewAllLabel="See All" />
            <div className="flex items-start justify-start gap-4 sm:gap-6 md:gap-8 lg:gap-10 overflow-x-auto scrollbar-hide py-2">
              {djs.slice(0, 5).map((dj: any) => {
                const djIdentifier = dj.user?.username || dj.username || dj.id || '';
                const genreLabel = Array.isArray(dj.genres) && dj.genres.length > 0 ? dj.genres[0] : '';
                return (
                  <Link
                    key={dj.id}
                    to={`/dj/${djIdentifier}`}
                    className="flex flex-col items-center gap-2 group shrink-0 w-[82px] xs:w-[90px] sm:w-[110px]"
                  >
                    <div
                      className={`relative w-[76px] h-[76px] xs:w-[84px] xs:h-[84px] sm:w-[96px] sm:h-[96px] rounded-full border-2 ${
                        dj.verified ? 'border-gold' : 'border-transparent'
                      } p-[2px] transition-transform duration-300 group-hover:scale-105`}
                    >
                      <img
                        src={getAvatarImageUrl(dj.avatar)}
                        alt={stripEmojis(dj.stageName) || 'DJ'}
                        onError={imageFallback}
                        className="w-full h-full rounded-full object-cover bg-neutral-900"
                        loading="lazy"
                      />
                      {dj.verified && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-[22px] h-[22px] rounded-full bg-gold text-black flex items-center justify-center">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                        </span>
                      )}
                    </div>
                    <div className="w-full text-center min-w-0">
                      <p className="text-xs font-bold text-white group-hover:text-gold transition-colors truncate">
                        {stripEmojis(dj.stageName) || 'DJ'}
                      </p>
                      {genreLabel && <p className="text-[0.6875rem] text-text-muted truncate mt-0.5">{genreLabel}</p>}
                    </div>
                  </Link>
                );
              })}
            </div>

            {/* Book a DJ CTA */}
            <Link
              to="/booking"
              className="mt-6 flex items-center justify-between gap-4 rounded-2xl bg-[#0d0d0d] border border-white/[0.08] p-5 hover:border-gold/40 transition-colors"
            >
              <div className="min-w-0">
                <h3 className="font-display text-lg font-black uppercase tracking-tight text-white">Need a DJ for your event?</h3>
                <p className="text-xs text-text-muted mt-1">Pick a DJ, send your date and budget, and get a reply.</p>
              </div>
              <span className="shrink-0 w-11 h-11 rounded-full bg-gold text-black flex items-center justify-center">
                <ArrowUpRight className="w-5 h-5" />
              </span>
            </Link>
          </section>
        )}

        {/* ════════ Section 3: Popular Sets ════════ */}
        {!showSkeleton && trendingMixes.length > 0 && (
          <section>
            <DiscoverSectionHeader title="Popular Sets" viewAllLink="/mixes?sortBy=trending" viewAllLabel="See All" />
            <div className="flex items-start gap-4 sm:gap-5 overflow-x-auto scrollbar-hide py-1">
              {trendingMixes.map((mix: any) => (
                <RoundedMixCard key={mix.id} mix={mix} onClick={handlePlayMix} />
              ))}
            </div>
          </section>
        )}

        {/* ════════ Section 4: Recently Played ════════ */}
        {!showSkeleton && recentlyPlayedList.length > 0 && (
          <section>
            <DiscoverSectionHeader title="Recently Played" viewAllLink="/library" />
            <div className="flex items-start gap-4 sm:gap-5 overflow-x-auto scrollbar-hide py-1">
              {recentlyPlayedList.map((mix: any) => (
                <RoundedMixCard key={mix.id} mix={mix} onClick={handlePlayMix} />
              ))}
            </div>
          </section>
        )}

        {/* ════════ Section 5: Recently Added ════════ */}
        {!showSkeleton && newestMixes.length > 0 && (
          <section>
            <DiscoverSectionHeader title="Recently Added" viewAllLink="/mixes?sortBy=newest" />
            <div className="flex items-start gap-4 sm:gap-5 overflow-x-auto scrollbar-hide py-1">
              {newestMixes.slice(0, 10).map((mix: any) => (
                <RoundedMixCard key={mix.id} mix={mix} onClick={handlePlayMix} />
              ))}
            </div>
          </section>
        )}

        {/* ════════ Section 6: Ranked DJs Leaderboard ════════ */}
        {!showSkeleton && djs.length > 0 && (
          <section className="space-y-3 pt-4">
            <DiscoverSectionHeader title="Top Rated DJs" viewAllLink="/rankings" />
            <div className="space-y-3">
              {djs.slice(0, 10).map((dj: any, index: number) => (
                <RankedDjRow key={dj.id} dj={dj} rank={index + 1} />
              ))}
            </div>
          </section>
        )}

        {/* ════════ Section 7: Explore All Sets (Infinite Scroll) ════════ */}
        {!showSkeleton && newestMixes.length > 0 && (
          <section className="space-y-4 pt-4">
            <DiscoverSectionHeader title="Explore All Sets" viewAllLink="/mixes" viewAllLabel="See All" />
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {newestMixes.map((mix: any) => {
                const coverUrl = getMediaUrl(mix.coverImage || mix.cover) || '/images/genres/salone-mix.jpg';
                const title = stripEmojis(mix.title) || 'Mix';
                const djName = stripEmojis(mix.dj?.stageName || mix.dj) || 'DJ';
                return (
                  <div
                    key={mix.id}
                    onClick={() => handlePlayMix(mix)}
                    className="group cursor-pointer select-none"
                  >
                    <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-neutral-900 border border-white/10 group-hover:border-gold/40 transition-all shadow-md">
                      <img
                        src={coverUrl}
                        alt={title}
                        onError={imageFallback}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <div className="w-10 h-10 rounded-full bg-gold text-black flex items-center justify-center shadow-lg">
                          <Play className="w-4 h-4 fill-black ml-0.5" />
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 px-0.5">
                      <h4 className="font-bold text-xs sm:text-sm text-white truncate group-hover:text-gold transition-colors">
                        {title}
                      </h4>
                      <p className="text-[0.6875rem] sm:text-xs text-text-secondary truncate mt-0.5">
                        {djName}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Infinite Scroll Sentinel */}
            <div ref={loadMoreRef} className="py-6 flex justify-center">
              {newestMixesQuery.isFetching && discoverPage > 1 && (
                <div className="inline-flex items-center gap-2 text-xs font-medium text-text-muted">
                  <Loader2 className="w-4 h-4 animate-spin text-gold" />
                  <span>Loading more sets...</span>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
      <SearchModal open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}
