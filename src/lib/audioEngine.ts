import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import api, { getMediaUrl, withAuthToken } from '@/lib/api';
import { buildPublicUrl } from '@/lib/publicUrl';
import { queryClient } from '@/lib/queryClient';
import { useAuthStore } from '@/stores/authStore';
import {
  usePlayerStore,
  registerAudioEngineHooks,
  computeCanGoNext,
  computeCanGoPrev,
  type MixTrack,
} from '@/stores/playerStore';
import {
  activateNativeAudioSession,
  clearNativeNowPlaying,
  getNativeSystemVolume,
  isNativeIosAudioSupported,
  setNativeSystemVolume,
  subscribeNativeAudioEvents,
  updateNativeNowPlaying,
} from '@/lib/nativeAudioBridge';

/**
 * Persistent Singleton Audio Engine for Deck Salone.
 *
 * Architectural guarantees:
 * 1. Lives completely outside React component lifecycle — route transitions or UI
 *    re-renders NEVER destroy or recreate the HTMLAudioElement.
 * 2. Never connects the HTMLAudioElement to Web Audio API AudioContext
 *    (createMediaElementSource), which iOS WKWebView & Safari suspend on app switch,
 *    causing silent audio while the UI still displays "playing".
 * 3. Synchronizes Zustand player state authoritatively from real HTMLAudioElement
 *    events (play, pause, playing, waiting, stalled, seeking, seeked, ended, error,
 *    loadedmetadata, timeupdate).
 * 4. Integrates native iOS AVAudioSession + MPNowPlayingInfoCenter + MPRemoteCommandCenter
 *    (via DeckAudioSessionPlugin) AND PWA/Web Media Session API (navigator.mediaSession).
 * 5. Handles bounded streaming recovery preserving currentTime, foreground/background
 *    reconciliation, interruption handling, and audio route changes.
 */

const MAX_STREAM_RETRIES = 3;
const RETRY_DELAYS_MS = [1500, 3000, 6000];
const STALL_RECOVERY_MS = 8500;
const FALLBACK_ARTWORK_URL = buildPublicUrl('/icons/icon-512x512.png');

export function isEmbedAudioSource(audioSource?: string, audioUrl?: string): boolean {
  if (!audioUrl) return false;
  const s = (audioSource || '').toLowerCase();
  const u = audioUrl.toLowerCase();
  if (s === 'hearthis' || s === 'hearthis_embed') return false;
  if (s === 'soundcloud' || s === 'mixcloud' || s === 'youtube') return true;
  if (
    u.includes('soundcloud.com') ||
    u.includes('mixcloud.com') ||
    u.includes('youtube.com') ||
    u.includes('youtu.be')
  ) {
    return true;
  }
  return false;
}

function resolveAbsoluteArtworkUrl(cover?: string): string {
  if (!cover) return FALLBACK_ARTWORK_URL;
  const media = getMediaUrl(cover, 512);
  if (!media) return FALLBACK_ARTWORK_URL;
  if (media.startsWith('http://') || media.startsWith('https://')) {
    return media;
  }
  return buildPublicUrl(media);
}

function resolvePlayableAudioUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  // Resolve relative backend paths (/api/mixes/:id/audio, /uploads/...) against
  // https://decksalone.com so Capacitor iOS/Android never tries capacitor://localhost/api/...
  const absoluteUrl =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : getMediaUrl(trimmed);
  return withAuthToken(absoluteUrl);
}

function normalizeMixCandidate(raw: any): MixTrack | null {
  if (!raw || !raw.id) return null;
  const audioUrl = raw.audioUrl || raw.streamUrl || '';
  if (!audioUrl || isEmbedAudioSource(raw.audioSource, audioUrl)) return null;
  const djName =
    typeof raw.dj === 'string'
      ? raw.dj
      : raw.dj?.stageName || raw.djName || 'Deck Salone DJ';
  return {
    id: String(raw.id),
    title: String(raw.title || 'Untitled Mix'),
    dj: djName,
    duration: Number(raw.duration) || 0,
    cover: raw.coverImage || raw.cover || '/mix-placeholder.jpg',
    genre: raw.genre || 'Salone Mix',
    plays: raw.plays,
    downloads: raw.downloads,
    likes: raw.likes,
    reups: raw.reups,
    audioUrl,
    audioSource: raw.audioSource,
    originalUrl: raw.originalUrl,
    djTier: raw.dj?.tier || raw.djTier,
    djId: raw.djId || raw.dj?.id,
    djAvatar: raw.dj?.avatar || raw.djAvatar,
    djUsername: raw.dj?.user?.username || raw.djUsername,
    isExclusive: raw.isExclusive,
    promotedUntil: raw.promotedUntil,
    createdAt: raw.createdAt,
    slug: raw.slug,
  };
}

class DeckAudioEngine {
  private audio: HTMLAudioElement | null = null;
  private initialized = false;
  private currentTrackId: string | null = null;
  private currentSourceUrl: string | null = null;
  private usedFallbackSource = false;
  private pendingSeekTime: number | null = null;
  private playTrackedForId: string | null = null;
  private retryCount = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stallTimer: ReturnType<typeof setTimeout> | null = null;
  private recovering = false;
  private resumeAfterInterruption = false;
  private lastNowPlayingSyncMs = 0;
  private lastSavedPositionSec = -1;
  private hydratingQueueForId: string | null = null;
  private pendingNativeVolume: number | null = null;
  private nativeVolumeFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPreMuteVolume = 0.8;

  public init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    registerAudioEngineHooks({
      onLoadTrack: (track, startTime, autoPlay) => this.loadTrack(track, startTime, autoPlay),
      onPlay: () => {
        void this.play();
      },
      onPause: () => this.pause(),
      onSeek: (time) => this.seek(time),
      onVolumeChange: (volume, isMuted) => this.applyVolume(volume, isMuted),
      onPlaybackRateChange: (rate) => this.applyPlaybackRate(rate),
      onStop: () => this.stop(),
      onMetadataSync: () => this.syncSystemMediaControls(true),
      onQueueMaybeHydrate: (track) => {
        void this.hydrateQueueIfNeeded(track);
      },
    });

    this.setupLifecycleListeners();
    this.setupNativeAudioListeners();
    this.setupMediaSessionHandlers();
    this.syncInitialNativeVolume();
  }

  private syncInitialNativeVolume(): void {
    if (!isNativeIosAudioSupported()) return;
    void getNativeSystemVolume().then((vol) => {
      if (vol !== null) {
        if (vol > 0.02) this.lastPreMuteVolume = vol;
        usePlayerStore.getState()._syncVolumeFromSystem(vol);
      }
    });
  }

  private ensureAudioElement(): HTMLAudioElement {
    if (this.audio) return this.audio;

    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    audio.style.display = 'none';
    audio.setAttribute('aria-hidden', 'true');
    // Critical for iOS inline & background playback without full-screen takeover
    audio.setAttribute('playsinline', 'true');
    audio.setAttribute('webkit-playsinline', 'true');
    if (document.body && !audio.parentNode) {
      document.body.appendChild(audio);
    }

    const state = usePlayerStore.getState();
    audio.playbackRate = state.playbackRate || 1;
    // On native iOS, hardware volume controls loudness via MPVolumeView — only mute
    // when explicitly muted so a 0-init or transition never silences playback unexpectedly.
    audio.muted = isNativeIosAudioSupported() ? state.isMuted : (state.isMuted || state.volume === 0);
    try {
      audio.volume = isNativeIosAudioSupported() ? 1 : (state.isMuted ? 0 : state.volume);
    } catch {
      // iOS ignores programmatic HTMLAudioElement.volume
    }

    audio.addEventListener('play', this.handlePlay);
    audio.addEventListener('playing', this.handlePlaying);
    audio.addEventListener('pause', this.handlePause);
    audio.addEventListener('waiting', this.handleWaiting);
    audio.addEventListener('stalled', this.handleStalled);
    audio.addEventListener('loadedmetadata', this.handleLoadedMetadata);
    audio.addEventListener('durationchange', this.handleDurationChange);
    audio.addEventListener('timeupdate', this.handleTimeUpdate);
    audio.addEventListener('seeking', this.handleSeeking);
    audio.addEventListener('seeked', this.handleSeeked);
    audio.addEventListener('ended', this.handleEnded);
    audio.addEventListener('error', this.handleError);

    this.audio = audio;
    return audio;
  }

  public getAudioElement(): HTMLAudioElement | null {
    return this.audio;
  }

  public loadTrack(track: MixTrack, startTime = 0, autoPlay = true): void {
    this.clearTimers();
    this.recovering = false;
    this.retryCount = 0;
    this.usedFallbackSource = false;
    this.resumeAfterInterruption = false;
    this.lastSavedPositionSec = -1;

    if (!track.audioUrl || isEmbedAudioSource(track.audioSource, track.audioUrl)) {
      this.stop(false);
      return;
    }

    const audio = this.ensureAudioElement();
    const resolvedUrl = resolvePlayableAudioUrl(track.audioUrl);

    const isSameLoadedSource =
      this.currentTrackId === track.id &&
      this.currentSourceUrl === resolvedUrl &&
      Boolean(audio.src);

    this.currentTrackId = track.id;
    this.currentSourceUrl = resolvedUrl;
    if (this.playTrackedForId !== track.id) {
      this.playTrackedForId = null;
    }

    const state = usePlayerStore.getState();
    audio.playbackRate = state.playbackRate || 1;
    audio.muted = isNativeIosAudioSupported() ? state.isMuted : (state.isMuted || state.volume === 0);
    try {
      audio.volume = isNativeIosAudioSupported() ? 1 : (state.isMuted ? 0 : state.volume);
    } catch {}

    if (!isSameLoadedSource) {
      this.pendingSeekTime = startTime > 0 ? startTime : null;
      audio.src = resolvedUrl;
      // Do NOT call audio.load() immediately before audio.play() — on iOS WKWebView
      // setting audio.src then calling audio.play() directly preserves the user-gesture
      // chain and avoids aborting the initial stream request.
      if (!autoPlay) {
        audio.load();
      }
    } else if (startTime >= 0 && Math.abs(audio.currentTime - startTime) > 1.5) {
      try {
        audio.currentTime = startTime;
      } catch {
        this.pendingSeekTime = startTime;
      }
    }

    if (autoPlay) {
      void this.play();
    } else {
      this.syncSystemMediaControls(true);
    }
  }

  public async play(): Promise<void> {
    const state = usePlayerStore.getState();
    const track = state.currentTrack;
    if (!track || !track.audioUrl || isEmbedAudioSource(track.audioSource, track.audioUrl)) {
      return;
    }

    const audio = this.ensureAudioElement();
    const resolvedUrl = resolvePlayableAudioUrl(track.audioUrl);

    if (this.currentTrackId !== track.id || !audio.src) {
      this.loadTrack(track, state.currentTime || 0, true);
      return;
    }

    void activateNativeAudioSession();

    state._syncEngineState({
      playbackStatus: audio.readyState >= 3 ? 'playing' : 'loading',
      errorMessage: null,
    });

    try {
      await audio.play();
      if (!audio.paused && !audio.ended) {
        usePlayerStore.getState()._syncEngineState({
          isPlaying: true,
          playbackStatus: audio.readyState >= 3 ? 'playing' : 'buffering',
          errorMessage: null,
        });
        this.syncSystemMediaControls(true);
      }
    } catch (err: any) {
      console.error('[DeckAudioEngine] play() failed:', err?.name, err?.message, resolvedUrl);
      if (err?.name === 'AbortError') {
        return;
      }
      if (err?.name === 'NotAllowedError') {
        usePlayerStore.getState()._syncEngineState({
          isPlaying: false,
          playbackStatus: 'paused',
          errorMessage: 'Tap play to start audio playback.',
        });
        this.syncSystemMediaControls(true);
        return;
      }
      if (!this.attemptStreamRecovery(resolvedUrl)) {
        usePlayerStore.getState()._syncEngineState({
          isPlaying: false,
          playbackStatus: 'error',
          errorMessage: 'Unable to stream this mix right now. Tap to retry.',
        });
        this.syncSystemMediaControls(true);
      }
    }
  }

  public pause(): void {
    this.clearTimers();
    this.recovering = false;
    this.resumeAfterInterruption = false;
    if (this.audio) {
      this.audio.pause();
    }
    usePlayerStore.getState()._syncEngineState({
      isPlaying: false,
      playbackStatus: 'paused',
    });
    this.syncSystemMediaControls(true);
  }

  public seek(time: number): void {
    const audio = this.audio;
    if (!audio) return;
    const duration =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : usePlayerStore.getState().duration;
    const clamped = duration > 0 ? Math.max(0, Math.min(duration, time)) : Math.max(0, time);
    try {
      audio.currentTime = clamped;
    } catch {
      this.pendingSeekTime = clamped;
    }
    usePlayerStore.getState()._syncEngineState({
      currentTime: clamped,
      progress: duration > 0 ? clamped / duration : 0,
    });
    this.syncSystemMediaControls(true);
  }

  public applyVolume(volume: number, isMuted: boolean): void {
    const safeVol = Math.max(0, Math.min(1, volume));
    if (!isMuted && safeVol > 0.02) {
      this.lastPreMuteVolume = safeVol;
    }

    if (this.audio) {
      this.audio.muted = isMuted || safeVol === 0;
      try {
        this.audio.volume = isMuted ? 0 : safeVol;
      } catch {}
    }

    // On native iOS Capacitor, HTMLAudioElement.volume is locked read-only at 1.0 by Apple.
    // Bridge slider adjustments directly to native MPVolumeView system volume.
    if (isNativeIosAudioSupported()) {
      const targetNativeVol = isMuted ? 0 : (safeVol > 0 ? safeVol : this.lastPreMuteVolume);
      this.scheduleNativeVolumeWrite(isMuted ? 0 : safeVol === 0 ? 0 : targetNativeVol);
    }
  }

  private scheduleNativeVolumeWrite(volume: number): void {
    this.pendingNativeVolume = Math.max(0, Math.min(1, volume));
    if (this.nativeVolumeFlushTimer) return;
    this.nativeVolumeFlushTimer = setTimeout(() => {
      this.nativeVolumeFlushTimer = null;
      const nextVol = this.pendingNativeVolume;
      this.pendingNativeVolume = null;
      if (nextVol !== null) {
        void setNativeSystemVolume(nextVol);
      }
    }, 32);
  }

  public applyPlaybackRate(rate: number): void {
    if (!this.audio) return;
    const safeRate = Math.max(0.5, Math.min(2, rate));
    this.audio.playbackRate = safeRate;
    this.syncSystemMediaControls(true);
  }

  public stop(clearSystemControls = true): void {
    this.clearTimers();
    this.recovering = false;
    this.retryCount = 0;
    this.pendingSeekTime = null;
    this.resumeAfterInterruption = false;
    this.currentTrackId = null;
    this.currentSourceUrl = null;

    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load();
      } catch {}
    }

    if (clearSystemControls) {
      void clearNativeNowPlaying();
      this.clearMediaSession();
    }
  }

  // ─── Authoritative HTMLAudioElement Event Handlers ───────────────────────────

  private handlePlay = (): void => {
    const audio = this.audio;
    if (!audio) return;
    usePlayerStore.getState()._syncEngineState({
      isPlaying: true,
      playbackStatus: audio.readyState >= 3 ? 'playing' : 'loading',
      errorMessage: null,
    });
    this.syncSystemMediaControls(true);
  };

  private handlePlaying = (): void => {
    this.clearStallTimer();
    this.recovering = false;
    this.retryCount = 0;

    usePlayerStore.getState()._syncEngineState({
      isPlaying: true,
      playbackStatus: 'playing',
      errorMessage: null,
    });
    this.syncSystemMediaControls(true);

    // Re-push native Now Playing slightly after playback stabilizes so
    // Deck Salone's rich metadata & artwork stay authoritative on iOS Lock Screen.
    setTimeout(() => {
      if (this.audio && !this.audio.paused) {
        this.syncSystemMediaControls(true);
      }
    }, 350);
  };

  private handlePause = (): void => {
    this.clearStallTimer();
    // Do not flash paused while seamlessly reloading stream during bounded recovery
    if (this.recovering) return;

    usePlayerStore.getState()._syncEngineState({
      isPlaying: false,
      playbackStatus: 'paused',
    });
    this.syncSystemMediaControls(true);
  };

  private handleWaiting = (): void => {
    const audio = this.audio;
    if (!audio || audio.paused) return;
    usePlayerStore.getState()._syncEngineState({
      playbackStatus: 'buffering',
    });
    this.scheduleStallRecovery();
  };

  private handleStalled = (): void => {
    const audio = this.audio;
    if (!audio || audio.paused) return;
    usePlayerStore.getState()._syncEngineState({
      playbackStatus: 'buffering',
    });
    this.scheduleStallRecovery();
  };

  private handleLoadedMetadata = (): void => {
    const audio = this.audio;
    if (!audio) return;

    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      usePlayerStore.getState()._syncEngineState({ duration: audio.duration });
    }

    if (this.pendingSeekTime !== null && this.pendingSeekTime > 0) {
      const target =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.min(this.pendingSeekTime, Math.max(0, audio.duration - 1))
          : this.pendingSeekTime;
      this.pendingSeekTime = null;
      try {
        audio.currentTime = target;
      } catch {}
    }

    this.syncSystemMediaControls(true);
  };

  private handleDurationChange = (): void => {
    const audio = this.audio;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    usePlayerStore.getState()._syncEngineState({ duration: audio.duration });
    this.syncSystemMediaControls(false);
  };

  private handleTimeUpdate = (): void => {
    const audio = this.audio;
    if (!audio) return;
    const state = usePlayerStore.getState();
    const track = state.currentTrack;
    if (!track) return;

    const currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const duration =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : track.duration || state.duration || 0;
    const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

    state._syncEngineState({
      currentTime,
      duration,
      progress,
      // Reconcile playing state continuously with real audio element truth
      isPlaying: !audio.paused && !audio.ended,
      ...(audio.paused ? {} : { playbackStatus: audio.readyState >= 3 ? 'playing' : 'buffering' }),
    });

    // Save playback position every ~5 seconds
    const bucket = Math.floor(currentTime / 5);
    if (!audio.paused && currentTime >= 2 && bucket !== this.lastSavedPositionSec) {
      this.lastSavedPositionSec = bucket;
      state.savePlaybackPosition(track.id, currentTime, duration);
    }

    // Record listener onboarding activation on real playback
    if (!audio.paused && currentTime >= 1) {
      const authState = useAuthStore.getState();
      if (authState.isAuthenticated && authState.user && !authState.user.listenerActivatedAt) {
        authState.user.listenerActivatedAt = new Date().toISOString();
        api
          .post('/onboarding/activate-listener', { mixId: track.id })
          .then(() => authState.fetchMe())
          .catch(() => {});
      }
    }

    // Record mix play count once at 30 seconds
    if (!audio.paused && currentTime >= 30 && this.playTrackedForId !== track.id) {
      this.playTrackedForId = track.id;
      api
        .post(`/mixes/${track.id}/play`, { duration: Math.round(currentTime) })
        .catch(() => {});
    }

    // Periodic MediaSession / Lock-Screen position sync (throttled to every 4s)
    this.syncSystemMediaControls(false);
  };

  private handleSeeking = (): void => {
    const audio = this.audio;
    if (!audio) return;
    const duration =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : usePlayerStore.getState().duration;
    usePlayerStore.getState()._syncEngineState({
      currentTime: audio.currentTime,
      progress: duration > 0 ? audio.currentTime / duration : 0,
    });
  };

  private handleSeeked = (): void => {
    this.syncSystemMediaControls(true);
  };

  private handleEnded = (): void => {
    this.clearTimers();
    this.recovering = false;
    usePlayerStore.getState().next(true);
  };

  private handleError = (): void => {
    const audio = this.audio;
    const track = usePlayerStore.getState().currentTrack;
    if (!audio || !track) return;

    // Ignore spurious error triggered when src is intentionally cleared on stop()
    if (!audio.getAttribute('src')) return;

    console.error('[DeckAudioEngine] HTMLAudioElement error:', audio.error?.code, audio.error?.message, this.currentSourceUrl);

    const currentSrc = this.currentSourceUrl || resolvePlayableAudioUrl(track.audioUrl || '');
    if (this.attemptStreamRecovery(currentSrc)) {
      return;
    }

    this.recovering = false;
    usePlayerStore.getState()._syncEngineState({
      isPlaying: false,
      playbackStatus: 'error',
      errorMessage: 'Audio stream interrupted. Tap play to retry.',
    });
    this.syncSystemMediaControls(true);
  };

  // ─── Bounded Streaming Recovery (Preserving Playback Position) ───────────────

  private scheduleStallRecovery(): void {
    this.clearStallTimer();
    this.stallTimer = setTimeout(() => {
      const audio = this.audio;
      const track = usePlayerStore.getState().currentTrack;
      if (!audio || !track || audio.paused || audio.readyState >= 3) return;
      const src = this.currentSourceUrl || resolvePlayableAudioUrl(track.audioUrl || '');
      this.attemptStreamRecovery(src);
    }, STALL_RECOVERY_MS);
  }

  private attemptStreamRecovery(sourceUrl: string): boolean {
    const audio = this.audio;
    const track = usePlayerStore.getState().currentTrack;
    if (!audio || !track || this.retryCount >= MAX_STREAM_RETRIES) {
      return false;
    }

    const savedTime =
      Number.isFinite(audio.currentTime) && audio.currentTime > 0
        ? audio.currentTime
        : usePlayerStore.getState().currentTime || 0;

    // On retry #2, only try originalUrl if it is a direct audio stream URL (never an HTML page)
    let nextUrl = sourceUrl;
    const looksLikeDirectAudio = (u?: string) =>
      Boolean(u && /(\.mp3|\.m4a|\.aac|\.ogg|\.wav|\/audio|\/stream|\/uploads\/)/i.test(u));
    if (
      !this.usedFallbackSource &&
      this.retryCount >= 1 &&
      looksLikeDirectAudio(track.originalUrl) &&
      track.originalUrl !== track.audioUrl &&
      !isEmbedAudioSource(track.audioSource, track.originalUrl)
    ) {
      this.usedFallbackSource = true;
      nextUrl = resolvePlayableAudioUrl(track.originalUrl!);
    }

    const delay = RETRY_DELAYS_MS[this.retryCount] ?? 5000;
    this.retryCount += 1;
    this.recovering = true;
    this.clearTimers();

    usePlayerStore.getState()._syncEngineState({
      playbackStatus: 'buffering',
      errorMessage: null,
    });

    this.retryTimer = setTimeout(() => {
      const activeTrack = usePlayerStore.getState().currentTrack;
      if (!this.audio || !activeTrack || activeTrack.id !== track.id) {
        this.recovering = false;
        return;
      }

      this.pendingSeekTime = savedTime > 0 ? savedTime : null;
      this.currentSourceUrl = nextUrl;
      this.audio.src = nextUrl;
      this.audio.load();
      void this.audio
        .play()
        .then(() => {
          this.recovering = false;
        })
        .catch(() => {
          this.recovering = false;
          if (!this.attemptStreamRecovery(nextUrl)) {
            usePlayerStore.getState()._syncEngineState({
              isPlaying: false,
              playbackStatus: 'error',
              errorMessage: 'Stream connection lost. Tap play to retry.',
            });
            this.syncSystemMediaControls(true);
          }
        });
    }, delay);

    return true;
  }

  private clearStallTimer(): void {
    if (this.stallTimer) {
      clearTimeout(this.stallTimer);
      this.stallTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearStallTimer();
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  // ─── Foreground / Background & Network Lifecycle Sync ────────────────────────

  private reconcilePlaybackState = (): void => {
    const audio = this.audio;
    const state = usePlayerStore.getState();
    if (!audio || !state.currentTrack) return;

    const actuallyPlaying = !audio.paused && !audio.ended;
    const currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : state.currentTime;
    const duration =
      Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : state.duration;
    const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : state.progress;

    state._syncEngineState({
      isPlaying: actuallyPlaying,
      playbackStatus: actuallyPlaying
        ? audio.readyState >= 3
          ? 'playing'
          : 'buffering'
        : state.playbackStatus === 'error'
        ? 'error'
        : 'paused',
      currentTime,
      duration,
      progress,
    });
    this.syncInitialNativeVolume();
    this.syncSystemMediaControls(true);
  };

  private setupLifecycleListeners(): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        // NEVER pause audio on background transition! Just flush latest position to OS lock screen.
        this.syncSystemMediaControls(true);
      } else {
        // Returning to foreground: reconcile UI with real audio element truth.
        this.reconcilePlaybackState();
      }
    });

    window.addEventListener('online', () => {
      const state = usePlayerStore.getState();
      if (
        state.currentTrack &&
        (state.playbackStatus === 'error' || state.playbackStatus === 'buffering') &&
        this.audio
      ) {
        this.retryCount = 0;
        const src = this.currentSourceUrl || resolvePlayableAudioUrl(state.currentTrack.audioUrl || '');
        this.attemptStreamRecovery(src);
      }
    });

    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          // App moved to background — keep playback running and update Now Playing snapshot
          this.syncSystemMediaControls(true);
        } else {
          // App returned to foreground — verify actual engine state matches UI
          this.reconcilePlaybackState();
        }
      });
    }
  }

  private setupNativeAudioListeners(): void {
    subscribeNativeAudioEvents({
      onRemoteCommand: (event) => {
        const store = usePlayerStore.getState();
        switch (event.command) {
          case 'play':
            store.play();
            break;
          case 'pause':
            store.pause();
            break;
          case 'togglePlayPause':
            store.togglePlay();
            break;
          case 'next':
            store.next();
            break;
          case 'previous':
            store.prev();
            break;
          case 'seek':
            if (typeof event.positionTime === 'number' && Number.isFinite(event.positionTime)) {
              store.seekTo(event.positionTime);
            }
            break;
        }
      },
      onInterruption: (event) => {
        if (event.type === 'began') {
          this.resumeAfterInterruption = Boolean(this.audio && !this.audio.paused);
          if (this.audio && !this.audio.paused) {
            this.audio.pause();
          }
          usePlayerStore.getState()._syncEngineState({
            isPlaying: false,
            playbackStatus: 'paused',
          });
          this.syncSystemMediaControls(true);
        } else if (event.type === 'ended') {
          const shouldResume = event.shouldResume && this.resumeAfterInterruption;
          this.resumeAfterInterruption = false;
          if (shouldResume) {
            void this.play();
          } else {
            this.reconcilePlaybackState();
          }
        }
      },
      onRouteChange: (event) => {
        if (event.shouldPause) {
          this.pause();
        }
      },
      onVolumeChange: (event) => {
        if (typeof event.volume === 'number' && Number.isFinite(event.volume)) {
          if (event.volume > 0.02) {
            this.lastPreMuteVolume = event.volume;
          }
          if (this.audio) {
            this.audio.muted = event.volume <= 0.005;
          }
          usePlayerStore.getState()._syncVolumeFromSystem(event.volume);
        }
      },
    });
  }

  // ─── PWA / Web Media Session API + Native iOS Now Playing Sync ───────────────

  private setupMediaSessionHandlers(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Action unsupported on this browser/OS version
      }
    };

    safeSet('play', () => usePlayerStore.getState().play());
    safeSet('pause', () => usePlayerStore.getState().pause());
    safeSet('stop', () => usePlayerStore.getState().pause());
    safeSet('seekbackward', (details) => {
      const offset = details?.seekOffset || 15;
      const now = this.audio?.currentTime ?? usePlayerStore.getState().currentTime;
      usePlayerStore.getState().seekTo(Math.max(0, now - offset));
    });
    safeSet('seekforward', (details) => {
      const offset = details?.seekOffset || 15;
      const now = this.audio?.currentTime ?? usePlayerStore.getState().currentTime;
      usePlayerStore.getState().seekTo(now + offset);
    });
    safeSet('seekto', (details) => {
      if (typeof details?.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        usePlayerStore.getState().seekTo(details.seekTime);
      }
    });
  }

  private clearMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
    } catch {}
  }

  private syncSystemMediaControls(force: boolean): void {
    const now = Date.now();
    if (!force && now - this.lastNowPlayingSyncMs < 4000) return;
    this.lastNowPlayingSyncMs = now;

    const state = usePlayerStore.getState();
    const track = state.currentTrack;
    if (!track) {
      this.clearMediaSession();
      void clearNativeNowPlaying();
      return;
    }

    const audio = this.audio;
    const isPlaying = Boolean(audio ? !audio.paused && !audio.ended : state.isPlaying);
    const currentTime =
      audio && Number.isFinite(audio.currentTime) ? audio.currentTime : state.currentTime || 0;
    const duration =
      audio && Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : track.duration || state.duration || 0;
    const playbackRate = audio?.playbackRate || state.playbackRate || 1;
    const artworkUrl = resolveAbsoluteArtworkUrl(track.cover);
    const canNext = computeCanGoNext(state);
    const canPrev = computeCanGoPrev(state);

    // 1. Update PWA / Web Media Session API
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      try {
        if (typeof MediaMetadata !== 'undefined') {
          ms.metadata = new MediaMetadata({
            title: track.title,
            artist: track.dj || 'Deck Salone',
            album: track.genre ? `Deck Salone · ${track.genre}` : 'Deck Salone',
            artwork: [
              { src: artworkUrl, sizes: '96x96', type: 'image/jpeg' },
              { src: artworkUrl, sizes: '256x256', type: 'image/jpeg' },
              { src: artworkUrl, sizes: '512x512', type: 'image/jpeg' },
            ],
          });
        }
        ms.playbackState = isPlaying ? 'playing' : 'paused';
        if (typeof ms.setPositionState === 'function' && duration > 0 && Number.isFinite(duration)) {
          ms.setPositionState({
            duration,
            playbackRate,
            position: Math.max(0, Math.min(duration, currentTime)),
          });
        }
        ms.setActionHandler('nexttrack', canNext ? () => usePlayerStore.getState().next() : null);
        ms.setActionHandler('previoustrack', canPrev ? () => usePlayerStore.getState().prev() : null);
      } catch {
        // Some browsers reject certain MediaSession properties
      }
    }

    // 2. Update Native iOS MPNowPlayingInfoCenter & MPRemoteCommandCenter
    void updateNativeNowPlaying({
      title: track.title,
      artist: track.dj || 'Deck Salone',
      album: track.genre ? `Deck Salone · ${track.genre}` : 'Deck Salone',
      artworkUrl,
      duration,
      currentTime,
      playbackRate,
      isPlaying,
      canNext,
      canPrev,
    });
  }

  // ─── Automatic Queue Population for Single-Track Playback ────────────────────

  private async hydrateQueueIfNeeded(activeTrack: MixTrack): Promise<void> {
    const state = usePlayerStore.getState();
    if (state.queue.length > 1 || this.hydratingQueueForId === activeTrack.id) return;
    this.hydratingQueueForId = activeTrack.id;

    try {
      const collected: MixTrack[] = [];

      // 1. Check already-cached React Query mix lists first (zero extra network calls)
      const cachedQueries = queryClient.getQueriesData<any>({ queryKey: ['mixes'] });
      const trendingQueries = queryClient.getQueriesData<any>({ queryKey: ['trending-mixes'] });
      for (const [, data] of [...trendingQueries, ...cachedQueries]) {
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.mixes)
          ? data.mixes
          : Array.isArray(data?.data)
          ? data.data
          : [];
        for (const item of list) {
          const normalized = normalizeMixCandidate(item);
          if (normalized && normalized.id !== activeTrack.id) {
            collected.push(normalized);
          }
        }
      }

      // 2. Fallback to lightweight mixes fetch if cache had no extra playable mixes
      if (collected.length === 0) {
        const res = await api.get('/mixes', { params: { limit: 20, sort: 'trending' } });
        const list = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.mixes)
          ? res.data.mixes
          : Array.isArray(res.data?.data)
          ? res.data.data
          : [];
        for (const item of list) {
          const normalized = normalizeMixCandidate(item);
          if (normalized && normalized.id !== activeTrack.id) {
            collected.push(normalized);
          }
        }
      }

      // Only append if user is still on this single-item queue
      const latest = usePlayerStore.getState();
      if (latest.currentTrack?.id === activeTrack.id && latest.queue.length <= 1 && collected.length > 0) {
        latest.appendToQueueIfMissing(collected.slice(0, 20));
      }
    } catch {
      // Non-critical: user still plays current mix cleanly
    } finally {
      if (this.hydratingQueueForId === activeTrack.id) {
        this.hydratingQueueForId = null;
      }
    }
  }
}

export const audioEngine = new DeckAudioEngine();
audioEngine.init();
