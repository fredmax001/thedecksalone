import { create } from 'zustand';
import { recordMixPlaybackTaste } from '@/lib/recommendations';

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'buffering' | 'error';
export type RepeatMode = 'off' | 'all' | 'one';

export interface MixTrack {
  id: string;
  title: string;
  dj: string;
  duration: number;
  cover: string;
  genre: string;
  plays?: number;
  downloads?: number;
  likes?: number;
  reups?: number;
  audioUrl?: string;
  audioSource?: string;
  originalUrl?: string;
  djTier?: 'free' | 'pro' | 'legend' | string;
  djId?: string;
  djAvatar?: string;
  djUsername?: string;
  isExclusive?: boolean;
  promotedUntil?: string | null;
  createdAt?: string;
  slug?: string | null;
}

export interface SavedPosition {
  mixId: string;
  currentTime: number;
  duration: number;
  progress: number;
  timestamp: number;
  track: MixTrack;
}

const HISTORY_KEY_PREFIX = 'decksalone_playback_history';
const LAST_SESSION_PREFIX = 'decksalone_last_session';
const GUEST_PLAYBACK_KEY = 'decksalone_guest_playback';
const MAX_PLAY_HISTORY = 50;

function getKey(prefix: string, userId?: string | null): string {
  return userId ? `${prefix}_${userId}` : prefix;
}

function getStoredHistory(userId?: string | null): Record<string, SavedPosition> {
  if (!userId) return {};
  try {
    const raw = localStorage.getItem(getKey(HISTORY_KEY_PREFIX, userId));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function getStoredLastSession(userId?: string | null): SavedPosition | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(getKey(LAST_SESSION_PREFIX, userId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function dedupeTracks(tracks: MixTrack[]): MixTrack[] {
  const seen = new Set<string>();
  const result: MixTrack[] = [];
  for (const track of tracks) {
    if (!track || !track.id || seen.has(track.id)) continue;
    seen.add(track.id);
    result.push(track);
  }
  return result;
}

function resolveCurrentIndex(queue: MixTrack[], currentTrack: MixTrack | null): number {
  if (!currentTrack || queue.length === 0) return -1;
  return queue.findIndex((t) => t.id === currentTrack.id);
}

export function computeCanGoNext(state: {
  currentTrack: MixTrack | null;
  queue: MixTrack[];
  currentIndex: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
}): boolean {
  const { currentTrack, queue, shuffle, repeatMode } = state;
  if (!currentTrack || queue.length <= 1) return false;
  if (shuffle || repeatMode === 'all') return true;
  const idx = state.currentIndex >= 0 ? state.currentIndex : resolveCurrentIndex(queue, currentTrack);
  return idx >= 0 && idx < queue.length - 1;
}

export function computeCanGoPrev(state: {
  currentTrack: MixTrack | null;
  queue: MixTrack[];
  currentIndex: number;
  repeatMode: RepeatMode;
  playHistory: string[];
}): boolean {
  const { currentTrack, queue, repeatMode, playHistory } = state;
  if (!currentTrack || queue.length <= 1) return false;
  const hasReachableHistory = playHistory.some(
    (id) => id !== currentTrack.id && queue.some((t) => t.id === id)
  );
  if (hasReachableHistory) return true;
  if (repeatMode === 'all') return true;
  const idx = state.currentIndex >= 0 ? state.currentIndex : resolveCurrentIndex(queue, currentTrack);
  return idx > 0;
}

// Engine hook callbacks registered by audioEngine.ts so store actions directly
// drive the persistent singleton HTMLAudioElement without circular imports.
interface AudioEngineHooks {
  onLoadTrack: (track: MixTrack, startTime: number, autoPlay: boolean) => void;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (volume: number, isMuted: boolean) => void;
  onPlaybackRateChange: (rate: number) => void;
  onStop: () => void;
  onMetadataSync: () => void;
  onQueueMaybeHydrate: (track: MixTrack) => void;
}

let engineHooks: AudioEngineHooks | null = null;

export function registerAudioEngineHooks(hooks: AudioEngineHooks): void {
  engineHooks = hooks;
}

interface PlayerState {
  currentUserId: string | null;
  currentTrack: MixTrack | null;
  isPlaying: boolean;
  playbackStatus: PlaybackStatus;
  errorMessage: string | null;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  progress: number;
  currentTime: number;
  duration: number;
  queue: MixTrack[];
  currentIndex: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playHistory: string[];
  history: Record<string, SavedPosition>;
  lastSession: SavedPosition | null;

  // Authoritative engine state sync (called by audioEngine.ts)
  _syncEngineState: (patch: {
    isPlaying?: boolean;
    playbackStatus?: PlaybackStatus;
    errorMessage?: string | null;
    currentTime?: number;
    duration?: number;
    progress?: number;
  }) => void;
  _syncVolumeFromSystem: (volume: number) => void;

  // Actions
  setCurrentUserId: (userId: string | null) => void;
  clearSession: () => void;
  resetPlayback: () => void;
  setTrack: (track: MixTrack, initialTime?: number) => void;
  play: (track?: MixTrack, initialTime?: number) => void;
  pause: () => void;
  togglePlay: () => void;
  seekTo: (time: number) => void;
  next: (fromEnded?: boolean) => boolean;
  prev: () => boolean;
  canGoNext: () => boolean;
  canGoPrev: () => boolean;
  setShuffle: (shuffle: boolean) => void;
  toggleShuffle: () => void;
  setRepeatMode: (mode: RepeatMode) => void;
  cycleRepeatMode: () => void;
  setPlaybackRate: (rate: number) => void;
  setVolume: (volume: number) => void;
  setMuted: (isMuted: boolean) => void;
  setProgress: (progress: number) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setQueue: (queue: MixTrack[]) => void;
  appendToQueueIfMissing: (tracks: MixTrack[]) => void;
  addToQueue: (track: MixTrack) => void;
  savePlaybackPosition: (mixId: string, currentTime: number, duration: number) => void;
  getPlaybackPosition: (mixId: string) => SavedPosition | null;
  close: () => void;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentUserId: null,
  currentTrack: null,
  isPlaying: false,
  playbackStatus: 'idle',
  errorMessage: null,
  volume: 0.8,
  isMuted: false,
  playbackRate: 1,
  progress: 0,
  currentTime: 0,
  duration: 0,
  queue: [],
  currentIndex: -1,
  shuffle: false,
  repeatMode: 'off',
  playHistory: [],
  history: {},
  lastSession: null,

  _syncEngineState: (patch) => {
    set((state) => ({
      ...state,
      ...patch,
    }));
  },

  _syncVolumeFromSystem: (volume) => {
    const safeVol = Math.max(0, Math.min(1, volume));
    set({
      volume: safeVol,
      isMuted: safeVol <= 0.005,
    });
  },

  setCurrentUserId: (newUserId: string | null) => {
    const previousUserId = get().currentUserId;
    if (newUserId === previousUserId) return;

    if (!newUserId) {
      engineHooks?.onStop();
      set({
        currentUserId: null,
        currentTrack: null,
        isPlaying: false,
        playbackStatus: 'idle',
        errorMessage: null,
        progress: 0,
        currentTime: 0,
        duration: 0,
        queue: [],
        currentIndex: -1,
        playHistory: [],
        history: {},
        lastSession: null,
      });
      return;
    }

    if (previousUserId && previousUserId !== newUserId) {
      engineHooks?.onStop();
      const newHistory = getStoredHistory(newUserId);
      const newLastSession = getStoredLastSession(newUserId);
      set({
        currentUserId: newUserId,
        currentTrack: null,
        isPlaying: false,
        playbackStatus: 'idle',
        errorMessage: null,
        progress: 0,
        currentTime: 0,
        duration: 0,
        queue: [],
        currentIndex: -1,
        playHistory: [],
        history: newHistory,
        lastSession: newLastSession,
      });
      return;
    }

    const userHistory = getStoredHistory(newUserId);
    const userLastSession = getStoredLastSession(newUserId);
    set({
      currentUserId: newUserId,
      history: userHistory,
      lastSession: userLastSession,
    });
  },

  resetPlayback: () => {
    engineHooks?.onStop();
    set({
      currentTrack: null,
      isPlaying: false,
      playbackStatus: 'idle',
      errorMessage: null,
      progress: 0,
      currentTime: 0,
      duration: 0,
      queue: [],
      currentIndex: -1,
      playHistory: [],
    });
  },

  clearSession: () => {
    engineHooks?.onStop();
    try {
      localStorage.removeItem(HISTORY_KEY_PREFIX);
      localStorage.removeItem(LAST_SESSION_PREFIX);
      localStorage.removeItem(GUEST_PLAYBACK_KEY);
    } catch {}

    set({
      currentUserId: null,
      currentTrack: null,
      isPlaying: false,
      playbackStatus: 'idle',
      errorMessage: null,
      progress: 0,
      currentTime: 0,
      duration: 0,
      queue: [],
      currentIndex: -1,
      playHistory: [],
      history: {},
      lastSession: null,
    });
  },

  setTrack: (track, initialTime) => {
    const state = get();
    const queue = state.queue;
    const index = queue.findIndex((t) => t.id === track.id);
    const newQueue = index === -1 ? [...queue, track] : [...queue];
    const newIndex = index === -1 ? newQueue.length - 1 : index;

    const saved = state.getPlaybackPosition(track.id);
    const startPos = typeof initialTime === 'number' ? initialTime : (saved?.currentTime || 0);
    const trackDur = track.duration || saved?.duration || 0;
    const initialProg = trackDur > 0 ? Math.min(1, startPos / trackDur) : 0;

    const nextHistory =
      state.currentTrack && state.currentTrack.id !== track.id
        ? [...state.playHistory.slice(-(MAX_PLAY_HISTORY - 1)), state.currentTrack.id]
        : state.playHistory;

    set({
      currentTrack: track,
      queue: newQueue,
      currentIndex: newIndex,
      progress: initialProg,
      currentTime: startPos,
      duration: trackDur,
      errorMessage: null,
      playHistory: nextHistory,
    });
    recordMixPlaybackTaste(track);
  },

  play: (track, initialTime) => {
    const prevTrack = get().currentTrack;
    if (track) {
      const isSameTrack = prevTrack?.id === track.id && typeof initialTime !== 'number';
      get().setTrack(track, initialTime);
      const startTime = get().currentTime;

      if (engineHooks) {
        if (isSameTrack) {
          engineHooks.onPlay();
        } else {
          set({ playbackStatus: 'loading', errorMessage: null });
          engineHooks.onLoadTrack(track, startTime, true);
        }
        if (get().queue.length <= 1) {
          engineHooks.onQueueMaybeHydrate(track);
        }
      } else {
        set({ isPlaying: true, playbackStatus: 'playing' });
      }
      return;
    }

    if (!get().currentTrack) return;
    if (engineHooks) {
      engineHooks.onPlay();
    } else {
      set({ isPlaying: true, playbackStatus: 'playing' });
    }
  },

  pause: () => {
    if (engineHooks) {
      engineHooks.onPause();
    } else {
      set({ isPlaying: false, playbackStatus: 'paused' });
    }
  },

  togglePlay: () => {
    const { isPlaying, currentTrack } = get();
    if (!currentTrack) return;
    if (isPlaying) {
      get().pause();
    } else {
      get().play();
    }
  },

  seekTo: (time) => {
    const duration = get().duration;
    const clamped = duration > 0 ? Math.max(0, Math.min(duration, time)) : Math.max(0, time);
    const progress = duration > 0 ? clamped / duration : 0;
    set({ currentTime: clamped, progress });
    engineHooks?.onSeek(clamped);
  },

  canGoNext: () => computeCanGoNext(get()),
  canGoPrev: () => computeCanGoPrev(get()),

  next: (fromEnded = false) => {
    const state = get();
    const { queue, currentTrack, shuffle, repeatMode, playHistory } = state;
    if (!currentTrack || queue.length === 0) return false;

    // Auto-ended track with repeat-one replays the same track cleanly
    if (fromEnded && repeatMode === 'one') {
      set({ progress: 0, currentTime: 0, errorMessage: null });
      if (engineHooks) {
        engineHooks.onSeek(0);
        engineHooks.onPlay();
      } else {
        set({ isPlaying: true, playbackStatus: 'playing' });
      }
      return true;
    }

    if (queue.length <= 1) {
      if (fromEnded) {
        set({ isPlaying: false, playbackStatus: 'paused' });
      }
      return false;
    }

    const activeIndex =
      state.currentIndex >= 0 && queue[state.currentIndex]?.id === currentTrack.id
        ? state.currentIndex
        : resolveCurrentIndex(queue, currentTrack);

    let nextIndex = -1;

    if (shuffle) {
      // Avoid repeating the current track or the most recent tracks in playHistory
      const recentIds = new Set(playHistory.slice(-Math.min(5, Math.max(0, queue.length - 2))));
      recentIds.add(currentTrack.id);
      let candidates = queue
        .map((t, idx) => ({ t, idx }))
        .filter(({ t, idx }) => idx !== activeIndex && !recentIds.has(t.id));
      if (candidates.length === 0) {
        candidates = queue.map((t, idx) => ({ t, idx })).filter(({ idx }) => idx !== activeIndex);
      }
      if (candidates.length > 0) {
        nextIndex = candidates[Math.floor(Math.random() * candidates.length)].idx;
      }
    } else if (activeIndex + 1 < queue.length) {
      nextIndex = activeIndex + 1;
    } else if (repeatMode === 'all') {
      nextIndex = 0;
    }

    if (nextIndex === -1) {
      if (fromEnded) {
        set({ isPlaying: false, playbackStatus: 'paused' });
      }
      return false;
    }

    const nextTrack = queue[nextIndex];
    const updatedHistory = [
      ...playHistory.slice(-(MAX_PLAY_HISTORY - 1)),
      currentTrack.id,
    ];

    set({
      currentTrack: nextTrack,
      currentIndex: nextIndex,
      progress: 0,
      currentTime: 0,
      duration: nextTrack.duration || 0,
      errorMessage: null,
      playHistory: updatedHistory,
      ...(engineHooks ? { playbackStatus: 'loading' as PlaybackStatus } : { isPlaying: true, playbackStatus: 'playing' as PlaybackStatus }),
    });
    recordMixPlaybackTaste(nextTrack);
    engineHooks?.onLoadTrack(nextTrack, 0, true);
    return true;
  },

  prev: () => {
    const state = get();
    const { queue, currentTrack, repeatMode, playHistory } = state;
    if (!currentTrack || queue.length <= 1) return false;

    const activeIndex =
      state.currentIndex >= 0 && queue[state.currentIndex]?.id === currentTrack.id
        ? state.currentIndex
        : resolveCurrentIndex(queue, currentTrack);

    // 1. Prefer playHistory so Previous works reliably even in shuffle mode
    const remainingHistory = [...playHistory];
    let prevIndex = -1;
    while (remainingHistory.length > 0) {
      const candidateId = remainingHistory.pop()!;
      if (candidateId === currentTrack.id) continue;
      const foundIdx = queue.findIndex((t) => t.id === candidateId);
      if (foundIdx !== -1) {
        prevIndex = foundIdx;
        break;
      }
    }

    // 2. Fallback to sequential queue order
    if (prevIndex === -1) {
      if (activeIndex > 0) {
        prevIndex = activeIndex - 1;
      } else if (repeatMode === 'all') {
        prevIndex = queue.length - 1;
      }
    }

    if (prevIndex === -1) {
      return false;
    }

    const prevTrack = queue[prevIndex];
    set({
      currentTrack: prevTrack,
      currentIndex: prevIndex,
      progress: 0,
      currentTime: 0,
      duration: prevTrack.duration || 0,
      errorMessage: null,
      playHistory: remainingHistory,
      ...(engineHooks ? { playbackStatus: 'loading' as PlaybackStatus } : { isPlaying: true, playbackStatus: 'playing' as PlaybackStatus }),
    });
    recordMixPlaybackTaste(prevTrack);
    engineHooks?.onLoadTrack(prevTrack, 0, true);
    return true;
  },

  setShuffle: (shuffle) => {
    set({ shuffle });
    engineHooks?.onMetadataSync();
  },

  toggleShuffle: () => {
    set((state) => ({ shuffle: !state.shuffle }));
    engineHooks?.onMetadataSync();
  },

  setRepeatMode: (repeatMode) => {
    set({ repeatMode });
    engineHooks?.onMetadataSync();
  },

  cycleRepeatMode: () => {
    set((state) => {
      const nextMode: RepeatMode =
        state.repeatMode === 'off' ? 'all' : state.repeatMode === 'all' ? 'one' : 'off';
      return { repeatMode: nextMode };
    });
    engineHooks?.onMetadataSync();
  },

  setPlaybackRate: (rate) => {
    const safeRate = Math.max(0.5, Math.min(2, rate));
    set({ playbackRate: safeRate });
    engineHooks?.onPlaybackRateChange(safeRate);
  },

  setVolume: (volume) => {
    const safeVol = Math.max(0, Math.min(1, volume));
    set({ volume: safeVol, isMuted: false });
    engineHooks?.onVolumeChange(safeVol, false);
  },

  setMuted: (isMuted) => {
    set({ isMuted });
    engineHooks?.onVolumeChange(get().volume, isMuted);
  },

  setProgress: (progress) => set({ progress }),
  setCurrentTime: (currentTime) => set({ currentTime }),
  setDuration: (duration) => set({ duration }),

  setQueue: (rawQueue) => {
    const deduped = dedupeTracks(rawQueue);
    const currentTrack = get().currentTrack;
    let nextQueue = deduped;
    let nextIndex = resolveCurrentIndex(nextQueue, currentTrack);

    // If a track is currently playing and caller replaced queue after play(),
    // preserve currentIndex cleanly instead of wiping it to -1.
    if (currentTrack && nextQueue.length > 0 && nextIndex === -1) {
      nextQueue = [currentTrack, ...nextQueue];
      nextIndex = 0;
    }

    set({ queue: nextQueue, currentIndex: nextIndex });
    engineHooks?.onMetadataSync();
  },

  appendToQueueIfMissing: (tracks) => {
    set((state) => {
      const existingIds = new Set(state.queue.map((t) => t.id));
      const additions = tracks.filter((t) => t && t.id && !existingIds.has(t.id));
      if (additions.length === 0) return {};
      const nextQueue = [...state.queue, ...additions];
      const nextIndex =
        state.currentIndex >= 0
          ? state.currentIndex
          : resolveCurrentIndex(nextQueue, state.currentTrack);
      return { queue: nextQueue, currentIndex: nextIndex };
    });
    engineHooks?.onMetadataSync();
  },

  addToQueue: (track) => {
    set((state) => {
      if (state.queue.some((t) => t.id === track.id)) return {};
      const nextQueue = [...state.queue, track];
      const nextIndex =
        state.currentIndex >= 0
          ? state.currentIndex
          : resolveCurrentIndex(nextQueue, state.currentTrack);
      return { queue: nextQueue, currentIndex: nextIndex };
    });
    engineHooks?.onMetadataSync();
  },

  savePlaybackPosition: (mixId, currentTime, duration) => {
    const userId = get().currentUserId;
    if (!userId) return;

    const currentTrack = get().currentTrack;
    if (!currentTrack || currentTrack.id !== mixId || currentTime < 2) return;

    const progress = duration > 0 ? currentTime / duration : 0;
    const savedItem: SavedPosition = {
      mixId,
      currentTime,
      duration,
      progress,
      timestamp: Date.now(),
      track: currentTrack,
    };

    const history = { ...get().history, [mixId]: savedItem };
    try {
      localStorage.setItem(getKey(HISTORY_KEY_PREFIX, userId), JSON.stringify(history));
      localStorage.setItem(getKey(LAST_SESSION_PREFIX, userId), JSON.stringify(savedItem));
    } catch {}

    set({ history, lastSession: savedItem });
  },

  getPlaybackPosition: (mixId) => {
    const userId = get().currentUserId;
    if (!userId) return null;

    const history = get().history;
    const saved = history[mixId];
    if (saved && saved.progress < 0.96) {
      return saved;
    }
    return null;
  },

  close: () => {
    engineHooks?.onStop();
    set({
      currentTrack: null,
      isPlaying: false,
      playbackStatus: 'idle',
      errorMessage: null,
      progress: 0,
      currentTime: 0,
    });
  },
}));
