import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Music2,
  Headphones,
  Calendar,
  ListMusic,
  CheckCheck,
  Filter,
  UserCheck,
  UserPlus,
  Heart,
  MessageCircle,
  Share2,
  Bookmark,
  Play,
  Pause,
  Ticket,
  MoreVertical,
  ArrowLeft,
  Send,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { useDJs } from '@/hooks/useDJs';
import { useMixes, useTrendingMixes, useLikeMix, useMixLike } from '@/hooks/useMixes';
import { useEvents } from '@/hooks/useEvents';
import { useRecommendedDjs, useForYouPlaylists, useFeedStats } from '@/hooks/useRecommendations';
import { useFollowing } from '@/hooks/useUserDashboard';
import { usePlayerStore, type MixTrack } from '@/stores/playerStore';
import { getEventShareUrl } from '@/lib/publicUrl';
import api, { getMediaUrl } from '@/lib/api';
import SEOHead from '@/components/SEOHead';
import {
  cn,
  getAvatarImageUrl,
  imageFallback,
  mixImageFallback,
  eventImageFallback,
  stripEmojis,
} from '@/lib/utils';
import SectionHeader from '@/components/home/SectionHeader';
import MixFeedRow from '@/components/feed/MixFeedRow';
import DjFeedRow from '@/components/feed/DjFeedRow';
import EventFeedRow from '@/components/feed/EventFeedRow';
import PlaylistFeedRow from '@/components/feed/PlaylistFeedRow';
import { ReachListenersModal } from '@/components/ReachListenersModal';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { useAuthStore } from '@/stores/authStore';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getApiErrorMessage } from '@/lib/apiErrors';
import { getMixUrl, getMixShareUrl } from '@/lib/slug';
import { formatDistanceToNow } from 'date-fns';
import type { FeedDJ, FeedMix, FeedEvent, FeedPlaylist } from '@/components/feed/types';
import { FeedSectionSkeleton } from '@/components/ui/page-skeletons';
import { useDelayedLoading } from '@/hooks/use-delayed-loading';

type FeedTab = 'following' | 'for-you' | 'trending' | 'mixes' | 'djs' | 'events' | 'playlists';

interface SelectedFullPost {
  type: 'mix' | 'event';
  mix?: FeedMix;
  event?: FeedEvent;
  focusComment?: boolean;
}

const BOOKMARKS_KEY = 'ds_feed_bookmarks_v1';

const primaryTabs: { key: FeedTab; label: string }[] = [
  { key: 'following', label: 'Following' },
  { key: 'for-you', label: 'For You' },
  { key: 'trending', label: 'Trending' },
];

const filterPills: { key: FeedTab; label: string; icon?: React.ElementType }[] = [
  { key: 'for-you', label: 'All Posts' },
  { key: 'mixes', label: 'Mixes', icon: Music2 },
  { key: 'djs', label: 'DJs', icon: Headphones },
  { key: 'events', label: 'Events', icon: Calendar },
  { key: 'playlists', label: 'Playlists', icon: ListMusic },
];

function loadBookmarks(): Set<string> {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function saveBookmarks(ids: Set<string>) {
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore storage errors
  }
}

function toMixTrack(mix: any): MixTrack {
  return {
    id: mix.id,
    title: stripEmojis(mix.title) || 'Mix',
    dj: stripEmojis(mix.dj?.stageName || mix.djName) || 'DJ',
    djId: mix.dj?.id || mix.djId,
    djAvatar: mix.dj?.avatar,
    djUsername: mix.dj?.user?.username || mix.dj?.username,
    duration: mix.duration || 0,
    cover: mix.coverImage || mix.dj?.avatar || '/mix-placeholder.jpg',
    genre: mix.genre || mix.category || 'Mix',
    audioUrl: mix.audioUrl,
    audioSource: mix.audioSource,
    originalUrl: mix.originalUrl,
    plays: mix.plays || 0,
    downloads: mix.downloads || 0,
    likes: mix.likes || mix._count?.mixLikes || 0,
    reups: mix._count?.reups || 0,
    djTier: mix.dj?.subscriptionTier || 'free',
    isExclusive: mix.isExclusive || false,
    promotedUntil: mix.promotedUntil,
    createdAt: mix.createdAt,
  };
}

/**
 * Mandatory 2-Line Description Truncation (Feed Screen 4):
 * Truncates long descriptions to ~2 lines with an ellipsis and subtle yellow `more` tap toggle.
 * Never auto-expands on scroll; tapping `more` expands cleanly in place or lets the user open the full post.
 */
function TruncatedPostDescription({
  headline,
  body,
  onOpenFull,
}: {
  headline?: string;
  body: string;
  onOpenFull: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const normalizedBody = body.trim();
  const lines = normalizedBody.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const needsTruncation = normalizedBody.length > 96 || lines.length > 2;

  const previewText = useMemo(() => {
    if (!needsTruncation) return normalizedBody;
    const joined = lines.slice(0, 2).join(' ');
    if (joined.length <= 96) return joined;
    const slice = joined.slice(0, 96);
    const lastSpace = slice.lastIndexOf(' ');
    return (lastSpace > 60 ? slice.slice(0, lastSpace) : slice).trim();
  }, [normalizedBody, lines, needsTruncation]);

  return (
    <div className="space-y-1 text-[14px] leading-snug text-white">
      {headline && (
        <button
          type="button"
          onClick={onOpenFull}
          className="block text-left font-bold text-white hover:text-[#FFF559] transition-colors"
        >
          {headline}
        </button>
      )}
      {normalizedBody && (
        <p className="text-white/90 whitespace-pre-line break-words">
          {expanded || !needsTruncation ? (
            <>
              {normalizedBody}
              {needsTruncation && (
                <>
                  {' '}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpanded(false);
                    }}
                    className="text-[#FFF559] font-semibold hover:underline"
                  >
                    less
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              {previewText}
              {'... '}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded(true);
                }}
                className="text-[#FFF559] font-semibold hover:underline"
              >
                more
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}

/* ─── Feed Post Item (Screen 4: Clean Black Stream, 2-line Truncation, Thin Dividers) ─── */
function FeedPost({
  mix,
  event,
  onPlayMix,
  isCurrent,
  isPlaying,
  isBookmarked,
  onToggleBookmark,
  onOpenFull,
}: {
  mix?: FeedMix;
  event?: FeedEvent;
  onPlayMix?: (m: FeedMix) => void;
  isCurrent?: boolean;
  isPlaying?: boolean;
  isBookmarked: boolean;
  onToggleBookmark: (id: string) => void;
  onOpenFull: (post: SelectedFullPost) => void;
}) {
  const { isAuthenticated } = useAuthStore();
  const { mutate: likeMix } = useLikeMix();
  const { data: likeState } = useMixLike(mix?.id || '', mix?.likes || 0);
  const [menuOpen, setMenuOpen] = useState(false);

  if (event) {
    const postKey = `event:${event.id}`;
    const authorName = stripEmojis(
      (event as any).dj?.stageName || (event as any).organizerName || 'Deck Salone'
    );
    const authorAvatar = getAvatarImageUrl((event as any).dj?.avatar || '/logo-icon.png');
    const createdAgo = event.createdAt
      ? formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })
      : 'Recently';
    const imageUrl =
      getMediaUrl((event as any).image || (event as any).banner || (event as any).poster) ||
      '/og-banner.png';
    const eventLocation = event.venue || event.city || (event as any).location || 'Freetown, SL';
    const eventTitle = stripEmojis(event.title);
    const eventDesc =
      stripEmojis((event as any).description || '') ||
      `Tickets and event details are now available on Deck Salone. Join us at ${eventLocation}.`;

    const handleShareEvent = async () => {
      const shareUrl = getEventShareUrl(event.id);
      if (navigator.share) {
        try {
          await navigator.share({ title: eventTitle, url: shareUrl });
          return;
        } catch {
          // user cancelled
        }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        toast.success('Event link copied');
      } catch {
        toast.info(shareUrl);
      }
    };

    return (
      <article className="py-5 border-b border-white/[0.08] space-y-3">
        {/* Author Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={authorAvatar}
              alt={authorName}
              onError={imageFallback}
              className="w-10 h-10 rounded-full object-cover bg-[#141414] shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[14px] font-bold text-white truncate">{authorName}</span>
                <VerifiedBadge dj={{ verified: true, subscriptionTier: 'pro' }} size={14} />
              </div>
              <span className="text-xs text-neutral-400">Event Update</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 relative">
            <span className="text-xs text-neutral-500">{createdAgo}</span>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Post options"
              className="p-1 text-neutral-400 hover:text-white transition-colors"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-7 z-30 w-44 bg-[#111111] border border-white/15 rounded-xl py-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenFull({ type: 'event', event });
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs text-white hover:bg-white/10"
                >
                  Open full post
                </button>
                <Link
                  to={`/events/${event.id}`}
                  onClick={() => setMenuOpen(false)}
                  className="block px-3.5 py-2 text-xs text-white hover:bg-white/10"
                >
                  View event &amp; tickets
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    handleShareEvent();
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs text-white hover:bg-white/10"
                >
                  Share event
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Truncated 2-line Description */}
        <TruncatedPostDescription
          headline={eventTitle}
          body={eventDesc}
          onOpenFull={() => onOpenFull({ type: 'event', event })}
        />

        {/* Media Preview */}
        <div
          onClick={() => onOpenFull({ type: 'event', event })}
          className="relative aspect-[16/10] rounded-xl overflow-hidden bg-[#0D0D0D] cursor-pointer group"
        >
          <img
            src={imageUrl}
            alt={eventTitle}
            onError={eventImageFallback}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
            loading="lazy"
          />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 to-transparent" />
          <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{eventTitle}</p>
              <p className="text-xs text-neutral-300 truncate">{eventLocation}</p>
            </div>
            <Link
              to={`/events/${event.id}`}
              onClick={(e) => e.stopPropagation()}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#FFF559] text-black font-bold text-xs px-3.5 py-1.5 hover:brightness-95 transition"
            >
              <Ticket className="w-3.5 h-3.5" />
              Get Tickets
            </Link>
          </div>
        </div>

        {/* Engagement Row */}
        <div className="flex items-center justify-between pt-1 text-neutral-400">
          <div className="flex items-center gap-5 text-xs">
            <button
              type="button"
              onClick={() => onOpenFull({ type: 'event', event })}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Details</span>
            </button>
            <button
              type="button"
              onClick={handleShareEvent}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span>Share</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onToggleBookmark(postKey)}
            aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark post'}
            className={cn(
              'p-1 transition-colors',
              isBookmarked ? 'text-[#FFF559]' : 'text-neutral-400 hover:text-white'
            )}
          >
            <Bookmark className={cn('w-4 h-4', isBookmarked && 'fill-[#FFF559]')} />
          </button>
        </div>
      </article>
    );
  }

  if (!mix) return null;

  const postKey = `mix:${mix.id}`;
  const djName = stripEmojis(mix.dj?.stageName || (mix as any).djName || 'DJ');
  const cleanTitle = stripEmojis(mix.title) || 'Mix';
  const djIdentifier =
    (mix.dj as any)?.user?.username ||
    (mix.dj as any)?.username ||
    mix.dj?.id ||
    (mix as any).djId ||
    '';
  const djAvatar = getAvatarImageUrl(mix.dj?.avatar);
  const coverUrl = getMediaUrl(mix.coverImage || (mix as any).cover, 600) || '/mix-placeholder.jpg';
  const createdAgo = mix.createdAt
    ? formatDistanceToNow(new Date(mix.createdAt), { addSuffix: true })
    : 'Recently';
  const liked = likeState?.liked ?? false;
  const likesCount = likeState?.likes ?? mix.likes ?? 0;
  const commentsCount = (mix as any)._count?.mixComments ?? (mix as any).commentsCount ?? 0;
  const playing = !!isCurrent && !!isPlaying;

  const descriptionText = (mix as any).description
    ? stripEmojis((mix as any).description)
    : `New ${mix.genre || 'DJ'} mix "${cleanTitle}" is now live on Deck Salone. Listen now and share your thoughts in the comments.`;

  const handleLike = () => {
    if (!isAuthenticated) {
      toast.info('Sign in to like mixes');
      return;
    }
    likeMix(mix.id);
  };

  const handleShare = async () => {
    const shareUrl = getMixShareUrl(mix as any);
    if (navigator.share) {
      try {
        await navigator.share({ title: `${cleanTitle} — ${djName}`, url: shareUrl });
        return;
      } catch {
        // user cancelled
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Mix link copied to clipboard');
    } catch {
      toast.info(shareUrl);
    }
  };

  return (
    <article className="py-5 border-b border-white/[0.08] space-y-3">
      {/* Author Header */}
      <div className="flex items-start justify-between gap-3">
        <Link to={`/dj/${djIdentifier}`} className="flex items-center gap-3 min-w-0">
          <img
            src={djAvatar}
            alt={djName}
            onError={imageFallback}
            className="w-10 h-10 rounded-full object-cover bg-[#141414] shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[14px] font-bold text-white hover:text-[#FFF559] transition-colors truncate">
                {djName}
              </span>
              {(mix.dj as any)?.verified && <VerifiedBadge dj={mix.dj as any} size={14} />}
            </div>
            <span className="text-xs text-neutral-400 truncate block">
              {mix.genre || 'Mix Release'}
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          <span className="text-xs text-neutral-500">{createdAgo}</span>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Post options"
            className="p-1 text-neutral-400 hover:text-white transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-7 z-30 w-44 bg-[#111111] border border-white/15 rounded-xl py-1 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenFull({ type: 'mix', mix });
                }}
                className="w-full text-left px-3.5 py-2 text-xs text-white hover:bg-white/10"
              >
                Open full post
              </button>
              <Link
                to={getMixUrl(mix as any)}
                onClick={() => setMenuOpen(false)}
                className="block px-3.5 py-2 text-xs text-white hover:bg-white/10"
              >
                Go to mix page
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  handleShare();
                }}
                className="w-full text-left px-3.5 py-2 text-xs text-white hover:bg-white/10"
              >
                Share mix
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Truncated 2-line Description */}
      <TruncatedPostDescription
        headline={cleanTitle}
        body={descriptionText}
        onOpenFull={() => onOpenFull({ type: 'mix', mix })}
      />

      {/* Media Artwork with Clean Bottom-Right White Play Trigger (Matches Screen 4) */}
      <div
        onClick={() => onPlayMix?.(mix)}
        className="relative aspect-[16/10] rounded-xl overflow-hidden bg-[#0D0D0D] cursor-pointer group"
      >
        <img
          src={coverUrl}
          alt={cleanTitle}
          onError={mixImageFallback}
          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          loading="lazy"
        />
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 to-transparent" />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlayMix?.(mix);
          }}
          aria-label={playing ? 'Pause mix' : 'Play mix'}
          className="absolute bottom-3 right-3 w-11 h-11 rounded-full bg-white text-black flex items-center justify-center shadow-lg active:scale-95 transition-transform"
        >
          {playing ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
        </button>
      </div>

      {/* Engagement Row (Like, Comment, Share, Bookmark) */}
      <div className="flex items-center justify-between pt-1 text-neutral-400">
        <div className="flex items-center gap-6 text-xs">
          <button
            type="button"
            onClick={handleLike}
            className={cn(
              'inline-flex items-center gap-1.5 font-medium transition-colors',
              liked ? 'text-[#FFF559]' : 'hover:text-white'
            )}
          >
            <Heart className={cn('w-4 h-4', liked && 'fill-[#FFF559] text-[#FFF559]')} />
            <span>{likesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenFull({ type: 'mix', mix, focusComment: true })}
            className="inline-flex items-center gap-1.5 font-medium hover:text-white transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{commentsCount}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 font-medium hover:text-white transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span>Share</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onToggleBookmark(postKey)}
          aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark post'}
          className={cn(
            'p-1 transition-colors',
            isBookmarked ? 'text-[#FFF559]' : 'text-neutral-400 hover:text-white'
          )}
        >
          <Bookmark className={cn('w-4 h-4', isBookmarked && 'fill-[#FFF559]')} />
        </button>
      </div>
    </article>
  );
}

/* ─── Full Post View (Screen 5: Complete Untruncated Description + Comments + Add a Comment) ─── */
function FullPostOverlay({
  post,
  onClose,
  onPlayMix,
  currentTrackId,
  isPlaying,
  isBookmarked,
  onToggleBookmark,
}: {
  post: SelectedFullPost;
  onClose: () => void;
  onPlayMix: (mix: FeedMix) => void;
  currentTrackId?: string;
  isPlaying: boolean;
  isBookmarked: boolean;
  onToggleBookmark: (key: string) => void;
}) {
  const { isAuthenticated } = useAuthStore();
  const mix = post.mix;
  const event = post.event;
  const { mutate: likeMix } = useLikeMix();
  const { data: likeState } = useMixLike(mix?.id || '', mix?.likes || 0);
  const queryClient = useQueryClient();

  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (post.focusComment) {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose, post.focusComment]);

  const { data: commentsData, isLoading: commentsLoading, refetch: refetchComments } = useQuery({
    queryKey: ['feed-post-comments', mix?.id],
    queryFn: async () => {
      const res = await api.get(`/mixes/${mix!.id}/comments?limit=30`);
      return res.data?.data?.comments || [];
    },
    enabled: !!mix?.id,
  });

  const comments: any[] = commentsData || [];

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mix) return;
    if (!isAuthenticated) {
      toast.info('Sign in to add a comment');
      return;
    }
    const trimmed = commentText.trim();
    if (!trimmed) return;

    setSubmitting(true);
    try {
      await api.post(`/mixes/${mix.id}/comments`, { content: trimmed });
      setCommentText('');
      refetchComments();
      queryClient.invalidateQueries({ queryKey: ['mixes'] });
      toast.success('Comment posted');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to post comment'));
    } finally {
      setSubmitting(false);
    }
  };

  if (event) {
    const postKey = `event:${event.id}`;
    const authorName = stripEmojis(
      (event as any).dj?.stageName || (event as any).organizerName || 'Deck Salone'
    );
    const authorAvatar = getAvatarImageUrl((event as any).dj?.avatar || '/logo-icon.png');
    const createdAgo = event.createdAt
      ? formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })
      : 'Recently';
    const imageUrl =
      getMediaUrl((event as any).image || (event as any).banner || (event as any).poster) ||
      '/og-banner.png';
    const eventTitle = stripEmojis(event.title);
    const eventLocation = event.venue || event.city || (event as any).location || 'Freetown, SL';
    const fullDescription =
      stripEmojis((event as any).description || '') ||
      `Tickets and full details are available on Deck Salone.\nLocation: ${eventLocation}.`;

    return (
      <div className="fixed inset-0 z-[140] bg-black text-white flex flex-col">
        <header className="flex items-center justify-between px-4 h-14 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to Feed"
              className="p-1.5 -ml-1.5 text-white hover:text-[#FFF559] transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="text-[17px] font-bold">Post</h2>
          </div>
          <Link
            to={`/events/${event.id}`}
            onClick={onClose}
            className="text-xs font-semibold text-[#FFF559] hover:underline"
          >
            Event Page
          </Link>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
            <div className="flex items-center gap-3">
              <img
                src={authorAvatar}
                alt={authorName}
                onError={imageFallback}
                className="w-12 h-12 rounded-full object-cover bg-[#141414]"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[15px] font-bold text-white">{authorName}</span>
                  <VerifiedBadge dj={{ verified: true, subscriptionTier: 'pro' }} size={14} />
                </div>
                <p className="text-xs text-neutral-400">Event Update</p>
                <p className="text-xs text-neutral-500">{createdAgo}</p>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-base font-bold text-white">{eventTitle}</h3>
              <p className="text-[15px] leading-relaxed text-white/90 whitespace-pre-line">
                {fullDescription}
              </p>
            </div>

            <div className="relative aspect-[16/10] rounded-xl overflow-hidden bg-[#0D0D0D]">
              <img
                src={imageUrl}
                alt={eventTitle}
                onError={eventImageFallback}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
              <Link
                to={`/events/${event.id}`}
                onClick={onClose}
                className="inline-flex items-center gap-2 rounded-full bg-[#FFF559] text-black font-bold text-sm px-5 py-2.5"
              >
                <Ticket className="w-4 h-4" />
                Get Tickets
              </Link>
              <button
                type="button"
                onClick={() => onToggleBookmark(postKey)}
                className={cn(
                  'p-2 transition-colors',
                  isBookmarked ? 'text-[#FFF559]' : 'text-neutral-400 hover:text-white'
                )}
              >
                <Bookmark className={cn('w-5 h-5', isBookmarked && 'fill-[#FFF559]')} />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!mix) return null;

  const postKey = `mix:${mix.id}`;
  const djName = stripEmojis(mix.dj?.stageName || (mix as any).djName || 'DJ');
  const cleanTitle = stripEmojis(mix.title) || 'Mix';
  const djIdentifier =
    (mix.dj as any)?.user?.username ||
    (mix.dj as any)?.username ||
    mix.dj?.id ||
    (mix as any).djId ||
    '';
  const djAvatar = getAvatarImageUrl(mix.dj?.avatar);
  const coverUrl = getMediaUrl(mix.coverImage || (mix as any).cover, 800) || '/mix-placeholder.jpg';
  const createdAgo = mix.createdAt
    ? formatDistanceToNow(new Date(mix.createdAt), { addSuffix: true })
    : 'Recently';
  const liked = likeState?.liked ?? false;
  const likesCount = likeState?.likes ?? mix.likes ?? 0;
  const commentsCount = Math.max(
    comments.length,
    (mix as any)._count?.mixComments ?? (mix as any).commentsCount ?? 0
  );
  const playing = currentTrackId === mix.id && isPlaying;
  const fullDescription = (mix as any).description
    ? stripEmojis((mix as any).description)
    : `New ${mix.genre || 'DJ'} mix "${cleanTitle}" is now live on Deck Salone.\nListen to the full set and drop a comment below.`;

  const handleShare = async () => {
    const shareUrl = getMixShareUrl(mix as any);
    if (navigator.share) {
      try {
        await navigator.share({ title: `${cleanTitle} — ${djName}`, url: shareUrl });
        return;
      } catch {
        // user cancelled
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Mix link copied to clipboard');
    } catch {
      toast.info(shareUrl);
    }
  };

  return (
    <div className="fixed inset-0 z-[140] bg-black text-white flex flex-col">
      {/* Top Bar (← Post) */}
      <header className="flex items-center justify-between px-4 h-14 border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to Feed"
            className="p-1.5 -ml-1.5 text-white hover:text-[#FFF559] transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="text-[17px] font-bold">Post</h2>
        </div>

        <Link
          to={getMixUrl(mix as any)}
          onClick={onClose}
          className="text-xs font-semibold text-[#FFF559] hover:underline"
        >
          Open Mix
        </Link>
      </header>

      {/* Scrollable Full Post + Comments */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
          {/* Author */}
          <Link to={`/dj/${djIdentifier}`} onClick={onClose} className="flex items-center gap-3">
            <img
              src={djAvatar}
              alt={djName}
              onError={imageFallback}
              className="w-12 h-12 rounded-full object-cover bg-[#141414]"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[15px] font-bold text-white truncate">{djName}</span>
                {(mix.dj as any)?.verified && <VerifiedBadge dj={mix.dj as any} size={14} />}
              </div>
              <p className="text-xs text-neutral-400">{mix.genre || 'Mix Release'}</p>
              <p className="text-xs text-neutral-500">{createdAgo}</p>
            </div>
          </Link>

          {/* Complete Untruncated Description */}
          <div className="space-y-2">
            <h3 className="text-[16px] font-bold text-white">{cleanTitle}</h3>
            <p className="text-[15px] leading-relaxed text-white/95 whitespace-pre-line break-words">
              {fullDescription}
            </p>
          </div>

          {/* Media Player Artwork */}
          <div
            onClick={() => onPlayMix(mix)}
            className="relative aspect-[16/10] rounded-xl overflow-hidden bg-[#0D0D0D] cursor-pointer"
          >
            <img
              src={coverUrl}
              alt={cleanTitle}
              onError={mixImageFallback}
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPlayMix(mix);
              }}
              aria-label={playing ? 'Pause mix' : 'Play mix'}
              className="absolute bottom-3 right-3 w-12 h-12 rounded-full bg-white text-black flex items-center justify-center shadow-lg active:scale-95 transition-transform"
            >
              {playing ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>
          </div>

          {/* Engagement Bar */}
          <div className="flex items-center justify-between py-2 border-b border-white/[0.08] text-neutral-400">
            <div className="flex items-center gap-6 text-sm">
              <button
                type="button"
                onClick={() => {
                  if (!isAuthenticated) {
                    toast.info('Sign in to like mixes');
                    return;
                  }
                  likeMix(mix.id);
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 font-medium transition-colors',
                  liked ? 'text-[#FFF559]' : 'hover:text-white'
                )}
              >
                <Heart className={cn('w-4 h-4', liked && 'fill-[#FFF559] text-[#FFF559]')} />
                <span>{likesCount}</span>
              </button>

              <button
                type="button"
                onClick={() => inputRef.current?.focus()}
                className="inline-flex items-center gap-1.5 font-medium hover:text-white transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{commentsCount}</span>
              </button>

              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 font-medium hover:text-white transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onToggleBookmark(postKey)}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark post'}
              className={cn(
                'p-1 transition-colors',
                isBookmarked ? 'text-[#FFF559]' : 'text-neutral-400 hover:text-white'
              )}
            >
              <Bookmark className={cn('w-4 h-4', isBookmarked && 'fill-[#FFF559]')} />
            </button>
          </div>

          {/* Comments List */}
          <div className="space-y-4 pb-6">
            {commentsLoading ? (
              <div className="py-6 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-neutral-500" />
              </div>
            ) : comments.length === 0 ? (
              <p className="text-xs text-neutral-500 py-4 text-center">
                No comments yet. Be the first to share your thoughts.
              </p>
            ) : (
              comments.map((comment: any) => {
                const author =
                  comment.user?.djProfile?.stageName ||
                  comment.user?.name ||
                  comment.user?.username ||
                  'Listener';
                const avatar = getAvatarImageUrl(
                  comment.user?.djProfile?.avatar || comment.user?.avatar
                );
                return (
                  <div key={comment.id} className="flex items-start gap-3">
                    <img
                      src={avatar}
                      alt={author}
                      onError={imageFallback}
                      className="w-8 h-8 rounded-full object-cover bg-[#141414] shrink-0 mt-0.5"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-bold text-[#FFF559] truncate">{author}</span>
                        <span className="text-[11px] text-neutral-500 shrink-0">
                          {comment.createdAt
                            ? formatDistanceToNow(new Date(comment.createdAt), { addSuffix: true })
                            : ''}
                        </span>
                      </div>
                      <p className="text-sm text-white/90 mt-0.5 whitespace-pre-line break-words">
                        {comment.content}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Sticky Comment Input (Matches Screen 5) */}
      <form
        onSubmit={handlePostComment}
        className="border-t border-white/[0.08] bg-black px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0"
      >
        <div className="max-w-2xl mx-auto flex items-center gap-2 rounded-full bg-[#121212] border border-white/10 pl-4 pr-2 py-1.5">
          <input
            ref={inputRef}
            type="text"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Add a comment..."
            maxLength={1000}
            className="flex-1 bg-transparent text-sm text-white placeholder:text-neutral-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={submitting || !commentText.trim()}
            aria-label="Send comment"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#FFF559] hover:bg-white/10 disabled:opacity-40 transition-colors"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function Feed() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as FeedTab) || 'for-you';
  const [activeTab, setActiveTab] = useState<FeedTab>(initialTab);
  const [filterNewOnly, setFilterNewOnly] = useState(searchParams.get('newOnly') === '1');
  const [promoteMix, setPromoteMix] = useState<any | null>(null);
  const [selectedFullPost, setSelectedFullPost] = useState<SelectedFullPost | null>(null);
  const [bookmarks, setBookmarks] = useState<Set<string>>(() => loadBookmarks());

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (activeTab !== 'for-you') next.set('tab', activeTab);
    else next.delete('tab');
    if (filterNewOnly) next.set('newOnly', '1');
    else next.delete('newOnly');
    setSearchParams(next, { replace: true });
  }, [activeTab, filterNewOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  const { isAuthenticated } = useAuthStore();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const play = usePlayerStore((s) => s.play);
  const pause = usePlayerStore((s) => s.pause);
  const setQueue = usePlayerStore((s) => s.setQueue);
  const djsQuery = useDJs({ limit: 20 });
  const mixesQuery = useMixes({ limit: 20 });
  const eventsQuery = useEvents({ limit: 20 });
  const trendingQuery = useTrendingMixes(20);
  const { data: followingDjs = [] } = useFollowing();

  const { data: recommendedDjs } = useRecommendedDjs(8);
  const { data: forYouPlaylists } = useForYouPlaylists(
    activeTab === 'for-you' || activeTab === 'playlists'
  );
  const { data: feedStats, markFeedAsSeen, isMarkingSeen } = useFeedStats();

  const [followedDjIds, setFollowedDjIds] = useState<Set<string>>(new Set());
  const [pendingFollowIds, setPendingFollowIds] = useState<Set<string>>(new Set());
  const queryClient = useQueryClient();

  useEffect(() => {
    if (Array.isArray(followingDjs) && followingDjs.length > 0) {
      setFollowedDjIds(new Set(followingDjs.map((d: any) => d.djId || d.id)));
    }
  }, [followingDjs]);

  const { data: playlists = [], isLoading: playlistsLoading } = useQuery<FeedPlaylist[]>({
    queryKey: ['feedPlaylists'],
    queryFn: async ({ signal }) => {
      const [officialRes, smartRes] = await Promise.all([
        api.get('/official-playlists', { signal }).catch(() => ({ data: { data: [] } })),
        api.get('/smart-playlists', { signal }).catch(() => ({ data: { data: [] } })),
      ]);
      const official = officialRes.data?.data || [];
      const smart = smartRes.data?.data || [];
      return [...official, ...smart];
    },
    enabled: activeTab === 'playlists' || activeTab === 'for-you',
    staleTime: 1000 * 60 * 5,
  });

  const djs = ((djsQuery.data as { data?: FeedDJ[] } | undefined)?.data) || [];
  const rawMixes = ((mixesQuery.data as { data?: FeedMix[] } | undefined)?.data) || [];
  const rawEvents = ((eventsQuery.data as { data?: FeedEvent[] } | undefined)?.data) || [];
  const trending = (trendingQuery.data as FeedMix[]) || [];

  const lastVisitDate = useMemo(() => {
    return feedStats?.since
      ? new Date(feedStats.since)
      : new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  }, [feedStats?.since]);

  const mixes = useMemo(() => {
    if (!filterNewOnly) return rawMixes;
    return rawMixes.filter((m) => m.createdAt && new Date(m.createdAt) > lastVisitDate);
  }, [rawMixes, filterNewOnly, lastVisitDate]);

  const events = useMemo(() => {
    if (!filterNewOnly) return rawEvents;
    return rawEvents.filter((e) => e.createdAt && new Date(e.createdAt) > lastVisitDate);
  }, [rawEvents, filterNewOnly, lastVisitDate]);

  const followingMixes = useMemo(() => {
    if (followedDjIds.size === 0) return [];
    return mixes.filter((m) => {
      const djId = m.dj?.id || (m as any).djId;
      return djId && followedDjIds.has(djId);
    });
  }, [mixes, followedDjIds]);

  const newDropsCount = feedStats?.totalNewDrops || 0;

  const handleToggleBookmark = (postKey: string) => {
    setBookmarks((prev) => {
      const next = new Set(prev);
      if (next.has(postKey)) {
        next.delete(postKey);
        toast.info('Removed from bookmarks');
      } else {
        next.add(postKey);
        toast.success('Saved to bookmarks');
      }
      saveBookmarks(next);
      return next;
    });
  };

  const handlePlayFeedMix = (mix: FeedMix, sourceList: FeedMix[] = mixes) => {
    const track = toMixTrack(mix);
    if (currentTrack?.id === track.id) {
      if (isPlaying) pause();
      else play();
      return;
    }
    const queueTracks = sourceList.map(toMixTrack);
    setQueue(queueTracks);
    play(track);
  };

  const handleFollowDj = async (djId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isAuthenticated) {
      toast.error('Please login to follow DJs and customize your feed.');
      return;
    }
    if (pendingFollowIds.has(djId)) return;

    const wasFollowing = followedDjIds.has(djId);
    setFollowedDjIds((prev) => {
      const next = new Set(prev);
      if (wasFollowing) next.delete(djId);
      else next.add(djId);
      return next;
    });
    setPendingFollowIds((prev) => new Set(prev).add(djId));

    try {
      if (wasFollowing) {
        await api.delete(`/djs/${djId}/follow`);
        toast.info('Unfollowed DJ');
      } else {
        await api.post(`/djs/${djId}/follow`);
        toast.success('Following DJ');
      }
      queryClient.invalidateQueries({ queryKey: ['djs'] });
      queryClient.invalidateQueries({ queryKey: ['recommended-djs'] });
      queryClient.invalidateQueries({ queryKey: ['dj-follow-status'] });
    } catch (error) {
      setFollowedDjIds((prev) => {
        const next = new Set(prev);
        if (wasFollowing) next.add(djId);
        else next.delete(djId);
        return next;
      });
      toast.error(
        (wasFollowing ? 'Could not unfollow: ' : 'Could not follow: ') +
          getApiErrorMessage(error, 'Unknown error')
      );
    } finally {
      setPendingFollowIds((prev) => {
        const next = new Set(prev);
        next.delete(djId);
        return next;
      });
    }
  };

  const handleMarkSeen = () => {
    markFeedAsSeen();
    setFilterNewOnly(false);
    toast.success('Feed updates marked as seen');
  };

  const isLoading =
    (activeTab === 'djs' && djsQuery.isLoading) ||
    (activeTab === 'mixes' && mixesQuery.isLoading) ||
    (activeTab === 'events' && eventsQuery.isLoading) ||
    (activeTab === 'trending' && trendingQuery.isLoading) ||
    (activeTab === 'playlists' && playlistsLoading) ||
    ((activeTab === 'for-you' || activeTab === 'following') &&
      (djsQuery.isLoading || mixesQuery.isLoading || eventsQuery.isLoading));

  const showSkeleton = useDelayedLoading(isLoading);

  return (
    <div className="bg-black text-white pb-8">
      <SEOHead
        title="Feed"
        description="Explore the latest DJ mix drops, event updates, and music community posts on Deck Salone."
      />

      {/* Sticky Feed Tabs (Following | For You | Trending) */}
      <section className="sticky sticky-below-header z-20 bg-black/95 backdrop-blur-md border-b border-white/[0.08] pt-3">
        <div className="max-w-2xl mx-auto px-4">
          <div className="flex items-center justify-between gap-4 mb-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Feed</h1>
            {newDropsCount > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFilterNewOnly((prev) => !prev)}
                  className={cn(
                    'px-3 py-1 rounded-full text-xs font-semibold transition-colors flex items-center gap-1',
                    filterNewOnly
                      ? 'bg-[#FFF559] text-black'
                      : 'bg-[#141414] text-[#FFF559] border border-[#FFF559]/40'
                  )}
                >
                  <Filter className="w-3 h-3" />
                  +{newDropsCount} New
                </button>
                <button
                  type="button"
                  onClick={handleMarkSeen}
                  disabled={isMarkingSeen}
                  className="p-1.5 rounded-full text-neutral-400 hover:text-[#FFF559]"
                  title="Mark seen"
                >
                  <CheckCheck className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 text-center">
            {primaryTabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    'pb-3 text-sm font-semibold border-b-2 transition-colors',
                    isActive
                      ? 'border-[#FFF559] text-[#FFF559]'
                      : 'border-transparent text-neutral-400 hover:text-white'
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Secondary Filter Pills (All Posts, Mixes, DJs, Events, Playlists) */}
      <div className="max-w-2xl mx-auto px-4 pt-3.5 pb-1">
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide">
          {filterPills.map((pill) => {
            const Icon = pill.icon;
            const active = activeTab === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => setActiveTab(pill.key)}
                className={cn(
                  'shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors',
                  active
                    ? 'bg-[#FFF559] text-black'
                    : 'bg-[#141414] text-neutral-300 hover:text-white'
                )}
              >
                {Icon && <Icon className="w-3.5 h-3.5" />}
                <span>{pill.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Feed Stream */}
      <section className="max-w-2xl mx-auto px-4">
        {isLoading ? (
          showSkeleton ? (
            <div className="pt-4">
              <FeedSectionSkeleton sections={2} />
            </div>
          ) : null
        ) : activeTab === 'following' ? (
          <div>
            {followingMixes.length > 0 ? (
              followingMixes.map((mix) => (
                <FeedPost
                  key={mix.id}
                  mix={mix}
                  onPlayMix={(m) => handlePlayFeedMix(m, followingMixes)}
                  isCurrent={currentTrack?.id === mix.id}
                  isPlaying={isPlaying}
                  isBookmarked={bookmarks.has(`mix:${mix.id}`)}
                  onToggleBookmark={handleToggleBookmark}
                  onOpenFull={setSelectedFullPost}
                />
              ))
            ) : (
              <div className="py-10 text-center space-y-5">
                <p className="text-sm text-neutral-300">
                  Follow DJs to see their newest mixes and updates in your feed.
                </p>
                {recommendedDjs && recommendedDjs.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                    {recommendedDjs.slice(0, 4).map((dj) => {
                      const isFollowed = followedDjIds.has(dj.id);
                      return (
                        <div
                          key={dj.id}
                          className="rounded-xl bg-[#0D0D0D] border border-white/[0.08] p-3 flex flex-col items-center text-center"
                        >
                          <Link to={`/dj/${dj.slug || dj.id}`}>
                            <img
                              src={getAvatarImageUrl(dj.avatar)}
                              alt={dj.stageName}
                              onError={imageFallback}
                              className="w-14 h-14 rounded-full object-cover mb-2"
                            />
                          </Link>
                          <p className="text-xs font-semibold text-white truncate max-w-full">
                            {stripEmojis(dj.stageName)}
                          </p>
                          <button
                            type="button"
                            onClick={(e) => handleFollowDj(dj.id, e)}
                            className={cn(
                              'mt-2.5 w-full py-1.5 rounded-full text-xs font-semibold transition-colors flex items-center justify-center gap-1',
                              isFollowed
                                ? 'bg-white/10 text-neutral-300'
                                : 'bg-[#FFF559] text-black'
                            )}
                          >
                            {isFollowed ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5" /> Following
                              </>
                            ) : (
                              <>
                                <UserPlus className="w-3.5 h-3.5" /> Follow
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : activeTab === 'for-you' ? (
          <div>
            {mixes.slice(0, 3).map((mix) => (
              <FeedPost
                key={mix.id}
                mix={mix}
                onPlayMix={(m) => handlePlayFeedMix(m, mixes)}
                isCurrent={currentTrack?.id === mix.id}
                isPlaying={isPlaying}
                isBookmarked={bookmarks.has(`mix:${mix.id}`)}
                onToggleBookmark={handleToggleBookmark}
                onOpenFull={setSelectedFullPost}
              />
            ))}

            {events[0] && (
              <FeedPost
                event={events[0]}
                isBookmarked={bookmarks.has(`event:${events[0].id}`)}
                onToggleBookmark={handleToggleBookmark}
                onOpenFull={setSelectedFullPost}
              />
            )}

            {mixes.slice(3, 8).map((mix) => (
              <FeedPost
                key={mix.id}
                mix={mix}
                onPlayMix={(m) => handlePlayFeedMix(m, mixes)}
                isCurrent={currentTrack?.id === mix.id}
                isPlaying={isPlaying}
                isBookmarked={bookmarks.has(`mix:${mix.id}`)}
                onToggleBookmark={handleToggleBookmark}
                onOpenFull={setSelectedFullPost}
              />
            ))}

            {events[1] && (
              <FeedPost
                event={events[1]}
                isBookmarked={bookmarks.has(`event:${events[1].id}`)}
                onToggleBookmark={handleToggleBookmark}
                onOpenFull={setSelectedFullPost}
              />
            )}

            {/* Recommended DJs Strip */}
            {recommendedDjs && recommendedDjs.length > 0 && (
              <div className="pt-6 space-y-3">
                <SectionHeader
                  title="Suggested DJs to Follow"
                  action={{ label: 'See All', to: '/discover' }}
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {recommendedDjs.slice(0, 4).map((dj) => {
                    const isFollowed = followedDjIds.has(dj.id);
                    return (
                      <div
                        key={dj.id}
                        className="rounded-xl bg-[#0D0D0D] border border-white/[0.08] p-3.5 flex flex-col items-center text-center"
                      >
                        <Link to={`/dj/${dj.slug || dj.id}`}>
                          <img
                            src={getAvatarImageUrl(dj.avatar)}
                            alt={dj.stageName}
                            onError={imageFallback}
                            className="w-16 h-16 rounded-full object-cover mb-2"
                          />
                        </Link>
                        <Link
                          to={`/dj/${dj.slug || dj.id}`}
                          className="text-xs font-semibold text-white hover:text-[#FFF559] truncate max-w-full"
                        >
                          {stripEmojis(dj.stageName)}
                        </Link>
                        <button
                          type="button"
                          onClick={(e) => handleFollowDj(dj.id, e)}
                          className={cn(
                            'mt-2.5 w-full py-1.5 rounded-full text-xs font-semibold transition-colors',
                            isFollowed ? 'bg-white/10 text-neutral-300' : 'bg-[#FFF559] text-black'
                          )}
                        >
                          {isFollowed ? 'Following' : 'Follow'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : activeTab === 'trending' ? (
          <div>
            {trending.length > 0 ? (
              trending.map((mix) => (
                <FeedPost
                  key={mix.id}
                  mix={mix}
                  onPlayMix={(m) => handlePlayFeedMix(m, trending)}
                  isCurrent={currentTrack?.id === mix.id}
                  isPlaying={isPlaying}
                  isBookmarked={bookmarks.has(`mix:${mix.id}`)}
                  onToggleBookmark={handleToggleBookmark}
                  onOpenFull={setSelectedFullPost}
                />
              ))
            ) : (
              <div className="py-12 text-center text-neutral-500 text-sm">
                No trending mixes found right now.
              </div>
            )}
          </div>
        ) : activeTab === 'mixes' ? (
          <div className="pt-4 space-y-3.5">
            {mixes.map((mix, i) => (
              <MixFeedRow
                key={mix.id}
                mix={mix}
                index={i}
                rank={i + 1}
                variant="waveform"
                onOpenPromote={(m) => setPromoteMix(m)}
              />
            ))}
          </div>
        ) : activeTab === 'djs' ? (
          <div className="pt-4 grid grid-cols-2 sm:grid-cols-3 gap-4">
            {djs.map((dj, i) => (
              <DjFeedRow key={dj.id} dj={dj} index={i} />
            ))}
          </div>
        ) : activeTab === 'playlists' ? (
          <div className="pt-4 grid grid-cols-2 sm:grid-cols-3 gap-4">
            {(playlists.length > 0 ? playlists : forYouPlaylists || []).map((pl, i) => (
              <PlaylistFeedRow key={pl.id} playlist={pl} index={i} />
            ))}
          </div>
        ) : (
          <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {events.map((ev, i) => (
              <EventFeedRow key={ev.id} event={ev} index={i} />
            ))}
          </div>
        )}
      </section>

      {selectedFullPost && (
        <FullPostOverlay
          post={selectedFullPost}
          onClose={() => setSelectedFullPost(null)}
          onPlayMix={(m) => handlePlayFeedMix(m, activeTab === 'trending' ? trending : mixes)}
          currentTrackId={currentTrack?.id}
          isPlaying={isPlaying}
          isBookmarked={bookmarks.has(
            selectedFullPost.mix
              ? `mix:${selectedFullPost.mix.id}`
              : `event:${selectedFullPost.event?.id}`
          )}
          onToggleBookmark={handleToggleBookmark}
        />
      )}

      {promoteMix && (
        <ReachListenersModal
          isOpen={!!promoteMix}
          onClose={() => setPromoteMix(null)}
          mix={promoteMix}
          onPromoted={() => {
            setPromoteMix(null);
            mixesQuery.refetch();
          }}
        />
      )}
    </div>
  );
}
