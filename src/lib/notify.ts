import { toast } from 'sonner';

const recentToastTimestamps = new Map<string, number>();

function isDuplicateToast(key: string, windowMs = 3000): boolean {
  const now = Date.now();
  const prev = recentToastTimestamps.get(key);
  if (prev && now - prev < windowMs) {
    return true;
  }
  recentToastTimestamps.set(key, now);
  return false;
}

export interface NotifyOptions {
  description?: string;
  dedupeKey?: string;
  duration?: number;
  onUndo?: () => void;
  actionLabel?: string;
  onAction?: () => void;
}

export const notify = {
  success(message: string, options?: NotifyOptions) {
    const key = options?.dedupeKey || `success:${message}`;
    if (isDuplicateToast(key)) return;

    toast.success(message, {
      description: options?.description,
      duration: options?.duration || 4000,
      action: options?.onUndo
        ? {
            label: 'Undo',
            onClick: options.onUndo,
          }
        : options?.onAction && options?.actionLabel
        ? {
            label: options.actionLabel,
            onClick: options.onAction,
          }
        : undefined,
    });
  },

  error(message: string, options?: NotifyOptions) {
    const key = options?.dedupeKey || `error:${message}`;
    if (isDuplicateToast(key, 2000)) return;

    toast.error(message, {
      description: options?.description,
      duration: options?.duration || 5000,
      action:
        options?.onAction && options?.actionLabel
          ? {
              label: options.actionLabel,
              onClick: options.onAction,
            }
          : undefined,
    });
  },

  info(message: string, options?: NotifyOptions) {
    const key = options?.dedupeKey || `info:${message}`;
    if (isDuplicateToast(key)) return;

    toast(message, {
      description: options?.description,
      duration: options?.duration || 4000,
      action:
        options?.onAction && options?.actionLabel
          ? {
              label: options.actionLabel,
              onClick: options.onAction,
            }
          : undefined,
    });
  },
};
