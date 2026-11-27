import { useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { buildQueryString } from '@/lib/url';
import { getApiErrorMessage } from '@/lib/apiErrors';
import { useAuthStore } from '@/stores/authStore';
import { dispatchIncomingPushBanner } from '@/components/notifications/PushBannerStack';

interface NotificationsPage {
  items: NotificationItem[];
  meta: NotificationMeta;
}

export interface NotificationActor {
  id: string;
  displayName: string;
  username: string;
  avatar?: string | null;
  verified?: boolean;
  djId?: string | null;
  isFollowing?: boolean;
}

export interface NotificationItem {
  id: string;
  type: string;
  category?: string;
  priority?: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
  groupKey?: string | null;
  title: string;
  body: string;
  read: boolean;
  actionUrl?: string;
  entityId?: string;
  entityType?: string;
  metadata?: Record<string, any>;
  actor?: NotificationActor | null;
  artworkUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationMeta {
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface NotificationBadges {
  notifications: number;
  messages: number;
  bookings: number;
  total: number;
}

/* ─── Fetch notifications with filtering & pagination ─── */
export function useNotifications(options?: {
  page?: number;
  limit?: number;
  unreadOnly?: boolean;
  category?: string;
  search?: string;
}) {
  const { page = 1, limit = 20, unreadOnly = false, category = 'ALL', search = '' } = options || {};
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  return useQuery({
    queryKey: ['notifications', page, limit, unreadOnly, category, search],
    queryFn: async () => {
      const qs = buildQueryString({
        page,
        limit,
        ...(unreadOnly ? { unreadOnly: 'true' } : {}),
        ...(category && category !== 'ALL' ? { category } : {}),
        ...(search && search.trim() ? { search: search.trim() } : {}),
      });
      const res = await api.get(`/notifications${qs}`);
      return {
        items: (res.data.data || []) as NotificationItem[],
        meta: res.data.meta as NotificationMeta,
      };
    },
    enabled: isAuthenticated,
  });
}

/**
 * Updates application icon badge on iOS PWA / WebKit
 */
export function updateAppBadge(count: number) {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  try {
    if (count > 0 && 'setAppBadge' in navigator) {
      (navigator as any).setAppBadge(count).catch(() => {});
    } else if ('clearAppBadge' in navigator) {
      (navigator as any).clearAppBadge().catch(() => {});
    }
  } catch {
    // Ignore unsupported browser errors
  }
}

/* ─── Fetch unread count only ─── */
export function useUnreadNotificationCount() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: ['notifications-unread-count'],
    queryFn: async () => {
      const res = await api.get('/notifications/unread-count');
      const count = (res.data.data?.count || 0) as number;
      updateAppBadge(count);
      return count;
    },
    enabled: isAuthenticated,
    refetchInterval: 45000,
  });
}

/* ─── Fetch unified navigation badge counts (notifications, messages, bookings) ─── */
export function useNotificationBadges() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery<NotificationBadges>({
    queryKey: ['notification-badges'],
    queryFn: async () => {
      const res = await api.get('/notifications/badges');
      const data = res.data.data || { notifications: 0, messages: 0, bookings: 0, total: 0 };
      updateAppBadge(data.notifications || 0);
      return data as NotificationBadges;
    },
    enabled: isAuthenticated,
    refetchInterval: 45000,
  });
}

/* ─── Real-time Server-Sent Events (SSE) subscription & Timezone Auto-Sync ─── */
export function useRealtimeNotifications() {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const token = useAuthStore((s) => s.token);
  const timezoneSyncedRef = useRef(false);

  // Auto-detect & sync user IANA timezone once per session
  useEffect(() => {
    if (!isAuthenticated || timezoneSyncedRef.current) return;
    timezoneSyncedRef.current = true;
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) {
        api.post('/notifications/timezone', { timezone: tz }).catch(() => {});
      }
    } catch {
      // ignore
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !token || typeof window === 'undefined' || typeof EventSource === 'undefined') {
      return;
    }

    const baseUrl = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
    const streamUrl = `${baseUrl}/notifications/stream?token=${encodeURIComponent(token)}`;

    let es: EventSource | null = null;
    try {
      es = new EventSource(streamUrl);

      es.addEventListener('notification:new', (evt: MessageEvent) => {
        try {
          const parsed = JSON.parse(evt.data);
          const notif = parsed?.payload?.notification as NotificationItem | undefined;
          if (notif) {
            dispatchIncomingPushBanner({
              id: notif.id || `live-${Date.now()}`,
              type: notif.type,
              category: notif.category,
              priority: notif.priority,
              title: notif.title,
              body: notif.body,
              actionUrl: notif.actionUrl,
              groupKey: notif.groupKey,
              createdAt: notif.createdAt || new Date().toISOString(),
            });
          }
          queryClient.invalidateQueries({ queryKey: ['notifications'] });
          queryClient.invalidateQueries({ queryKey: ['user-notifications'] });
          queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
          queryClient.invalidateQueries({ queryKey: ['notification-badges'] });
        } catch {
          // ignore
        }
      });

      es.addEventListener('notification:badges', (evt: MessageEvent) => {
        try {
          const parsed = JSON.parse(evt.data);
          const badges = parsed?.payload as NotificationBadges | undefined;
          if (badges && typeof badges.notifications === 'number') {
            queryClient.setQueryData(['notification-badges'], badges);
            queryClient.setQueryData(['notifications-unread-count'], badges.notifications);
            updateAppBadge(badges.notifications);
          }
        } catch {
          // ignore
        }
      });

      const handleStateSync = () => {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        queryClient.invalidateQueries({ queryKey: ['user-notifications'] });
        queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
        queryClient.invalidateQueries({ queryKey: ['notification-badges'] });
      };

      es.addEventListener('notification:read', handleStateSync);
      es.addEventListener('notification:read-all', handleStateSync);
      es.addEventListener('notification:dismissed', handleStateSync);
      es.addEventListener('notification:cleared', handleStateSync);
    } catch {
      // Fallback to standard polling if SSE is blocked
    }

    return () => {
      if (es) {
        es.close();
      }
    };
  }, [isAuthenticated, token, queryClient]);
}

/* ─── Mark single notification as read ─── */
export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.patch(`/notifications/${id}/read`);
      return res.data;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      await queryClient.cancelQueries({ queryKey: ['notifications-unread-count'] });
      const previousPages = queryClient.getQueriesData<NotificationsPage>({ queryKey: ['notifications'] });
      const previousCount = queryClient.getQueryData<number>(['notifications-unread-count']);
      queryClient.setQueriesData<NotificationsPage>({ queryKey: ['notifications'] }, (old) => {
        if (!old) return old;
        const wasUnread = old.items.some((n) => n.id === id && !n.read);
        return {
          ...old,
          items: old.items.map((n) => (n.id === id ? { ...n, read: true } : n)),
          meta: wasUnread
            ? { ...old.meta, unreadCount: Math.max(0, old.meta.unreadCount - 1) }
            : old.meta,
        };
      });
      if (
        typeof previousCount === 'number' &&
        previousPages.some(([, page]) => page?.items.some((n) => n.id === id && !n.read))
      ) {
        queryClient.setQueryData<number>(['notifications-unread-count'], Math.max(0, previousCount - 1));
      }
      return { previousPages, previousCount };
    },
    onError: (error, _id, context) => {
      context?.previousPages?.forEach(([queryKey, data]) => {
        queryClient.setQueryData(queryKey, data);
      });
      if (context?.previousCount !== undefined) {
        queryClient.setQueryData(['notifications-unread-count'], context.previousCount);
      }
      toast.error('Could not mark notification read: ' + getApiErrorMessage(error, 'Unknown error'));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      queryClient.invalidateQueries({ queryKey: ['notification-badges'] });
    },
  });
}

/* ─── Track notification open + mark read ─── */
export function useOpenNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post(`/notifications/${id}/open`);
      return res.data;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['user-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      queryClient.invalidateQueries({ queryKey: ['notification-badges'] });
    },
  });
}

/* ─── Mark all notifications as read ─── */
export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await api.patch('/notifications/read-all');
      return res.data;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      await queryClient.cancelQueries({ queryKey: ['notifications-unread-count'] });
      const previousPages = queryClient.getQueriesData<NotificationsPage>({ queryKey: ['notifications'] });
      const previousCount = queryClient.getQueryData<number>(['notifications-unread-count']);
      queryClient.setQueriesData<NotificationsPage>({ queryKey: ['notifications'] }, (old) =>
        old
          ? {
              ...old,
              items: old.items.map((n) => ({ ...n, read: true })),
              meta: { ...old.meta, unreadCount: 0 },
            }
          : old
      );
      queryClient.setQueryData<number>(['notifications-unread-count'], 0);
      return { previousPages, previousCount };
    },
    onError: (error, _vars, context) => {
      context?.previousPages?.forEach(([queryKey, data]) => {
        queryClient.setQueryData(queryKey, data);
      });
      if (context?.previousCount !== undefined) {
        queryClient.setQueryData(['notifications-unread-count'], context.previousCount);
      }
      toast.error('Could not mark notification read: ' + getApiErrorMessage(error, 'Unknown error'));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      queryClient.invalidateQueries({ queryKey: ['notification-badges'] });
    },
  });
}

/* ─── Clear all notifications ─── */
export function useClearAllNotifications() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await api.delete('/notifications/clear-all');
      return res.data;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      await queryClient.cancelQueries({ queryKey: ['notifications-unread-count'] });
      const previousPages = queryClient.getQueriesData<NotificationsPage>({ queryKey: ['notifications'] });
      const previousCount = queryClient.getQueryData<number>(['notifications-unread-count']);
      queryClient.setQueriesData<NotificationsPage>({ queryKey: ['notifications'] }, (old) =>
        old
          ? { ...old, items: [], meta: { ...old.meta, total: 0, unreadCount: 0 } }
          : old
      );
      queryClient.setQueryData<number>(['notifications-unread-count'], 0);
      return { previousPages, previousCount };
    },
    onError: (error, _vars, context) => {
      context?.previousPages?.forEach(([queryKey, data]) => {
        queryClient.setQueryData(queryKey, data);
      });
      if (context?.previousCount !== undefined) {
        queryClient.setQueryData(['notifications-unread-count'], context.previousCount);
      }
      toast.error('Could not clear notifications: ' + getApiErrorMessage(error, 'Unknown error'));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      queryClient.invalidateQueries({ queryKey: ['notification-badges'] });
    },
  });
}

/* ─── Delete / dismiss single notification ─── */
export function useDeleteNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/notifications/${id}`);
      return res.data;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      await queryClient.cancelQueries({ queryKey: ['notifications-unread-count'] });
      await queryClient.cancelQueries({ queryKey: ['user-notifications'] });
      const previousPages = queryClient.getQueriesData<NotificationsPage>({ queryKey: ['notifications'] });
      const previousCount = queryClient.getQueryData<number>(['notifications-unread-count']);
      const previousLists = queryClient.getQueriesData<NotificationItem[]>({ queryKey: ['user-notifications'] });
      const wasUnread =
        previousPages.some(([, page]) => page?.items.some((n) => n.id === id && !n.read)) ||
        previousLists.some(([, list]) => list?.some((n) => n.id === id && !n.read));
      queryClient.setQueriesData<NotificationsPage>({ queryKey: ['notifications'] }, (old) =>
        old
          ? {
              ...old,
              items: old.items.filter((n) => n.id !== id),
              meta: {
                ...old.meta,
                total: Math.max(0, old.meta.total - 1),
                unreadCount: wasUnread ? Math.max(0, old.meta.unreadCount - 1) : old.meta.unreadCount,
              },
            }
          : old
      );
      queryClient.setQueriesData<NotificationItem[]>({ queryKey: ['user-notifications'] }, (old) =>
        old ? old.filter((n) => n.id !== id) : old
      );
      if (typeof previousCount === 'number' && wasUnread) {
        queryClient.setQueryData<number>(['notifications-unread-count'], Math.max(0, previousCount - 1));
      }
      return { previousPages, previousCount, previousLists };
    },
    onError: (error, _id, context) => {
      context?.previousPages?.forEach(([queryKey, data]) => {
        queryClient.setQueryData(queryKey, data);
      });
      context?.previousLists?.forEach(([queryKey, data]) => {
        queryClient.setQueryData(queryKey, data);
      });
      if (context?.previousCount !== undefined) {
        queryClient.setQueryData(['notifications-unread-count'], context.previousCount);
      }
      toast.error('Could not dismiss notification: ' + getApiErrorMessage(error, 'Unknown error'));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      queryClient.invalidateQueries({ queryKey: ['user-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notification-badges'] });
    },
  });
}

/* ─── Notification Preferences (Categories x Channels + Quiet Hours & DND) ─── */
export function useNotificationPreferences() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: ['notification-preferences'],
    queryFn: async () => {
      const res = await api.get('/notifications/preferences');
      return res.data.data?.preferences;
    },
    enabled: isAuthenticated,
  });
}

export function useUpdateNotificationPreferences() {
  const queryClient = useQueryClient();
  const fetchMe = useAuthStore((s) => s.fetchMe);
  return useMutation({
    mutationFn: async (payload: {
      timezone?: string;
      preferredNotificationStart?: string;
      preferredNotificationEnd?: string;
      quietHoursStart?: string | null;
      quietHoursEnd?: string | null;
      dndUntil?: string | null;
      allowWeekendNotifications?: boolean;
      notificationFrequencyLimit?: number;
      categories?: Record<string, boolean>;
    }) => {
      const res = await api.patch('/notifications/preferences', payload);
      return res.data.data?.preferences;
    },
    onSuccess: (prefs) => {
      queryClient.setQueryData(['notification-preferences'], prefs);
      fetchMe().catch(() => {});
      toast.success('Notification preferences saved');
    },
    onError: (error) => {
      toast.error('Failed to update notification preferences: ' + getApiErrorMessage(error, 'Unknown error'));
    },
  });
}
