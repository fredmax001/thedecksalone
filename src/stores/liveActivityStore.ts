import { create } from 'zustand';

export type LiveActivityKind =
  | 'mix-upload'
  | 'audio-processing'
  | 'file-download'
  | 'event-publishing'
  | 'booking-processing';

export type LiveActivityStatus = 'active' | 'completed' | 'failed';

export interface LiveActivityItem {
  id: string;
  kind: LiveActivityKind;
  title: string;
  detail?: string;
  /** Actual numeric progress (0-100) ONLY when real progress is measured; null for indeterminate operations */
  progress: number | null;
  status: LiveActivityStatus;
  actionUrl?: string;
  onRetry?: () => void;
  updatedAt: number;
}

interface LiveActivityState {
  activities: LiveActivityItem[];
  upsertActivity: (item: Omit<LiveActivityItem, 'updatedAt'>) => void;
  updateProgress: (id: string, progress: number | null, detail?: string) => void;
  completeActivity: (id: string, detail?: string, actionUrl?: string, autoDismissMs?: number) => void;
  failActivity: (id: string, detail: string, onRetry?: () => void) => void;
  dismissActivity: (id: string) => void;
}

export const useLiveActivityStore = create<LiveActivityState>((set, get) => ({
  activities: [],

  upsertActivity: (item) => {
    set((state) => {
      const idx = state.activities.findIndex((a) => a.id === item.id);
      const next: LiveActivityItem = { ...item, updatedAt: Date.now() };
      if (idx >= 0) {
        const copy = [...state.activities];
        copy[idx] = next;
        return { activities: copy };
      }
      return { activities: [next, ...state.activities].slice(0, 5) };
    });
  },

  updateProgress: (id, progress, detail) => {
    set((state) => ({
      activities: state.activities.map((a) =>
        a.id === id
          ? {
              ...a,
              progress: typeof progress === 'number' ? Math.max(0, Math.min(100, Math.round(progress))) : null,
              ...(detail !== undefined ? { detail } : {}),
              updatedAt: Date.now(),
            }
          : a
      ),
    }));
  },

  completeActivity: (id, detail, actionUrl, autoDismissMs = 4500) => {
    set((state) => ({
      activities: state.activities.map((a) =>
        a.id === id
          ? {
              ...a,
              status: 'completed',
              progress: a.progress !== null ? 100 : null,
              ...(detail !== undefined ? { detail } : {}),
              ...(actionUrl !== undefined ? { actionUrl } : {}),
              updatedAt: Date.now(),
            }
          : a
      ),
    }));

    if (autoDismissMs > 0) {
      setTimeout(() => {
        get().dismissActivity(id);
      }, autoDismissMs);
    }
  },

  failActivity: (id, detail, onRetry) => {
    set((state) => ({
      activities: state.activities.map((a) =>
        a.id === id
          ? {
              ...a,
              status: 'failed',
              detail,
              onRetry,
              updatedAt: Date.now(),
            }
          : a
      ),
    }));
  },

  dismissActivity: (id) => {
    set((state) => ({
      activities: state.activities.filter((a) => a.id !== id),
    }));
  },
}));
