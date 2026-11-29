jest.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: jest.fn(() => false),
    getPlatform: jest.fn(() => 'web'),
  },
}));

jest.mock('@/lib/recommendations', () => ({
  recordMixPlaybackTaste: jest.fn(),
}));

import { Capacitor } from '@capacitor/core';
import {
  CANONICAL_PUBLIC_ORIGIN,
  buildPublicUrl,
  ensurePublicShareUrl,
  getDjShareUrl,
  getEmbedMixUrl,
  getEventOnsiteUrl,
  getEventShareUrl,
  getPublicOrigin,
  isLocalOrNativeOrigin,
} from '@/lib/publicUrl';
import { getMixShareUrl } from '@/lib/slug';
import {
  computeCanGoNext,
  computeCanGoPrev,
  usePlayerStore,
  type MixTrack,
} from '@/stores/playerStore';

const makeTrack = (id: string, title: string): MixTrack => ({
  id,
  title,
  dj: `DJ ${id}`,
  duration: 1800,
  cover: '/mix-placeholder.jpg',
  genre: 'Afrobeats',
  audioUrl: `https://decksalone.com/stream/${id}.mp3`,
});

describe('Public share URL generation (Android/iOS Capacitor & Web)', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    (Capacitor.isNativePlatform as jest.Mock).mockReturnValue(false);
    (globalThis as any).window = originalWindow;
  });

  test('detects disallowed local and Capacitor WebView origins', () => {
    expect(isLocalOrNativeOrigin('https://localhost')).toBe(true);
    expect(isLocalOrNativeOrigin('http://localhost:5173')).toBe(true);
    expect(isLocalOrNativeOrigin('http://127.0.0.1:3000')).toBe(true);
    expect(isLocalOrNativeOrigin('capacitor://localhost')).toBe(true);
    expect(isLocalOrNativeOrigin('ionic://localhost')).toBe(true);
    expect(isLocalOrNativeOrigin('http://192.168.1.42:8080')).toBe(true);
    expect(isLocalOrNativeOrigin('https://decksalone.com')).toBe(false);
    expect(isLocalOrNativeOrigin('https://staging.decksalone.com')).toBe(false);
  });

  test('never emits https://localhost on Android Capacitor WebView', () => {
    (Capacitor.isNativePlatform as jest.Mock).mockReturnValue(true);
    (globalThis as any).window = {
      location: { origin: 'https://localhost', pathname: '/fred-max/best-of-3-step-2026', search: '' },
    };

    expect(getPublicOrigin()).toBe(CANONICAL_PUBLIC_ORIGIN);
    expect(
      getMixShareUrl({
        id: 'mix-1',
        slug: 'best-of-3-step-2026',
        djUsername: 'fred-max',
      })
    ).toBe('https://decksalone.com/fred-max/best-of-3-step-2026');
    expect(getDjShareUrl('fred-max')).toBe('https://decksalone.com/dj/fred-max');
    expect(getEventShareUrl('evt-42')).toBe('https://decksalone.com/events/evt-42');
    expect(getEventOnsiteUrl('evt-42')).toBe('https://decksalone.com/events/evt-42/onsite');
    expect(getEmbedMixUrl('mix-1')).toBe('https://decksalone.com/embed/mix/mix-1');
  });

  test('never emits capacitor://localhost on iOS Capacitor WebView', () => {
    (Capacitor.isNativePlatform as jest.Mock).mockReturnValue(true);
    (globalThis as any).window = {
      location: { origin: 'capacitor://localhost', pathname: '/dj/dj-max', search: '' },
    };

    expect(getPublicOrigin()).toBe('https://decksalone.com');
    expect(ensurePublicShareUrl('capacitor://localhost/fred-max/best-of-3-step-2026')).toBe(
      'https://decksalone.com/fred-max/best-of-3-step-2026'
    );
  });

  test('rewrites accidental https://localhost URLs while preserving path, query, and staging origins', () => {
    expect(ensurePublicShareUrl('https://localhost/fred-max/best-of-3-step-2026?ref=share')).toBe(
      'https://decksalone.com/fred-max/best-of-3-step-2026?ref=share'
    );
    expect(ensurePublicShareUrl('https://staging.decksalone.com/events/abc')).toBe(
      'https://staging.decksalone.com/events/abc'
    );
    expect(buildPublicUrl('/events/abc', 'https://staging.decksalone.com')).toBe(
      'https://staging.decksalone.com/events/abc'
    );
  });
});

describe('Player store queue, Next/Prev, shuffle, repeat, and authoritative state sync', () => {
  beforeEach(() => {
    usePlayerStore.setState({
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
    });
  });

  test('setQueue preserves currentIndex when called after play()', () => {
    const t1 = makeTrack('1', 'Mix One');
    const t2 = makeTrack('2', 'Mix Two');
    const t3 = makeTrack('3', 'Mix Three');

    usePlayerStore.getState().play(t2);
    usePlayerStore.getState().setQueue([t1, t2, t3]);

    const state = usePlayerStore.getState();
    expect(state.currentIndex).toBe(1);
    expect(computeCanGoNext(state)).toBe(true);
    expect(computeCanGoPrev(state)).toBe(true);
  });

  test('navigates Next and Previous cleanly and enforces queue boundaries when repeat is off', () => {
    const t1 = makeTrack('1', 'Mix One');
    const t2 = makeTrack('2', 'Mix Two');
    const t3 = makeTrack('3', 'Mix Three');

    usePlayerStore.getState().setQueue([t1, t2, t3]);
    usePlayerStore.getState().play(t1);

    // At start of queue: Previous disabled, Next enabled
    expect(usePlayerStore.getState().canGoPrev()).toBe(false);
    expect(usePlayerStore.getState().canGoNext()).toBe(true);
    expect(usePlayerStore.getState().prev()).toBe(false);

    // Next -> t2
    expect(usePlayerStore.getState().next()).toBe(true);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('2');
    expect(usePlayerStore.getState().canGoPrev()).toBe(true);
    expect(usePlayerStore.getState().canGoNext()).toBe(true);

    // Next -> t3 (end of queue)
    expect(usePlayerStore.getState().next()).toBe(true);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('3');
    expect(usePlayerStore.getState().canGoNext()).toBe(false);
    expect(usePlayerStore.getState().next()).toBe(false);

    // Prev -> t2 -> t1
    expect(usePlayerStore.getState().prev()).toBe(true);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('2');
    expect(usePlayerStore.getState().prev()).toBe(true);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('1');
  });

  test('supports repeatMode all wraparound and repeatMode one on track end', () => {
    const t1 = makeTrack('1', 'Mix One');
    const t2 = makeTrack('2', 'Mix Two');

    usePlayerStore.getState().setQueue([t1, t2]);
    usePlayerStore.getState().play(t2);
    usePlayerStore.getState().setRepeatMode('all');

    expect(usePlayerStore.getState().canGoNext()).toBe(true);
    expect(usePlayerStore.getState().next()).toBe(true);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('1');

    // Repeat One replays current track on ended
    usePlayerStore.getState().setRepeatMode('one');
    usePlayerStore.getState().setCurrentTime(500);
    expect(usePlayerStore.getState().next(true)).toBe(true);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('1');
    expect(usePlayerStore.getState().currentTime).toBe(0);
  });

  test('shuffle picks a different track and Previous returns via playHistory', () => {
    const tracks = [makeTrack('1', 'One'), makeTrack('2', 'Two'), makeTrack('3', 'Three')];
    usePlayerStore.getState().setQueue(tracks);
    usePlayerStore.getState().play(tracks[0]);
    usePlayerStore.getState().setShuffle(true);

    expect(usePlayerStore.getState().next()).toBe(true);
    const secondId = usePlayerStore.getState().currentTrack?.id;
    expect(secondId).not.toBe('1');

    expect(usePlayerStore.getState().prev()).toBe(true);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('1');
  });

  test('authoritative engine sync updates playbackStatus and prevents fake playing state', () => {
    const t1 = makeTrack('1', 'Mix One');
    usePlayerStore.getState().play(t1);
    expect(usePlayerStore.getState().isPlaying).toBe(true);

    // Simulate OS interruption or stream failure reported by audioEngine
    usePlayerStore.getState()._syncEngineState({
      isPlaying: false,
      playbackStatus: 'error',
      errorMessage: 'Stream connection lost',
    });

    expect(usePlayerStore.getState().isPlaying).toBe(false);
    expect(usePlayerStore.getState().playbackStatus).toBe('error');
    expect(usePlayerStore.getState().errorMessage).toBe('Stream connection lost');
  });

  test('syncs hardware volume changes from native iOS without breaking mute boundaries', () => {
    usePlayerStore.getState()._syncVolumeFromSystem(0.45);
    expect(usePlayerStore.getState().volume).toBeCloseTo(0.45);
    expect(usePlayerStore.getState().isMuted).toBe(false);

    usePlayerStore.getState()._syncVolumeFromSystem(0);
    expect(usePlayerStore.getState().volume).toBe(0);
    expect(usePlayerStore.getState().isMuted).toBe(true);
  });
});
