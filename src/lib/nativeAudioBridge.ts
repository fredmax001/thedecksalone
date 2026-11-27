import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NowPlayingPayload {
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  duration: number;
  currentTime: number;
  playbackRate: number;
  isPlaying: boolean;
  canNext: boolean;
  canPrev: boolean;
}

export interface NativeRemoteCommandEvent {
  command: 'play' | 'pause' | 'togglePlayPause' | 'next' | 'previous' | 'seek';
  positionTime?: number;
}

export interface NativeAudioInterruptionEvent {
  type: 'began' | 'ended';
  shouldResume: boolean;
}

export interface NativeAudioRouteChangeEvent {
  reason: string;
  shouldPause: boolean;
}

interface DeckAudioSessionPlugin {
  activateSession(): Promise<{ active: boolean; error?: string }>;
  deactivateSession(): Promise<{ active: boolean; error?: string }>;
  updateNowPlaying(payload: NowPlayingPayload): Promise<{ updated: boolean }>;
  clearNowPlaying(): Promise<{ cleared: boolean }>;
  addListener(
    eventName: 'remoteCommand',
    listenerFunc: (event: NativeRemoteCommandEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'audioInterruption',
    listenerFunc: (event: NativeAudioInterruptionEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'audioRouteChange',
    listenerFunc: (event: NativeAudioRouteChangeEvent) => void
  ): Promise<PluginListenerHandle>;
}

const DeckAudioSession = registerPlugin<DeckAudioSessionPlugin>('DeckAudioSession');

export function isNativeIosAudioSupported(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
  } catch {
    return false;
  }
}

export async function activateNativeAudioSession(): Promise<boolean> {
  if (!isNativeIosAudioSupported()) return false;
  try {
    const res = await DeckAudioSession.activateSession();
    return Boolean(res?.active);
  } catch {
    return false;
  }
}

export async function deactivateNativeAudioSession(): Promise<void> {
  if (!isNativeIosAudioSupported()) return;
  try {
    await DeckAudioSession.deactivateSession();
  } catch {
    // Ignore native cleanup errors
  }
}

export async function updateNativeNowPlaying(payload: NowPlayingPayload): Promise<void> {
  if (!isNativeIosAudioSupported()) return;
  try {
    await DeckAudioSession.updateNowPlaying(payload);
  } catch {
    // Ignore transient bridge errors
  }
}

export async function clearNativeNowPlaying(): Promise<void> {
  if (!isNativeIosAudioSupported()) return;
  try {
    await DeckAudioSession.clearNowPlaying();
  } catch {
    // Ignore transient bridge errors
  }
}

export interface NativeAudioEventCallbacks {
  onRemoteCommand: (event: NativeRemoteCommandEvent) => void;
  onInterruption: (event: NativeAudioInterruptionEvent) => void;
  onRouteChange: (event: NativeAudioRouteChangeEvent) => void;
}

export function subscribeNativeAudioEvents(callbacks: NativeAudioEventCallbacks): () => void {
  if (!isNativeIosAudioSupported()) {
    return () => {};
  }

  const handles: PluginListenerHandle[] = [];
  let disposed = false;

  const register = async () => {
    try {
      const h1 = await DeckAudioSession.addListener('remoteCommand', callbacks.onRemoteCommand);
      if (disposed) {
        h1.remove();
        return;
      }
      handles.push(h1);

      const h2 = await DeckAudioSession.addListener('audioInterruption', callbacks.onInterruption);
      if (disposed) {
        h2.remove();
        return;
      }
      handles.push(h2);

      const h3 = await DeckAudioSession.addListener('audioRouteChange', callbacks.onRouteChange);
      if (disposed) {
        h3.remove();
        return;
      }
      handles.push(h3);
    } catch {
      // Plugin not available in this build/runtime
    }
  };

  void register();

  return () => {
    disposed = true;
    while (handles.length > 0) {
      const handle = handles.pop();
      try {
        handle?.remove();
      } catch {
        // Ignore
      }
    }
  };
}
