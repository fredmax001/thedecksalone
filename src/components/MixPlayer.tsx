import React, { useEffect, useCallback, useRef, useState, useMemo, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  Heart,
  X,
  Maximize2,
  Repeat,
  Repeat1,
  Shuffle,
  ChevronDown,
  ListPlus,
  MessageSquare,
  Cast,
  MoreVertical,
  Share2,
  Download,
  ListMusic,
  Info,
  Clock,
  Gauge,
  Loader2,
  RotateCcw,
  Check,
  User,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ImpactStyle } from '@capacitor/haptics';
import api, { downloadMixFile, getMediaUrl } from '@/lib/api';
import { cn, mixImageFallback } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import {
  usePlayerStore,
  computeCanGoNext,
  computeCanGoPrev,
  type MixTrack,
} from '@/stores/playerStore';
import { audioEngine } from '@/lib/audioEngine';
import { isIosWebBrowser } from '@/lib/nativeAudioBridge';
import { getMixShareUrl, getMixUrl } from '@/lib/slug';
import { triggerHaptic } from '@/lib/haptics';
import AddToPlaylistModal from '@/components/AddToPlaylistModal';
import { useLikeMix, useMixLike } from '@/hooks/useMixes';

function isEmbedSource(source?: string, audioUrl?: string): boolean {
  const sourceLower = (source || '').toLowerCase();
  if (sourceLower === 'hearthis') return false;

  const knownEmbed = ['youtube', 'soundcloud', 'mixcloud'];
  if (knownEmbed.includes(sourceLower)) return true;
  if (!audioUrl) return false;
  const url = audioUrl.toLowerCase();
  return (
    url.includes('soundcloud.com') ||
    url.includes('youtube.com') ||
    url.includes('youtu.be') ||
    url.includes('mixcloud.com')
  );
}

function getNormalizedEmbedUrl(audioUrl?: string): string {
  if (!audioUrl) return '';
  const url = audioUrl.trim();

  // SoundCloud URLs
  if (url.includes('soundcloud.com') && !url.includes('w.soundcloud.com/player')) {
    return `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&color=%23f4e059&auto_play=true&show_artwork=true`;
  }

  // YouTube URLs
  if (url.includes('youtube.com/watch?v=')) {
    const v = url.split('watch?v=')[1]?.split('&')[0];
    if (v) return `https://www.youtube.com/embed/${v}?autoplay=1`;
  } else if (url.includes('youtu.be/')) {
    const v = url.split('youtu.be/')[1]?.split('?')[0];
    if (v) return `https://www.youtube.com/embed/${v}?autoplay=1`;
  }

  return url;
}

function formatTime(seconds: number): string {
  if (!seconds || isNaN(seconds) || seconds < 0) return '00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ */
/*  Modern Progress Bar with Waveform Preview (Desktop Mini Player)   */
/* ------------------------------------------------------------------ */
const ModernProgressBar = memo(function ModernProgressBar({
  progress,
  onSeek,
  currentTime,
  duration,
}: {
  progress: number;
  onSeek: (pct: number) => void;
  currentTime: number;
  duration: number;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [hoverPct, setHoverPct] = useState(0);

  const waveRef = useRef<number[]>([]);
  if (waveRef.current.length === 0) {
    waveRef.current = Array.from({ length: 80 }, (_, i) => {
      const base = Math.sin(i * 0.4) * 0.5 + 0.5;
      return base * 0.6 + Math.random() * 0.4;
    });
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!barRef.current) return;
    const rect = barRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverPct(pct);
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!barRef.current) return;
    const rect = barRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(pct);
  };

  return (
    <div className="w-full flex items-center gap-3">
      <span className="text-[0.625rem] font-mono text-text-muted/70 w-10 text-right tabular-nums">
        {formatTime(currentTime)}
      </span>
      <div
        ref={barRef}
        className="flex-1 relative h-8 cursor-pointer group"
        onMouseMove={handleMouseMove}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={handleClick}
      >
        {/* Waveform background */}
        <div className="absolute inset-0 flex items-center gap-[1px] pointer-events-none">
          {waveRef.current.map((height, i) => {
            const barProgress = i / waveRef.current.length;
            const isPlayed = barProgress < progress;
            const isHover = hovered && barProgress < hoverPct;
            return (
              <div
                key={i}
                className="flex-1 rounded-full transition-all duration-100"
                style={{
                  height: `${height * 24}px`,
                  backgroundColor: isPlayed
                    ? '#f4e059'
                    : isHover
                    ? 'rgba(244,224,89,0.4)'
                    : 'rgba(255,255,255,0.08)',
                  opacity: isPlayed ? 1 : 0.5,
                }}
              />
            );
          })}
        </div>
        {/* Progress line overlay */}
        <div className="absolute inset-0 flex items-center pointer-events-none">
          <div className="h-[2px] bg-gold/30 rounded-full relative w-full">
            <div
              className="h-full bg-gold rounded-full relative"
              style={{ width: `${progress * 100}%` }}
            >
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)] opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </div>
        </div>
        {/* Hover tooltip */}
        {hovered && (
          <div
            className="absolute -top-6 bg-black/90 border border-white/10 px-2 py-0.5 rounded text-[0.625rem] font-mono text-white/80 pointer-events-none transform -translate-x-1/2"
            style={{ left: `${hoverPct * 100}%` }}
          >
            {formatTime(hoverPct * duration)}
          </div>
        )}
      </div>
      <span className="text-[0.625rem] font-mono text-text-muted/70 w-10 tabular-nums">
        {formatTime(duration)}
      </span>
    </div>
  );
});

/* ------------------------------------------------------------------ */
/*  Upgraded Expanded Waveform Visualizer & Seekbar                   */
/* ------------------------------------------------------------------ */
const ExpandedWaveform = memo(function ExpandedWaveform({
  isPlaying,
  progress,
  onSeek,
}: {
  isPlaying: boolean;
  progress: number;
  onSeek: (pct: number) => void;
}) {
  const barCount = 58;
  const containerRef = useRef<HTMLDivElement>(null);

  // Frequency silhouette: realistic DJ set audio waveform curve
  const baseHeights = useMemo(() => {
    return Array.from({ length: barCount }, (_, i) => {
      const x = i / barCount;
      // Multi-layer waveform simulation
      const wave =
        Math.sin(x * Math.PI * 4) * 0.32 +
        Math.sin(x * Math.PI * 8) * 0.22 +
        Math.cos(x * Math.PI * 2.2) * 0.25 +
        0.58;
      const noise = ((i * 17 + 5) % 23) / 52;
      const normalized = Math.max(0.18, Math.min(1, wave * 0.72 + noise * 0.35));
      return Math.round(normalized * 36) + 8; // 8px to 44px
    });
  }, [barCount]);

  const [dynamicHeights, setDynamicHeights] = useState<number[]>(baseHeights);

  useEffect(() => {
    if (!isPlaying) {
      setDynamicHeights(baseHeights);
      return;
    }
    const interval = setInterval(() => {
      setDynamicHeights((prev) =>
        prev.map((_h, i) => {
          const barPct = i / barCount;
          const distToPlayhead = Math.abs(barPct - progress);
          if (distToPlayhead < 0.16) {
            const jitter = (Math.random() - 0.5) * 8;
            return Math.max(8, Math.min(46, baseHeights[i] + jitter));
          }
          return baseHeights[i];
        })
      );
    }, 90);
    return () => clearInterval(interval);
  }, [isPlaying, progress, baseHeights, barCount]);

  const updateSeek = (clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(pct);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    updateSeek(e.clientX);
    const onMove = (me: MouseEvent) => updateSeek(me.clientX);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches[0]) updateSeek(e.touches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches[0]) updateSeek(e.touches[0].clientX);
  };

  return (
    <div
      ref={containerRef}
      className="relative flex items-center h-[52px] w-full cursor-pointer select-none py-2 px-1 touch-none group"
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
    >
      <div className="flex items-center justify-between w-full h-full gap-[3px]">
        {dynamicHeights.map((h, i) => {
          const barProgress = i / barCount;
          const isPlayed = barProgress <= progress;
          return (
            <div
              key={i}
              className="flex-1 rounded-full transition-colors duration-150"
              style={{
                height: `${h}px`,
                backgroundColor: isPlayed ? '#f4e059' : 'rgba(255, 255, 255, 0.22)',
                opacity: isPlayed ? 1 : 0.7,
                boxShadow: isPlayed ? '0 0 6px rgba(244, 224, 89, 0.35)' : 'none',
              }}
            />
          );
        })}
      </div>

      {/* Floating White Circular Playhead Thumb with Golden Rim */}
      <div
        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.95),0_0_18px_rgba(244,224,89,0.85)] border-2 border-[#f4e059] pointer-events-none transition-transform duration-75"
        style={{ left: `${Math.max(1, Math.min(99, progress * 100))}%` }}
      />
    </div>
  );
});

/* ------------------------------------------------------------------ */
/*  Main MixPlayer Component                                          */
/* ------------------------------------------------------------------ */
export default function MixPlayer() {
  const {
    currentTrack,
    isPlaying,
    playbackStatus,
    errorMessage,
    volume,
    isMuted,
    playbackRate,
    progress,
    currentTime,
    duration,
    queue,
    currentIndex,
    shuffle,
    repeatMode,
    playHistory,
    play,
    pause,
    togglePlay,
    seekTo,
    next,
    prev,
    toggleShuffle,
    cycleRepeatMode,
    setPlaybackRate,
    setVolume,
    setMuted,
    setQueue,
    close,
  } = usePlayerStore();

  const navigate = useNavigate();

  // Full Player Modal & Feature Drawers
  const [isExpanded, setIsExpanded] = useState(false);
  const [showPlaylistModal, setShowPlaylistModal] = useState(false);
  const [showQueueModal, setShowQueueModal] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showTimerModal, setShowTimerModal] = useState(false);
  const [showCastModal, setShowCastModal] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  // Playback Features
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | 'end' | null>(null);
  const [sleepTimerRemaining, setSleepTimerRemaining] = useState<number | null>(null);
  const [downloading, setDownloading] = useState(false);

  // Likes Integration
  const [localLiked, setLocalLiked] = useState(false);
  const { mutate: mutateLike, isPending: isLikePending } = useLikeMix();
  const { data: likeState } = useMixLike(currentTrack?.id || '', currentTrack?.likes || 0);
  const isLiked = likeState ? likeState.liked : localLiked;

  const embed = currentTrack ? isEmbedSource(currentTrack.audioSource, currentTrack.audioUrl) : false;
  const effectiveDuration = duration > 0 ? duration : (currentTrack?.duration || 0);
  const isBusyLoading = playbackStatus === 'loading' || playbackStatus === 'buffering';
  const iosBrowserVolumeLocked = useMemo(() => isIosWebBrowser(), []);

  const canNext = useMemo(
    () => computeCanGoNext({ currentTrack, queue, currentIndex, shuffle, repeatMode }),
    [currentTrack, queue, currentIndex, shuffle, repeatMode]
  );
  const canPrev = useMemo(
    () => computeCanGoPrev({ currentTrack, queue, currentIndex, repeatMode, playHistory }),
    [currentTrack, queue, currentIndex, repeatMode, playHistory]
  );

  // Listen for the custom window event so we hook into existing play triggers
  useEffect(() => {
    const handlePlayMix = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && typeof detail === 'object' && 'track' in detail) {
        const { track, queue: newQueue } = detail as { track: MixTrack; queue?: MixTrack[] };
        if (newQueue && newQueue.length > 1) {
          setQueue(newQueue);
        }
        play(track);
      } else {
        play(detail as MixTrack);
      }
    };
    window.addEventListener('play-mix', handlePlayMix);
    return () => window.removeEventListener('play-mix', handlePlayMix);
  }, [play, setQueue]);

  // Handle document title updates
  useEffect(() => {
    if (currentTrack && isPlaying) {
      document.title = `▶ ${currentTrack.title} | Deck Salone`;
    } else if (document.title.startsWith('▶ ')) {
      document.title = 'Deck Salone';
    }
  }, [currentTrack, isPlaying]);

  // Reset local optimistic like state on track change
  useEffect(() => {
    setLocalLiked(false);
  }, [currentTrack?.id]);

  // Sleep Timer Countdown Loop
  useEffect(() => {
    if (sleepTimerRemaining === null) return;
    if (sleepTimerRemaining <= 0) {
      pause();
      setSleepTimerMinutes(null);
      setSleepTimerRemaining(null);
      toast.info('Sleep timer finished — playback paused.');
      return;
    }
    const timer = setInterval(() => {
      setSleepTimerRemaining((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearInterval(timer);
  }, [sleepTimerRemaining, pause]);

  // End of track timer mode
  useEffect(() => {
    if (sleepTimerMinutes === 'end' && progress >= 0.99) {
      pause();
      setSleepTimerMinutes(null);
      toast.info('Track ended — playback paused.');
    }
  }, [sleepTimerMinutes, progress, pause]);

  const handleSeek = useCallback(
    (pct: number) => {
      if (!currentTrack || embed) return;
      const clampedPct = Math.max(0, Math.min(1, pct));
      const newTime = clampedPct * effectiveDuration;
      seekTo(newTime);
    },
    [currentTrack, embed, effectiveDuration, seekTo]
  );

  const togglePlayHandler = useCallback(() => {
    triggerHaptic(ImpactStyle.Light);
    togglePlay();
  }, [togglePlay]);

  const handleNext = useCallback(() => {
    if (!canNext) return;
    triggerHaptic(ImpactStyle.Light);
    next();
  }, [canNext, next]);

  const handlePrev = useCallback(() => {
    if (!canPrev) return;
    triggerHaptic(ImpactStyle.Light);
    prev();
  }, [canPrev, prev]);

  const handleToggleShuffle = useCallback(() => {
    triggerHaptic(ImpactStyle.Light);
    toggleShuffle();
  }, [toggleShuffle]);

  const handleCycleRepeat = useCallback(() => {
    triggerHaptic(ImpactStyle.Light);
    cycleRepeatMode();
  }, [cycleRepeatMode]);

  const toggleMute = useCallback(() => {
    triggerHaptic(ImpactStyle.Light);
    setMuted(!isMuted);
  }, [isMuted, setMuted]);

  // Like Set Handler
  const handleLike = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      triggerHaptic(ImpactStyle.Medium);
      if (!useAuthStore.getState().isAuthenticated) {
        toast.info('Sign in to like mixes');
        return;
      }
      if (isLikePending) return;
      if (currentTrack?.id) {
        mutateLike(currentTrack.id);
      }
      setLocalLiked((prev) => !prev);
    },
    [currentTrack?.id, isLikePending, mutateLike]
  );

  // Share Set Handler
  const handleShare = useCallback(
    async (e?: React.MouseEvent) => {
      e?.stopPropagation();
      triggerHaptic(ImpactStyle.Light);
      if (!currentTrack) return;
      const url = getMixShareUrl(currentTrack as any);
      if (navigator.share) {
        try {
          await navigator.share({
            title: `${currentTrack.title} by ${currentTrack.dj} — Deck Salone`,
            text: `Listen to ${currentTrack.title} on Deck Salone`,
            url,
          });
          return;
        } catch (_) {}
      }
      try {
        await navigator.clipboard.writeText(url);
        toast.success('Mix link copied to clipboard!');
      } catch {
        toast.info(url);
      }
    },
    [currentTrack]
  );

  // Download Handler
  const handleDownload = useCallback(
    async (e?: React.MouseEvent) => {
      e?.stopPropagation();
      triggerHaptic(ImpactStyle.Medium);
      if (!currentTrack) return;
      try {
        setDownloading(true);
        toast.info(`Preparing download for "${currentTrack.title}"...`);
        const res = await api.post(`/mixes/${currentTrack.id}/download`).catch(() => null);
        const downloadEndpoint = res?.data?.downloadUrl || `/api/mixes/${currentTrack.id}/download-file`;
        await downloadMixFile(downloadEndpoint, currentTrack.audioUrl, `${currentTrack.title}.mp3`);
        toast.success(`Download started for "${currentTrack.title}"`);
      } catch {
        if (currentTrack.audioUrl) {
          const a = document.createElement('a');
          a.href = currentTrack.audioUrl;
          a.download = `${currentTrack.title}.mp3`;
          a.target = '_blank';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          toast.success(`Downloading "${currentTrack.title}"`);
        } else {
          toast.error('Unable to download mix audio');
        }
      } finally {
        setDownloading(false);
      }
    },
    [currentTrack]
  );

  // Speed Cycle Handler
  const cyclePlaybackSpeed = useCallback(() => {
    triggerHaptic(ImpactStyle.Light);
    const speeds = [1.0, 1.25, 1.5, 2.0, 0.8];
    const currentIdx = speeds.indexOf(playbackRate);
    const nextSpeed = speeds[(currentIdx === -1 ? 0 : currentIdx + 1) % speeds.length];
    setPlaybackRate(nextSpeed);
    toast.info(`Playback speed set to ${nextSpeed}x`);
  }, [playbackRate, setPlaybackRate]);

  // Cast / Airplay Handler
  const handleCast = useCallback(() => {
    triggerHaptic(ImpactStyle.Light);
    const audio = audioEngine.getAudioElement() as any;
    if (audio?.webkitShowPlaybackTargetPicker) {
      audio.webkitShowPlaybackTargetPicker();
      return;
    }
    if (audio?.remote?.prompt) {
      audio.remote.prompt().catch(() => {
        setShowCastModal(true);
      });
      return;
    }
    setShowCastModal(true);
  }, []);

  // Sleep Timer Selection Handler
  const handleSelectTimer = useCallback((mins: number | 'end' | null) => {
    triggerHaptic(ImpactStyle.Medium);
    setSleepTimerMinutes(mins);
    if (mins === null) {
      setSleepTimerRemaining(null);
      toast.info('Sleep timer cancelled');
    } else if (mins === 'end') {
      setSleepTimerRemaining(null);
      toast.success('Sleep timer: Will pause at the end of this track');
    } else {
      setSleepTimerRemaining(mins * 60);
      toast.success(`Sleep timer set for ${mins} minutes`);
    }
    setShowTimerModal(false);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const syncPlayerHeight = () => {
      if (!currentTrack || isExpanded) {
        root.style.setProperty('--mini-player-height', '0px');
      } else {
        root.style.setProperty('--mini-player-height', window.innerWidth >= 768 ? '80px' : '76px');
      }
    };
    syncPlayerHeight();
    window.addEventListener('resize', syncPlayerHeight);
    return () => {
      window.removeEventListener('resize', syncPlayerHeight);
      root.style.setProperty('--mini-player-height', '0px');
    };
  }, [currentTrack, isExpanded]);

  if (!currentTrack) return null;

  return (
    <>
      {/* ─── MINI PLAYER (Docked Bottom Pill on Mobile / Full Bar on Desktop) ─── */}
      {!isExpanded && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className={cn(
            'mini-player-container fixed left-0 right-0 z-[45] transition-all duration-300',
            // Mobile: floating capsule above bottom navigation + any sticky CTA
            // Desktop: sleek bar docked at viewport bottom
            'bottom-[calc(var(--bottom-nav-height,0px)+var(--sticky-cta-height,0px)+env(safe-area-inset-bottom,0px)+8px)] h-[68px] mx-3 mb-1 rounded-2xl border border-[#f4e059]/30 bg-[#121214]/95 backdrop-blur-2xl shadow-[0_12px_40px_rgba(0,0,0,0.85)] md:bottom-0 md:h-[80px] md:mx-0 md:mb-0 md:rounded-none md:border-t md:border-x-0 md:border-b-0 md:border-[#f4e059]/20 md:bg-[#0c0c0e]/95'
          )}
        >
          {/* Top thin progress line on mobile */}
          <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-white/10 rounded-t-2xl md:hidden overflow-hidden">
            <div
              className="h-full bg-[#f4e059] shadow-[0_0_8px_rgba(244,224,89,0.8)] transition-all duration-100"
              style={{ width: `${progress * 100}%` }}
            />
          </div>

          <div className="relative flex items-center h-full px-3.5 md:px-6 max-w-7xl mx-auto">
            {/* Left: Artwork + Title + Artist (Click to Expand) */}
            <div
              className="flex items-center gap-3 flex-1 md:flex-initial md:w-[30%] min-w-0 cursor-pointer"
              onClick={() => setIsExpanded(true)}
            >
              <div className="relative flex-shrink-0 group">
                <img
                  src={getMediaUrl(currentTrack.cover, 200) || getMediaUrl('/mix-placeholder.jpg')}
                  alt={currentTrack.title}
                  onError={mixImageFallback}
                  className="w-11 h-11 md:w-14 md:h-14 rounded-xl object-cover shadow-md border border-white/10"
                />
                {isPlaying && (
                  <div className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-[#f4e059] rounded-full border-2 border-black" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs md:text-sm font-bold text-white truncate leading-tight hover:text-[#f4e059] transition-colors">
                  {currentTrack.title}
                </p>
                <p className="text-[0.6875rem] md:text-xs text-[#f4e059] font-medium truncate mt-0.5">
                  {currentTrack.dj}
                </p>
              </div>
            </div>

            {/* Center: Desktop Controls + Waveform */}
            <div className="hidden md:flex flex-col items-center flex-1 px-6 min-w-0">
              {embed ? (
                <iframe
                  src={getNormalizedEmbedUrl(currentTrack.audioUrl)}
                  title={`${currentTrack.title} player`}
                  width="100%"
                  height="64"
                  scrolling="no"
                  frameBorder="0"
                  allow="autoplay; clipboard-write; encrypted-media; fullscreen"
                  className="rounded-xl max-w-md bg-black/40 border border-white/10"
                />
              ) : (
                <div className="w-full max-w-lg flex flex-col items-center gap-1.5">
                  <div className="flex items-center gap-5">
                    <button
                      onClick={handleToggleShuffle}
                      className={`p-1 transition-colors ${shuffle ? 'text-[#f4e059]' : 'text-white/30 hover:text-white'}`}
                      title={shuffle ? 'Shuffle On' : 'Shuffle'}
                      aria-label="Shuffle"
                    >
                      <Shuffle size={15} />
                    </button>
                    <button
                      onClick={handlePrev}
                      disabled={!canPrev}
                      className="p-1 text-white/75 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      title="Previous"
                      aria-label="Previous Track"
                    >
                      <SkipBack size={17} />
                    </button>
                    <button
                      onClick={togglePlayHandler}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="w-9 h-9 rounded-full bg-[#f4e059] flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shadow-[0_0_15px_rgba(244,224,89,0.4)] text-black"
                    >
                      {isBusyLoading ? (
                        <Loader2 size={16} className="animate-spin text-black" />
                      ) : isPlaying ? (
                        <Pause size={16} className="fill-black" />
                      ) : (
                        <Play size={16} className="fill-black ml-0.5" />
                      )}
                    </button>
                    <button
                      onClick={handleNext}
                      disabled={!canNext}
                      className="p-1 text-white/75 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      title="Next"
                      aria-label="Next Track"
                    >
                      <SkipForward size={17} />
                    </button>
                    <button
                      onClick={handleCycleRepeat}
                      className={`p-1 transition-colors ${repeatMode !== 'off' ? 'text-[#f4e059]' : 'text-white/30 hover:text-white'}`}
                      title={repeatMode === 'one' ? 'Repeat One' : repeatMode === 'all' ? 'Repeat All' : 'Repeat Off'}
                      aria-label="Repeat"
                    >
                      {repeatMode === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
                    </button>
                  </div>

                  <div className="w-full">
                    <ModernProgressBar
                      progress={progress}
                      onSeek={handleSeek}
                      currentTime={currentTime}
                      duration={effectiveDuration}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Right: Actions */}
            <div className="flex items-center gap-1.5 md:gap-3 flex-shrink-0 justify-end md:w-[30%]">
              {/* Mobile Play / Pause */}
              <button
                onClick={togglePlayHandler}
                className="w-10 h-10 rounded-full bg-[#f4e059] flex md:hidden items-center justify-center active:scale-90 transition-transform text-black shadow-[0_0_15px_rgba(244,224,89,0.45)] mr-1"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isBusyLoading ? (
                  <Loader2 size={17} className="animate-spin text-black" />
                ) : isPlaying ? (
                  <Pause size={17} className="fill-black" />
                ) : (
                  <Play size={17} className="fill-black ml-0.5" />
                )}
              </button>

              {/* Desktop Volume Slider */}
              <div className="hidden sm:flex items-center gap-2 mr-2">
                <button onClick={toggleMute} className="p-1.5 text-white/40 hover:text-white transition-colors">
                  {isMuted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
                <div className="relative w-16 h-1 bg-white/15 rounded-full overflow-hidden">
                  <div className="h-full bg-[#f4e059] rounded-full transition-all" style={{ width: `${isMuted ? 0 : volume * 100}%` }} />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => setVolume(parseFloat(e.target.value))}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
              </div>

              {/* Expand Full Player Button */}
              <button
                onClick={() => setIsExpanded(true)}
                className="p-2 text-white/40 hover:text-white transition-colors rounded-full hover:bg-white/5"
                title="Expand Full Player"
              >
                <Maximize2 size={16} />
              </button>

              {/* Close Button */}
              <button
                onClick={close}
                className="p-2 text-white/30 hover:text-red-400 transition-colors rounded-full hover:bg-white/5"
                title="Close Player"
              >
                <X size={17} />
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* ─── UPGRADED FULL-SCREEN EXPANDED PLAYER (Matches Reference Design) ─── */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-[120] bg-[#0A0A0A] overflow-y-auto overflow-x-hidden flex flex-col justify-between"
          >
            {/* Ambient Blurred Background Glow Layer from Artwork */}
            <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10">
              <img
                src={getMediaUrl(currentTrack.cover, 200) || getMediaUrl('/mix-placeholder.jpg')}
                alt=""
                onError={mixImageFallback}
                className="absolute top-0 left-1/2 -translate-x-1/2 w-[150%] h-[75%] object-cover blur-[90px] opacity-30 scale-125"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-[#0A0A0A]/80 to-[#0A0A0A]" />
            </div>

            {/* Inner Content Container (Full-bleed artwork hero at top, controls below) */}
            <div className="min-h-full flex flex-col justify-between pb-[max(env(safe-area-inset-bottom,20px),20px)] max-w-md mx-auto w-full">
              {/* FULL-BLEED EDGE-TO-EDGE COVER ARTWORK HERO */}
              <div className="relative w-full h-[44dvh] min-h-[285px] max-h-[420px] sm:h-[46dvh] shrink-0 overflow-hidden bg-[#141416]">
                <img
                  src={getMediaUrl(currentTrack.cover, 800) || getMediaUrl('/mix-placeholder.jpg')}
                  alt={currentTrack.title}
                  onError={mixImageFallback}
                  className="w-full h-full object-cover object-center select-none scale-[1.01]"
                />

                {/* Top dark vignette so status bar & floating buttons stay crisp even over bright/white covers */}
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-28"
                  style={{
                    background:
                      'linear-gradient(to bottom, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.32) 55%, rgba(0,0,0,0) 100%)',
                  }}
                />

                {/* Bottom seamless bleed gradient melting artwork organically into #0A0A0A */}
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[52%]"
                  style={{
                    background:
                      'linear-gradient(to bottom, rgba(10,10,10,0) 0%, rgba(10,10,10,0.38) 38%, rgba(10,10,10,0.82) 74%, #0A0A0A 100%)',
                  }}
                />

                {/* Soft side edge fade on wider screens */}
                <div
                  className="pointer-events-none absolute inset-0 hidden sm:block"
                  style={{
                    background:
                      'linear-gradient(to right, rgba(10,10,10,0.55) 0%, rgba(10,10,10,0) 10%, rgba(10,10,10,0) 90%, rgba(10,10,10,0.55) 100%)',
                  }}
                />

                {/* FLOATING TOP NAVIGATION BAR OVER FULL-BLEED ART */}
                <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between w-full pt-[max(env(safe-area-inset-top,14px),14px)] px-5 sm:px-6">
                  {/* Collapse / Down Button */}
                  <button
                    onClick={() => setIsExpanded(false)}
                    aria-label="Collapse Player"
                    className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-black/60 active:scale-90 transition-all shadow-lg"
                  >
                    <ChevronDown size={22} />
                  </button>

                  {/* Right Quick Controls: Cast & More */}
                  <div className="flex items-center gap-2.5">
                    <button
                      onClick={handleCast}
                      aria-label="Cast Audio"
                      className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center text-white/90 hover:text-white hover:bg-black/60 active:scale-90 transition-all shadow-lg"
                    >
                      <Cast size={18} />
                    </button>
                    <button
                      onClick={() => setShowMoreMenu(true)}
                      aria-label="More Options"
                      className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center text-white/90 hover:text-white hover:bg-black/60 active:scale-90 transition-all shadow-lg"
                    >
                      <MoreVertical size={18} />
                    </button>
                  </div>
                </div>
              </div>

              {/* LOWER PLAYER CONTROLS SURFACE (Blends seamlessly out of the bleeding artwork) */}
              <div className="relative z-10 flex-1 flex flex-col justify-between px-5 sm:px-7 -mt-9">
              {/* TRACK INFO & RIGHT QUICK ACTIONS ROW (Like & Share only — Download lives exclusively in bottom bar) */}
              <div className="flex items-start justify-between gap-3 px-0.5">
                {/* Left: Title, DJ Name, Genre Pill */}
                <div className="min-w-0 flex-1">
                  <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight leading-snug truncate">
                    {currentTrack.title}
                  </h1>
                  <Link
                    to={currentTrack.djUsername || currentTrack.djId ? `/dj/${currentTrack.djUsername || currentTrack.djId}` : '#'}
                    onClick={() => setIsExpanded(false)}
                    className="text-base font-semibold text-[#f4e059] block truncate hover:underline mt-0.5"
                  >
                    {currentTrack.dj}
                  </Link>
                  <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                    <span className="inline-block px-3.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[0.625rem] font-bold tracking-widest text-white/85 uppercase">
                      {currentTrack.genre || 'Salone Mix'}
                    </span>
                    {playbackStatus === 'error' && errorMessage && (
                      <button
                        type="button"
                        onClick={() => play()}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/15 border border-red-400/30 text-[0.6875rem] font-medium text-red-200 hover:bg-red-500/25 active:scale-95 transition-all"
                      >
                        <RotateCcw size={11} />
                        <span>Retry stream</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Right: 2 Clean Circular Actions (Like & Share) */}
                <div className="flex items-center gap-2.5 shrink-0 pt-0.5">
                  {/* Like Button */}
                  <button
                    onClick={handleLike}
                    aria-label={isLiked ? 'Unlike' : 'Like'}
                    className={cn(
                      'w-10 h-10 rounded-full border flex items-center justify-center transition-all active:scale-90',
                      isLiked
                        ? 'bg-[#f4e059]/15 border-[#f4e059]/40 shadow-[0_0_16px_rgba(244,224,89,0.45)]'
                        : 'bg-white/[0.06] border-white/10 hover:bg-white/10 text-white/75'
                    )}
                  >
                    <Heart
                      size={19}
                      className={isLiked ? 'text-[#f4e059] fill-[#f4e059]' : 'text-white/75'}
                    />
                  </button>

                  {/* Share Button */}
                  <button
                    onClick={handleShare}
                    aria-label="Share Mix"
                    className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/10 hover:bg-white/10 flex items-center justify-center text-white/75 hover:text-white transition-all active:scale-90"
                  >
                    <Share2 size={18} />
                  </button>
                </div>
              </div>

              {/* EMBEDDED IFRAME OR WAVEFORM & CONTROLS */}
              {embed ? (
                <div className="mt-4">
                  <iframe
                    src={getNormalizedEmbedUrl(currentTrack.audioUrl)}
                    title={`${currentTrack.title} player`}
                    width="100%"
                    height="180"
                    scrolling="no"
                    frameBorder="0"
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen"
                    className="w-full rounded-2xl border border-white/10 bg-black/40 shadow-2xl"
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 mt-4">
                  {/* WAVEFORM VISUALIZER */}
                  <ExpandedWaveform
                    isPlaying={isPlaying}
                    progress={progress}
                    onSeek={handleSeek}
                  />

                  {/* TIMESTAMPS ROW */}
                  <div className="flex items-center justify-between text-xs font-mono text-white/60 px-0.5">
                    <span className="text-white font-medium">{formatTime(currentTime)}</span>
                    <span>{formatTime(effectiveDuration)}</span>
                  </div>

                  {/* MAIN PLAYBACK CONTROLS (Shuffle, Prev, Play/Pause, Next, Repeat) */}
                  <div className="flex items-center justify-between px-1 pt-2 pb-1">
                    {/* Shuffle */}
                    <button
                      onClick={handleToggleShuffle}
                      className={cn(
                        'relative w-11 h-11 rounded-full flex items-center justify-center transition-all active:scale-90',
                        shuffle
                          ? 'text-[#f4e059] bg-[#f4e059]/10'
                          : 'text-white/45 hover:text-white/85'
                      )}
                      aria-label={shuffle ? 'Disable Shuffle' : 'Enable Shuffle'}
                      aria-pressed={shuffle}
                    >
                      <Shuffle size={20} />
                      {shuffle && (
                        <span className="absolute bottom-1.5 w-1 h-1 rounded-full bg-[#f4e059]" />
                      )}
                    </button>

                    {/* Previous */}
                    <button
                      onClick={handlePrev}
                      disabled={!canPrev}
                      className="w-12 h-12 rounded-full flex items-center justify-center text-white active:scale-90 transition-all hover:bg-white/[0.06] disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                      aria-label="Previous Track"
                    >
                      <SkipBack size={26} className="fill-current" />
                    </button>

                    {/* Big Prominent Play / Pause Button with Golden Glow */}
                    <button
                      onClick={togglePlayHandler}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="w-16 h-16 sm:w-[68px] sm:h-[68px] rounded-full bg-[#f4e059] flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-[0_0_35px_rgba(244,224,89,0.65),0_4px_20px_rgba(0,0,0,0.6)] text-black"
                    >
                      {isBusyLoading ? (
                        <Loader2 size={28} className="animate-spin text-black" />
                      ) : isPlaying ? (
                        <Pause size={28} className="fill-black text-black" />
                      ) : (
                        <Play size={28} className="fill-black text-black ml-1" />
                      )}
                    </button>

                    {/* Next */}
                    <button
                      onClick={handleNext}
                      disabled={!canNext}
                      className="w-12 h-12 rounded-full flex items-center justify-center text-white active:scale-90 transition-all hover:bg-white/[0.06] disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                      aria-label="Next Track"
                    >
                      <SkipForward size={26} className="fill-current" />
                    </button>

                    {/* Repeat */}
                    <button
                      onClick={handleCycleRepeat}
                      className={cn(
                        'relative w-11 h-11 rounded-full flex items-center justify-center transition-all active:scale-90',
                        repeatMode !== 'off'
                          ? 'text-[#f4e059] bg-[#f4e059]/10'
                          : 'text-white/45 hover:text-white/85'
                      )}
                      aria-label={
                        repeatMode === 'one'
                          ? 'Repeat One Active'
                          : repeatMode === 'all'
                          ? 'Repeat All Active'
                          : 'Repeat Off'
                      }
                      aria-pressed={repeatMode !== 'off'}
                    >
                      {repeatMode === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
                      {repeatMode !== 'off' && (
                        <span className="absolute bottom-1.5 w-1 h-1 rounded-full bg-[#f4e059]" />
                      )}
                    </button>
                  </div>

                  {/* VOLUME SLIDER ROW (Real system volume on Native iOS + Desktop/Android; honest mute control on iOS Safari/PWA where Apple locks audio.volume read-only) */}
                  {iosBrowserVolumeLocked ? (
                    <div className="flex items-center justify-between gap-3 px-2 py-1.5 mt-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                      <button
                        type="button"
                        onClick={toggleMute}
                        className={cn(
                          'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors active:scale-95',
                          isMuted
                            ? 'bg-[#f4e059]/15 text-[#f4e059]'
                            : 'bg-white/[0.06] text-white/85 hover:bg-white/10'
                        )}
                        aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                      >
                        {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                        <span>{isMuted ? 'Muted' : 'Sound On'}</span>
                      </button>
                      <span className="text-[0.6875rem] text-white/50 truncate">
                        Use iPhone side buttons for volume
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 px-1 mt-0.5">
                      <button
                        type="button"
                        onClick={toggleMute}
                        className="p-1 text-white/60 hover:text-white transition-colors"
                        aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
                      >
                        {isMuted || volume === 0 ? <VolumeX size={17} /> : <Volume1 size={17} />}
                      </button>

                      <div
                        className="relative flex-1 h-9 flex items-center cursor-pointer select-none touch-none"
                        role="slider"
                        aria-label="Volume"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round((isMuted ? 0 : volume) * 100)}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          const target = e.currentTarget;
                          const update = (moveEvent: MouseEvent) => {
                            const rect = target.getBoundingClientRect();
                            if (rect.width <= 0) return;
                            const pct = Math.max(0, Math.min(1, (moveEvent.clientX - rect.left) / rect.width));
                            setVolume(pct);
                            if (isMuted && pct > 0) setMuted(false);
                          };
                          update(e.nativeEvent);
                          const handleUp = () => {
                            window.removeEventListener('mousemove', update);
                            window.removeEventListener('mouseup', handleUp);
                          };
                          window.addEventListener('mousemove', update);
                          window.addEventListener('mouseup', handleUp);
                        }}
                        onTouchStart={(e) => {
                          e.stopPropagation();
                          const target = e.currentTarget;
                          const touch = e.touches[0];
                          if (touch) {
                            const rect = target.getBoundingClientRect();
                            if (rect.width <= 0) return;
                            const pct = Math.max(0, Math.min(1, (touch.clientX - rect.left) / rect.width));
                            setVolume(pct);
                            if (isMuted && pct > 0) setMuted(false);
                          }
                        }}
                        onTouchMove={(e) => {
                          e.stopPropagation();
                          const target = e.currentTarget;
                          const touch = e.touches[0];
                          if (touch) {
                            const rect = target.getBoundingClientRect();
                            if (rect.width <= 0) return;
                            const pct = Math.max(0, Math.min(1, (touch.clientX - rect.left) / rect.width));
                            setVolume(pct);
                            if (isMuted && pct > 0) setMuted(false);
                          }
                        }}
                      >
                        {/* Background Track */}
                        <div className="w-full h-1.5 bg-white/20 rounded-full relative overflow-hidden">
                          <div
                            className="h-full bg-[#f4e059] rounded-full transition-[width] duration-75"
                            style={{ width: `${(isMuted ? 0 : volume) * 100}%` }}
                          />
                        </div>
                        {/* Drag Thumb Handle */}
                        <div
                          className="absolute top-1/2 w-4 h-4 bg-white rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.6)] pointer-events-none transition-[left] duration-75 border border-black/15"
                          style={{
                            left: `${(isMuted ? 0 : volume) * 100}%`,
                            transform: 'translate(-50%, -50%)',
                          }}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(ImpactStyle.Light);
                          setVolume(1.0);
                        }}
                        className="p-1 text-white/60 hover:text-white transition-colors"
                        aria-label="Max volume"
                      >
                        <Volume2 size={17} />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* BOTTOM UTILITY BAR (5 Uniform Icon + Label Controls: Queue, Info, Download, Timer, Speed) */}
              <div
                className="grid grid-cols-5 gap-1.5 sm:gap-2 w-full mt-3.5 mb-1"
                role="toolbar"
                aria-label="Player utilities"
              >
                {/* 1. Queue */}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(ImpactStyle.Light);
                    setShowQueueModal(true);
                  }}
                  aria-label="Queue"
                  className={cn(
                    'flex flex-col items-center justify-center min-h-[60px] px-1 py-2 rounded-2xl border transition-all active:scale-95',
                    showQueueModal
                      ? 'bg-[#f4e059]/12 border-[#f4e059]/40 text-[#f4e059]'
                      : 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.08] text-white/80 hover:text-white'
                  )}
                >
                  <ListMusic size={19} strokeWidth={2} />
                  <span className="text-[0.6875rem] font-medium leading-none mt-1.5 truncate max-w-full">
                    Queue
                  </span>
                </button>

                {/* 2. Info */}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(ImpactStyle.Light);
                    setShowInfoModal(true);
                  }}
                  aria-label="Mix Info"
                  className={cn(
                    'flex flex-col items-center justify-center min-h-[60px] px-1 py-2 rounded-2xl border transition-all active:scale-95',
                    showInfoModal
                      ? 'bg-[#f4e059]/12 border-[#f4e059]/40 text-[#f4e059]'
                      : 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.08] text-white/80 hover:text-white'
                  )}
                >
                  <Info size={19} strokeWidth={2} />
                  <span className="text-[0.6875rem] font-medium leading-none mt-1.5 truncate max-w-full">
                    Info
                  </span>
                </button>

                {/* 3. Download (Sole Download Control in Player) */}
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={downloading || embed}
                  aria-label="Download Mix"
                  className={cn(
                    'flex flex-col items-center justify-center min-h-[60px] px-1 py-2 rounded-2xl border transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed',
                    downloading
                      ? 'bg-[#f4e059]/12 border-[#f4e059]/40 text-[#f4e059]'
                      : 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.08] text-white/80 hover:text-white'
                  )}
                >
                  {downloading ? (
                    <Loader2 size={19} strokeWidth={2} className="animate-spin" />
                  ) : (
                    <Download size={19} strokeWidth={2} />
                  )}
                  <span className="text-[0.6875rem] font-medium leading-none mt-1.5 truncate max-w-full">
                    {downloading ? 'Saving' : 'Download'}
                  </span>
                </button>

                {/* 4. Timer */}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(ImpactStyle.Light);
                    setShowTimerModal(true);
                  }}
                  aria-label="Sleep Timer"
                  className={cn(
                    'flex flex-col items-center justify-center min-h-[60px] px-1 py-2 rounded-2xl border transition-all active:scale-95',
                    sleepTimerRemaining !== null || sleepTimerMinutes === 'end'
                      ? 'bg-[#f4e059]/12 border-[#f4e059]/40 text-[#f4e059]'
                      : 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.08] text-white/80 hover:text-white'
                  )}
                >
                  <Clock size={19} strokeWidth={2} />
                  <span className="text-[0.6875rem] font-medium leading-none mt-1.5 truncate max-w-full">
                    {sleepTimerRemaining !== null
                      ? `${Math.ceil(sleepTimerRemaining / 60)}m`
                      : sleepTimerMinutes === 'end'
                      ? 'End'
                      : 'Timer'}
                  </span>
                </button>

                {/* 5. Speed */}
                <button
                  type="button"
                  onClick={cyclePlaybackSpeed}
                  disabled={embed}
                  aria-label={`Playback Speed ${playbackRate}x`}
                  className={cn(
                    'flex flex-col items-center justify-center min-h-[60px] px-1 py-2 rounded-2xl border transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed',
                    playbackRate !== 1
                      ? 'bg-[#f4e059]/12 border-[#f4e059]/40 text-[#f4e059]'
                      : 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.08] text-white/80 hover:text-white'
                  )}
                >
                  <Gauge size={19} strokeWidth={2} />
                  <span className="text-[0.6875rem] font-medium leading-none mt-1.5 truncate max-w-full">
                    {playbackRate === 1 ? 'Speed' : `${playbackRate}x`}
                  </span>
                </button>
              </div>
              </div>

            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── QUEUE DRAWER MODAL ─── */}
      <AnimatePresence>
        {showQueueModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center"
            onClick={() => setShowQueueModal(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-lg bg-[#141416] border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto overscroll-contain flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <ListMusic className="w-5 h-5 text-[#f4e059]" />
                  <h3 className="font-bold text-base text-white">Up Next ({queue.length})</h3>
                </div>
                <button
                  onClick={() => setShowQueueModal(false)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/60 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-white/[0.04] py-2 space-y-1">
                {queue.map((item, idx) => {
                  const isCurrent = item.id === currentTrack.id;
                  return (
                    <div
                      key={`${item.id}-${idx}`}
                      onClick={() => {
                        play(item);
                        triggerHaptic(ImpactStyle.Light);
                      }}
                      className={cn(
                        'flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition-colors',
                        isCurrent
                          ? 'bg-[#f4e059]/10 border border-[#f4e059]/30'
                          : 'hover:bg-white/[0.04]'
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={getMediaUrl(item.cover, 200) || getMediaUrl('/mix-placeholder.jpg')}
                          alt={item.title}
                          onError={mixImageFallback}
                          className="w-10 h-10 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <p className={cn('text-xs font-semibold truncate', isCurrent ? 'text-[#f4e059]' : 'text-white')}>
                            {item.title}
                          </p>
                          <p className="text-[0.6875rem] text-white/50 truncate">{item.dj}</p>
                        </div>
                      </div>
                      {isCurrent && (
                        <span className="text-[0.625rem] font-bold uppercase tracking-wider text-[#f4e059] px-2 py-0.5 rounded-full bg-[#f4e059]/10 border border-[#f4e059]/20">
                          Playing
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {queue.length > 1 && (
                <div className="pt-3 border-t border-white/10 flex justify-end">
                  <button
                    onClick={() => {
                      setQueue([currentTrack]);
                      toast.info('Queue cleared');
                    }}
                    className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 font-medium py-1 px-2 rounded-lg hover:bg-red-500/10"
                  >
                    <Trash2 size={13} />
                    <span>Clear Queue</span>
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── INFO MODAL ─── */}
      <AnimatePresence>
        {showInfoModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowInfoModal(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-[#141416] border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto overscroll-contain shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <Info className="w-5 h-5 text-[#f4e059]" />
                  <h3 className="font-bold text-base text-white">Track Information</h3>
                </div>
                <button
                  onClick={() => setShowInfoModal(false)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/60 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex items-center gap-4">
                <img
                  src={getMediaUrl(currentTrack.cover, 200) || getMediaUrl('/mix-placeholder.jpg')}
                  alt={currentTrack.title}
                  onError={mixImageFallback}
                  className="w-16 h-16 rounded-2xl object-cover border border-white/10"
                />
                <div className="min-w-0">
                  <h4 className="font-bold text-white text-base truncate">{currentTrack.title}</h4>
                  <p className="text-sm font-semibold text-[#f4e059]">{currentTrack.dj}</p>
                  <span className="inline-block mt-1 text-[0.625rem] text-white/60 uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10">
                    {currentTrack.genre || 'Salone Mix'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                  <p className="text-[0.625rem] uppercase font-bold text-white/50 tracking-wider">Duration</p>
                  <p className="text-sm font-mono font-bold text-white mt-0.5">{formatTime(currentTrack.duration)}</p>
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                  <p className="text-[0.625rem] uppercase font-bold text-white/50 tracking-wider">Audio Quality</p>
                  <p className="text-sm font-bold text-[#f4e059] mt-0.5">320 kbps High Def</p>
                </div>
              </div>

              <div className="pt-2 flex flex-col gap-2">
                <button
                  onClick={() => {
                    setShowInfoModal(false);
                    setIsExpanded(false);
                    if (currentTrack.djUsername || currentTrack.djId) {
                      navigate(`/dj/${currentTrack.djUsername || currentTrack.djId}`);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all border border-white/10"
                >
                  <User size={15} />
                  <span>View DJ Profile ({currentTrack.dj})</span>
                </button>

                <button
                  onClick={() => {
                    setShowInfoModal(false);
                    setIsExpanded(false);
                    navigate(`${getMixUrl(currentTrack as any)}`);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#f4e059] text-black text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-[0_0_15px_rgba(244,224,89,0.3)]"
                >
                  <ExternalLink size={15} />
                  <span>View Full Mix Page & Comments</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── SLEEP TIMER MODAL ─── */}
      <AnimatePresence>
        {showTimerModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowTimerModal(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-[#141416] border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto overscroll-contain shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-[#f4e059]" />
                  <h3 className="font-bold text-base text-white">Sleep Timer</h3>
                </div>
                <button
                  onClick={() => setShowTimerModal(false)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/60 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-1.5">
                {[
                  { id: null, label: 'Off' },
                  { id: 15, label: '15 Minutes' },
                  { id: 30, label: '30 Minutes' },
                  { id: 45, label: '45 Minutes' },
                  { id: 60, label: '60 Minutes' },
                  { id: 'end', label: 'End of this track' },
                ].map((opt) => {
                  const isSelected = sleepTimerMinutes === opt.id;
                  return (
                    <button
                      key={String(opt.id)}
                      onClick={() => handleSelectTimer(opt.id as any)}
                      className={cn(
                        'w-full flex items-center justify-between p-3 rounded-2xl transition-all text-xs font-semibold',
                        isSelected
                          ? 'bg-[#f4e059]/15 border border-[#f4e059]/40 text-[#f4e059]'
                          : 'bg-white/[0.03] border border-white/[0.05] text-white/80 hover:bg-white/[0.06]'
                      )}
                    >
                      <span>{opt.label}</span>
                      {isSelected && <Check size={16} className="text-[#f4e059]" />}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── CAST / AIRPLAY MODAL ─── */}
      <AnimatePresence>
        {showCastModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowCastModal(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-[#141416] border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto overscroll-contain shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <Cast className="w-5 h-5 text-[#f4e059]" />
                  <h3 className="font-bold text-base text-white">Cast & Audio Output</h3>
                </div>
                <button
                  onClick={() => setShowCastModal(false)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/60 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <p className="text-xs text-white/70 leading-relaxed">
                Connect Deck Salone audio to your smart speakers, TV, or Bluetooth devices:
              </p>

              <div className="space-y-2">
                <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                  <p className="text-xs font-bold text-white">AirPlay & Bluetooth (iOS / Mac)</p>
                  <p className="text-[0.6875rem] text-white/60 mt-0.5">
                    Open your device's Control Center &rarr; Audio widget to choose AirPods, HomePod, or car audio.
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                  <p className="text-xs font-bold text-white">Google Cast & Chromecast (Android / Chrome)</p>
                  <p className="text-[0.6875rem] text-white/60 mt-0.5">
                    Use your browser menu &rarr; "Cast..." to stream Deck Salone to any Google Nest or smart TV.
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowCastModal(false)}
                className="w-full py-2.5 rounded-xl bg-[#f4e059] text-black text-xs font-bold transition-all shadow-[0_0_15px_rgba(244,224,89,0.3)]"
              >
                Got It
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── MORE OPTIONS MENU (Bottom Sheet) ─── */}
      <AnimatePresence>
        {showMoreMenu && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowMoreMenu(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-[#141416] border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto overscroll-contain shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <h3 className="font-bold text-base text-white truncate max-w-[80%]">{currentTrack.title}</h3>
                <button
                  onClick={() => setShowMoreMenu(false)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/60 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-1.5">
                <button
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowPlaylistModal(true);
                  }}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] text-white text-xs font-semibold transition-all border border-white/[0.05]"
                >
                  <ListPlus size={18} className="text-[#f4e059]" />
                  <span>Add to Playlist</span>
                </button>

                <button
                  onClick={() => {
                    setShowMoreMenu(false);
                    setIsExpanded(false);
                    if (currentTrack.djUsername || currentTrack.djId) {
                      navigate(`/dj/${currentTrack.djUsername || currentTrack.djId}`);
                    }
                  }}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] text-white text-xs font-semibold transition-all border border-white/[0.05]"
                >
                  <User size={18} className="text-[#f4e059]" />
                  <span>View DJ Profile ({currentTrack.dj})</span>
                </button>

                <button
                  onClick={() => {
                    setShowMoreMenu(false);
                    setIsExpanded(false);
                    navigate(`${getMixUrl(currentTrack as any)}#comments`);
                  }}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] text-white text-xs font-semibold transition-all border border-white/[0.05]"
                >
                  <MessageSquare size={18} className="text-[#f4e059]" />
                  <span>View Comments</span>
                </button>

                <button
                  onClick={(e) => {
                    setShowMoreMenu(false);
                    handleShare(e);
                  }}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] text-white text-xs font-semibold transition-all border border-white/[0.05]"
                >
                  <Share2 size={18} className="text-[#f4e059]" />
                  <span>Share Mix</span>
                </button>

                <button
                  onClick={(e) => {
                    setShowMoreMenu(false);
                    handleDownload(e);
                  }}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] text-white text-xs font-semibold transition-all border border-white/[0.05]"
                >
                  <Download size={18} className="text-[#f4e059]" />
                  <span>Download Audio</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── ADD TO PLAYLIST MODAL ─── */}
      <AddToPlaylistModal
        isOpen={showPlaylistModal}
        onClose={() => setShowPlaylistModal(false)}
        track={currentTrack}
      />
    </>
  );
}

// Re-export MixTrack for other components importing from here
export type { MixTrack } from '@/stores/playerStore';
