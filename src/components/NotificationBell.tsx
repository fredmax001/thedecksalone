import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import {
  Bell,
  CheckCheck,
  Loader2,
  X,
  Trash2,
  Settings,
  User as UserIcon,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn, getAvatarImageUrl, imageFallback, mixImageFallback } from '@/lib/utils';
import { api, getMediaUrl } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useUserRole } from '@/hooks/useUserRole';
import { toast } from 'sonner';
import {
  useNotifications,
  useUnreadNotificationCount,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
  useClearAllNotifications,
  useOpenNotification,
  type NotificationItem,
} from '@/hooks/useNotifications';

export const notificationConfig: Record<string, { label: string }> = {
  BOOKING_CREATED: { label: 'Booking' },
  BOOKING_STATUS_CHANGED: { label: 'Booking' },
  COUNTER_OFFER: { label: 'Offer' },
  NEW_MESSAGE: { label: 'Message' },
  NEW_FOLLOWER: { label: 'Follow' },
  MIX_LIKED: { label: 'Like' },
  MIX_REUPPED: { label: 'Re-up' },
  MIX_COMMENTED: { label: 'Comment' },
  COMMENT_REPLIED: { label: 'Reply' },
  COMMENT_LIKED: { label: 'Comment Like' },
  MIX_DOWNLOADED: { label: 'Download' },
  MIX_UPLOAD_FAILED: { label: 'Upload Failed' },
  NEW_MIX: { label: 'New Mix' },
  EVENT_REMINDER: { label: 'Event' },
  EVENT_CREATED: { label: 'Event' },
  EVENT_UPDATED: { label: 'Event Update' },
  EVENT_CANCELLED: { label: 'Event Cancelled' },
  TICKET_PURCHASED: { label: 'Ticket' },
  TICKET_APPROVED: { label: 'Ticket' },
  TICKET_DECLINED: { label: 'Ticket' },
  SYSTEM: { label: 'System' },
  PAYMENT_RECEIVED: { label: 'Payment' },
  PAYMENT_FAILED: { label: 'Payment' },
  REVIEW_RECEIVED: { label: 'Review' },
  VERIFICATION_STATUS: { label: 'Verification' },
  SUBSCRIPTION_STATUS: { label: 'Subscription' },
  SECURITY_ALERT: { label: 'Security' },
  RECOMMENDATION: { label: 'For You' },
  INACTIVITY_NUDGE: { label: 'Discover' },
  DJ_MILESTONE: { label: 'Milestone' },
  WEEKEND_WARMUP: { label: 'Weekend Mix' },
};

const SHEET_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'MIXES', label: 'Mixes' },
  { key: 'ENGAGEMENT', label: 'Engagement' },
  { key: 'BOOKINGS', label: 'Bookings' },
  { key: 'EVENTS', label: 'Events' },
] as const;

const AVATAR_PALETTE = [
  'bg-violet-600',
  'bg-sky-600',
  'bg-emerald-600',
  'bg-fuchsia-600',
  'bg-amber-600',
  'bg-rose-600',
];

function getInitialBg(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

function formatRelativeTime(iso: string): string {
  try {
    const d = new Date(iso);
    const diffMs = Date.now() - d.getTime();
    if (diffMs < 60_000) return 'Just now';
    if (diffMs >= 86_400_000 && diffMs < 172_800_000) return 'Yesterday';
    return formatDistanceToNow(d, { addSuffix: true });
  } catch {
    return '';
  }
}

function buildActionLine(item: NotificationItem): { verb: string; highlight?: string } {
  const type = String(item.type || '').toUpperCase();
  const body = (item.body || '').trim();
  const title = (item.title || '').trim();
  const quotedMatch = body.match(/"([^"]+)"/) || title.match(/"([^"]+)"/);
  const quotedTitle = quotedMatch?.[1];

  if (type === 'NEW_FOLLOWER') return { verb: 'followed you' };
  if (type === 'MIX_LIKED') return { verb: 'liked', highlight: quotedTitle || item.title };
  if (type === 'MIX_REUPPED') return { verb: 're-upped', highlight: quotedTitle || item.title };
  if (type === 'MIX_COMMENTED') return { verb: 'commented on', highlight: quotedTitle || body };
  if (type === 'COMMENT_REPLIED') return { verb: 'replied to your comment', highlight: quotedTitle };
  if (type === 'MIX_DOWNLOADED') return { verb: 'downloaded', highlight: quotedTitle || item.title };
  if (type === 'NEW_MIX') return { verb: 'dropped a new mix', highlight: quotedTitle || item.title };

  if (item.actor?.displayName && body.toLowerCase().startsWith(item.actor.displayName.toLowerCase())) {
    const rest = body.slice(item.actor.displayName.length).trim();
    return { verb: rest || title };
  }
  return { verb: body || title };
}

function SlideUpNotificationRow({
  item,
  onCloseSheet,
}: {
  item: NotificationItem;
  onCloseSheet: () => void;
}) {
  const navigate = useNavigate();
  const markRead = useMarkNotificationRead();
  const openNotification = useOpenNotification();
  const [following, setFollowing] = useState(Boolean(item.actor?.isFollowing));
  const [followLoading, setFollowLoading] = useState(false);

  const actorName = item.actor?.displayName || null;
  const actorHandle = item.actor?.username ? `@${item.actor.username}` : null;
  const hasActorAvatar = Boolean(item.actor?.avatar);
  const avatarSrc = hasActorAvatar ? getAvatarImageUrl(item.actor!.avatar!) : null;
  const artworkSrc = item.artworkUrl ? getMediaUrl(item.artworkUrl, 160) : null;
  const isFollowNotif = item.type === 'NEW_FOLLOWER' && Boolean(item.actor?.djId);
  const ctaLabel =
    typeof item.metadata?.ctaLabel === 'string' && item.metadata.ctaLabel.trim()
      ? item.metadata.ctaLabel.trim()
      : null;

  const { verb, highlight } = buildActionLine(item);
  const initialLetter = (actorName || item.title || 'D').trim().charAt(0).toUpperCase();

  const handleOpen = () => {
    if (!item.read) {
      markRead.mutate(item.id);
    }
    openNotification.mutate(item.id);
    onCloseSheet();
    if (item.actionUrl) {
      navigate(item.actionUrl);
    } else if (item.actor?.djId) {
      navigate(`/dj/${item.actor.username || item.actor.djId}`);
    } else {
      navigate('/user/notifications');
    }
  };

  const handleFollowToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!item.actor?.djId || followLoading) return;
    const next = !following;
    setFollowing(next);
    setFollowLoading(true);
    try {
      if (next) {
        await api.post(`/djs/${item.actor.djId}/follow`);
        toast.success(`Following ${actorName || 'DJ'}`);
      } else {
        await api.delete(`/djs/${item.actor.djId}/follow`);
        toast.info(`Unfollowed ${actorName || 'DJ'}`);
      }
    } catch {
      setFollowing(!next);
      toast.error('Could not update follow status');
    } finally {
      setFollowLoading(false);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleOpen();
        }
      }}
      className="flex items-center gap-3.5 px-4 py-3.5 hover:bg-white/[0.03] active:bg-white/[0.05] transition-colors cursor-pointer"
    >
      {/* Left: Circular Avatar with Unread Dot */}
      <div className="relative shrink-0">
        {avatarSrc ? (
          <img
            src={avatarSrc}
            alt={actorName || 'Deck Salone'}
            onError={imageFallback}
            className="w-11 h-11 rounded-full object-cover bg-[#1A1A1A]"
          />
        ) : actorName ? (
          <div
            className={cn(
              'w-11 h-11 rounded-full flex items-center justify-center text-base font-bold text-white',
              getInitialBg(actorName)
            )}
          >
            {initialLetter}
          </div>
        ) : (
          <div className="w-11 h-11 rounded-full bg-[#191919] border border-white/10 flex items-center justify-center">
            {item.type === 'NEW_FOLLOWER' ? (
              <UserIcon className="w-5 h-5 text-neutral-300" />
            ) : (
              <img src="/deck.webp" alt="Deck Salone" className="w-6 h-6 object-contain" />
            )}
          </div>
        )}
        {!item.read && (
          <span
            aria-label="Unread"
            className="absolute -top-0.5 right-0 w-2.5 h-2.5 rounded-full bg-[#FFF559] ring-2 ring-[#0A0A0A]"
          />
        )}
      </div>

      {/* Middle: Actor Name + Handle + Action + Highlighted Target + Timestamp */}
      <div className="flex-1 min-w-0">
        {actorName ? (
          <>
            <p className="text-[14px] leading-snug truncate">
              <span className="font-bold text-[#FFF559]">{actorName}</span>
              {actorHandle && (
                <span className="text-neutral-400 font-normal ml-1.5">{actorHandle}</span>
              )}
            </p>
            <p className="text-[14px] leading-snug text-white mt-0.5 line-clamp-2">
              <span>{verb}</span>
              {highlight && (
                <>
                  {' '}
                  <span className="font-semibold text-[#FFF559]">{highlight}</span>
                </>
              )}
            </p>
          </>
        ) : (
          <>
            <p className="text-[14px] font-bold text-[#FFF559] leading-snug line-clamp-1">
              {item.title}
            </p>
            <p className="text-[13px] text-white/90 leading-snug mt-0.5 line-clamp-2">
              {item.body}
            </p>
          </>
        )}
        <p className="text-xs text-neutral-500 mt-1">{formatRelativeTime(item.createdAt)}</p>
      </div>

      {/* Right: Follow Pill OR Square Mix/Event Artwork OR CTA Pill */}
      <div className="shrink-0 ml-1">
        {isFollowNotif ? (
          <button
            type="button"
            disabled={followLoading}
            onClick={handleFollowToggle}
            className={cn(
              'px-4 py-1.5 rounded-full text-xs font-bold transition-colors border',
              following
                ? 'border-white/20 bg-white/10 text-neutral-300'
                : 'border-[#FFF559] text-white hover:bg-[#FFF559] hover:text-black'
            )}
          >
            {following ? 'Following' : 'Follow'}
          </button>
        ) : artworkSrc ? (
          <img
            src={artworkSrc}
            alt=""
            onError={mixImageFallback}
            className="w-11 h-11 rounded-md object-cover bg-[#1A1A1A]"
          />
        ) : ctaLabel ? (
          <span className="inline-block px-3 py-1.5 rounded-full bg-[#FFF559] text-black text-xs font-bold">
            {ctaLabel.length > 16 ? 'Open' : ctaLabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}

interface NotificationBellProps {
  className?: string;
  variant?: 'ghost' | 'outline';
}

export default function NotificationBell({ className, variant = 'ghost' }: NotificationBellProps) {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { isDj } = useUserRole();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<string>('ALL');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const { data: notificationsData, isLoading } = useNotifications({
    limit: 30,
    category: category === 'ALL' ? undefined : category,
  });
  const { data: unreadCount = 0 } = useUnreadNotificationCount();
  const markAllRead = useMarkAllNotificationsRead();
  const clearAll = useClearAllNotifications();

  const notifications = notificationsData?.items || [];
  const settingsPath = isDj ? '/dashboard/settings?tab=notifications' : '/user/settings?tab=notifications';

  // Lock background scroll & close on Escape while slide-up sheet is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const sheetContent = (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[200] flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Notifications"
        >
          {/* Dimmed backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/75 backdrop-blur-xs"
          />

          {/* Almost-full-page Slide-Up Sheet */}
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="relative z-10 w-full sm:max-w-lg h-[92dvh] sm:h-[88dvh] bg-[#0A0A0A] border-t sm:border border-white/10 rounded-t-[24px] flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Top Grab Handle */}
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1 rounded-full bg-white/25" />
            </div>

            {/* Sheet Header: Deck Salone Mark + NOTIFICATIONS + Actions + Close X */}
            <div className="flex items-center justify-between px-4 pt-1 pb-3 border-b border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2.5">
                <img src="/deck.webp" alt="Deck Salone" className="w-6 h-6 object-contain" />
                <h2 className="font-display text-lg font-black tracking-tight uppercase text-white">
                  Notifications
                </h2>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FFF559] text-black text-[11px] font-bold">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {user && (
                  <button
                    type="button"
                    aria-label="Notification Settings"
                    onClick={() => {
                      setOpen(false);
                      navigate(settingsPath);
                    }}
                    className="p-2 rounded-full text-neutral-400 hover:text-[#FFF559] hover:bg-white/5 transition-colors"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                )}
                {notifications.length > 0 && (
                  <button
                    type="button"
                    aria-label="Clear all notifications"
                    onClick={() => setConfirmClearOpen(true)}
                    disabled={clearAll.isPending}
                    className="p-2 rounded-full text-neutral-400 hover:text-red-400 hover:bg-white/5 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close notifications"
                  onClick={() => setOpen(false)}
                  className="p-2 rounded-full text-white hover:text-[#FFF559] hover:bg-white/5 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Category Tabs */}
            <div className="flex items-center gap-5 px-4 border-b border-white/[0.08] overflow-x-auto no-scrollbar shrink-0">
              {SHEET_TABS.map((t) => {
                const active = category === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setCategory(t.key)}
                    className={cn(
                      'py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors',
                      active
                        ? 'border-[#FFF559] text-[#FFF559]'
                        : 'border-transparent text-neutral-400 hover:text-white'
                    )}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Scrollable Notification Feed */}
            <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-white/[0.08]">
              {isLoading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-6 h-6 text-[#FFF559] animate-spin" />
                </div>
              ) : notifications.length === 0 ? (
                <div className="text-center py-16 px-6">
                  <Bell className="w-9 h-9 text-neutral-600 mx-auto mb-3" />
                  <p className="text-sm font-semibold text-white">No notifications yet</p>
                  <p className="text-xs text-neutral-500 mt-1">
                    Likes, followers, mix drops, bookings, and event updates will appear here.
                  </p>
                </div>
              ) : (
                notifications.map((item) => (
                  <SlideUpNotificationRow
                    key={item.id}
                    item={item}
                    onCloseSheet={() => setOpen(false)}
                  />
                ))
              )}
            </div>

            {/* Sticky Bottom Bar: Mark All as Read */}
            {unreadCount > 0 && (
              <div className="px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-[#0A0A0A] shrink-0">
                <button
                  type="button"
                  disabled={markAllRead.isPending}
                  onClick={() => markAllRead.mutate()}
                  className="w-full py-3 rounded-full bg-[#FFF559] text-black font-bold text-sm flex items-center justify-center gap-2 hover:brightness-95 active:scale-[0.99] transition disabled:opacity-60"
                >
                  <CheckCheck className="w-4 h-4" />
                  {markAllRead.isPending ? 'Marking as read...' : 'Mark All as Read'}
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size="icon"
        aria-label="Notifications"
        onClick={() => setOpen(true)}
        className={cn(
          'relative w-9 h-9 rounded-full bg-black-surface/80 border border-white/10 hover:border-gold/40 text-text-muted hover:text-gold transition-all shrink-0',
          className
        )}
      >
        <Bell className="w-4 h-4 text-gold" />
        {unreadCount > 0 && (
          <Badge className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 flex items-center justify-center bg-gold text-black text-[0.5625rem] font-bold border-0 rounded-full">
            {unreadCount > 99 ? '99+' : unreadCount}
          </Badge>
        )}
      </Button>

      {typeof document !== 'undefined' && createPortal(sheetContent, document.body)}

      <AlertDialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <AlertDialogContent className="z-[220] bg-[#111111] border border-white/10 text-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Clear all notifications?</AlertDialogTitle>
            <AlertDialogDescription className="text-neutral-400">
              This will permanently remove all notifications from your notification history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-transparent border-white/15 text-white hover:bg-white/10">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => clearAll.mutate()}
              className="bg-red-600 text-white hover:bg-red-500"
            >
              Clear All
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
