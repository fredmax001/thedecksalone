import { useState } from 'react';
import { Play, Music, CheckCircle2 } from 'lucide-react';
import { getMediaUrl } from '@/lib/api';

export interface PlaylistCoverArtProps {
  playlist: {
    id?: string;
    title?: string;
    slug?: string;
    coverImage?: string | null;
    dynamicCover?: string | null;
    badge?: string | null;
    accentColor?: string | null;
    isFeatured?: boolean;
    isSmart?: boolean;
    trackCount?: number;
    _count?: { items?: number };
    topDjName?: string | null;
    topDjAvatar?: string | null;
    topDj?: { stageName?: string; avatar?: string; verified?: boolean } | null;
    items?: Array<{ mix?: { coverImage?: string; dj?: { stageName?: string; avatar?: string; verified?: boolean } } }>;
  };
  aspect?: 'square' | 'video';
  className?: string;
  showOverlayText?: boolean;
  showBadge?: boolean;
  showPlayButton?: boolean;
  onPlay?: (e: React.MouseEvent) => void;
}

export default function PlaylistCoverArt({
  playlist,
  aspect = 'square',
  className = '',
  showOverlayText = true,
  showPlayButton = true,
  onPlay,
}: PlaylistCoverArtProps) {
  const [imgError, setImgError] = useState(false);

  // Extract top DJ info for attribution and dynamic face cover
  const topDj =
    playlist.topDj ||
    playlist.items?.[0]?.mix?.dj ||
    (playlist.topDjName ? { stageName: playlist.topDjName, avatar: playlist.topDjAvatar, verified: true } : null);

  const topDjAvatar = playlist.topDjAvatar || topDj?.avatar;
  const topMixCover = playlist.items?.[0]?.mix?.coverImage;

  // Resolve cover image prioritizing top DJ avatar, then playlist cover, then top mix cover
  const resolvedCover = imgError
    ? '/images/genres/salone-mix.jpg'
    : getMediaUrl(
        topDjAvatar ||
        playlist.coverImage ||
        playlist.dynamicCover ||
        topMixCover ||
        '/images/genres/salone-mix.jpg',
        400
      );

  const title = playlist.title || 'Playlist';
  const trackCount =
    playlist._count?.items ?? playlist.items?.length ?? playlist.trackCount ?? 0;

  const aspectClass = aspect === 'video' ? 'aspect-video' : 'aspect-square';

  return (
    <div
      className={`relative ${aspectClass} rounded-xl sm:rounded-2xl overflow-hidden bg-black select-none border border-white/[0.08] group ${className}`}
    >
      {/* Background Cover Artwork (with subtle zoom on hover) */}
      <img
        src={resolvedCover}
        alt={title}
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
        loading="lazy"
        onError={() => setImgError(true)}
      />

      {/* Vignette & Contrast Gradients */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-black/25" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-transparent to-transparent" />

      {/* Top Left: Playlist Title (moved from bottom footer, no DS badge on top right) */}
      {showOverlayText && (
        <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between gap-2 z-10">
          <h4 className="font-display text-xs sm:text-sm font-black uppercase tracking-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] line-clamp-1 group-hover:text-gold transition-colors">
            {title}
          </h4>
        </div>
      )}

      {/* Bottom Row: DJ Attribution + Mix Count */}
      {showOverlayText && (
        <div className="absolute bottom-3 left-3.5 right-14 z-10 flex items-center flex-wrap gap-x-3 gap-y-1">
          {topDj?.stageName ? (
            <div className="flex items-center gap-1 text-[0.6875rem] sm:text-xs font-semibold text-text-secondary line-clamp-1 drop-shadow">
              <span className="text-gold font-bold">Ft.</span>
              <span className="text-white/95 truncate">{topDj.stageName}</span>
              {topDj.verified && (
                <CheckCircle2 className="w-3.5 h-3.5 text-gold fill-gold/20 shrink-0 inline" />
              )}
            </div>
          ) : null}

          {trackCount > 0 && (
            <span className="flex items-center gap-1 text-[0.6875rem] sm:text-xs font-semibold text-gold drop-shadow shrink-0">
              <Music className="w-3 h-3" />
              <span>
                {trackCount} {trackCount === 1 ? 'Mix' : 'Mixes'}
              </span>
            </span>
          )}
        </div>
      )}

      {/* Quick Play Button */}
      {showPlayButton && onPlay && (
        <button
          type="button"
          onClick={onPlay}
          className="absolute bottom-3 right-3 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gold text-black flex items-center justify-center shadow-2xl transition-all hover:scale-110 active:scale-95 z-20"
          aria-label={`Play ${title}`}
        >
          <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-black ml-0.5" />
        </button>
      )}
    </div>
  );
}
