import { useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  MoreVertical,
  Settings,
  Trash2,
  ListPlus,
  Bell,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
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
import {
  useNotifications,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
  useClearAllNotifications,
  useOpenNotification,
  type NotificationItem,
} from '@/hooks/useNotifications';
import { useAuthStore } from '@/stores/authStore';
import { useUserRole } from '@/hooks/useUserRole';
import { api, getMediaUrl } from '@/lib/api';
import { getAvatarImageUrl } from '@/lib/utils';
import { toast } from 'sonner';
import SEOHead from '@/components/SEOHead';

type CategoryTab = 'ALL' | 'MIXES' | 'ENGAGEMENT' | 'BOOKINGS' | 'EVENTS';

const CATEGORY_TABS: Array<{ id: CategoryTab; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'MIXES', label: 'Mixes' },
  { id: 'ENGAGEMENT', label: 'Engagement' },
  { id: 'BOOKINGS', label: 'Bookings' },
  { id: 'EVENTS', label: 'Events' },
];

function formatRelativeTimestamp(dateStr: string): string {
  const date = new Date(dateStr);
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function stripLeadingSymbols(text: string): string {
  return (text || '').replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\u2600-\u27BF\s]+/gu, '').trim();
}

export default function Notifications() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { isDj } = useUserRole();
  const [category, setCategory] = useState<CategoryTab>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [limit, setLimit] = useState(25);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [followedOverride, setFollowedOverride] = useState<Record<string, boolean>>({});
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);

  const { data, isLoading, isFetching, error, refetch } = useNotifications({
    page: 1,
    limit,
    unreadOnly,
    category,
  });

  const markRead = useMarkNotificationRead();
  const openNotification = useOpenNotification();
  const markAllRead = useMarkAllNotificationsRead();
  const clearAll = useClearAllNotifications();

  const items = data?.items || [];
  const meta = data?.meta;
  const unreadCount = meta?.unreadCount ?? items.filter((n) => !n.read).length;
  const hasMore = Boolean(meta && items.length < meta.total);

  const settingsPath = isDj ? '/dashboard/settings?tab=notifications' : '/user/settings?tab=notifications';

  const resolveDestination = (n: NotificationItem): string => {
    if (n.actionUrl) return n.actionUrl;
    const t = (n.type || '').toUpperCase();
    if (t.includes('BOOKING') || t.includes('COUNTER_OFFER')) {
      return isDj ? '/dashboard/bookings' : '/user/bookings';
    }
    if (t.includes('MESSAGE')) return isDj ? '/dashboard/messages' : '/user/messages';
    if (t.includes('TICKET')) return '/user/tickets';
    if (t.includes('EVENT')) return n.entityId ? `/events/${n.entityId}` : '/events';
    if (t.includes('MIX')) return n.entityId ? `/mix/${n.entityId}` : '/mixes';
    if (t.includes('SUBSCRIPTION')) return isDj ? '/dashboard/subscription' : '/pricing';
    return '/discover';
  };

  const handleNotificationTap = (n: NotificationItem) => {
    if (!n.read) {
      openNotification.mutate(n.id);
    }
    navigate(resolveDestination(n));
  };

  const handleFollowToggle = async (e: React.MouseEvent, djId: string, currentlyFollowing: boolean) => {
    e.stopPropagation();
    if (followBusyId === djId) return;
    setFollowBusyId(djId);
    const next = !currentlyFollowing;
    setFollowedOverride((prev) => ({ ...prev, [djId]: next }));
    try {
      await api.post(`/djs/${djId}/follow`);
    } catch {
      setFollowedOverride((prev) => ({ ...prev, [djId]: currentlyFollowing }));
      toast.error('Could not update follow status');
    } finally {
      setFollowBusyId(null);
    }
  };

  return (
    <div className="min-h-dvh bg-black text-white pb-28">
      <SEOHead title="Notifications" description="Your Deck Salone notifications and updates." />

      <div className="max-w-2xl mx-auto">
        {/* Top Bar */}
        <header className="sticky sticky-below-header z-20 bg-black/95 backdrop-blur-md">
          <div className="flex items-center justify-between px-4 h-14">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate(-1)}
                aria-label="Go back"
                className="p-1.5 -ml-1.5 text-white hover:text-[#FFF559] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="text-lg font-bold tracking-tight text-white">Notifications</h1>
            </div>

            <div className="relative">
              <button
                type="button"
                aria-label="Notification options"
                onClick={() => setMenuOpen((o) => !o)}
                className="p-2 text-[#CCCCCC] hover:text-white transition-colors cursor-pointer"
              >
                <MoreVertical className="w-5 h-5" />
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 mt-1 w-52 bg-[#111111] border border-white/10 rounded-xl py-1 z-40 shadow-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setUnreadOnly((v) => !v);
                        setMenuOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm text-white hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
                    >
                      <span>Unread Only</span>
                      <span className="text-xs text-[#FFF559]">{unreadOnly ? 'On' : 'Off'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate(settingsPath);
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm text-white hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-[#999999]" />
                      Notification Settings
                    </button>
                    {items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setConfirmClearOpen(true);
                        }}
                        className="w-full px-4 py-2.5 text-left text-sm text-red-400 hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        Clear All
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Category Tabs — exact reference underline style */}
          <nav
            aria-label="Notification categories"
            className="flex items-center gap-5 px-4 overflow-x-auto no-scrollbar border-b border-white/[0.08]"
          >
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`relative py-2.5 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active ? 'text-[#FFF559]' : 'text-[#999999] hover:text-white'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FFF559] rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>
        </header>

        {/* Loading Skeletons */}
        {isLoading && (
          <div className="divide-y divide-white/[0.08] px-4">
            {Array.from({ length: 7 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 py-4">
                <div className="w-11 h-11 rounded-full skeleton-shimmer shrink-0" />
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="h-3.5 w-3/4 rounded skeleton-shimmer" />
                  <div className="h-3 w-1/2 rounded skeleton-shimmer" />
                  <div className="h-2.5 w-20 rounded skeleton-shimmer" />
                </div>
                <div className="w-11 h-11 rounded-md skeleton-shimmer shrink-0" />
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {!isLoading && error && (
          <div className="px-4 py-16 text-center space-y-3">
            <p className="text-sm text-[#CCCCCC]">Could not load notifications right now.</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="px-5 py-2 rounded-full bg-[#FFF559] text-black text-xs font-bold cursor-pointer"
            >
              Try Again
            </button>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !error && items.length === 0 && (
          <div className="px-4 py-20 text-center space-y-2">
            <Bell className="w-7 h-7 text-[#666666] mx-auto mb-2" />
            <p className="text-base font-semibold text-white">
              {unreadOnly ? 'No unread notifications' : 'No notifications yet'}
            </p>
            <p className="text-xs text-[#999999] max-w-xs mx-auto">
              Updates about mixes, engagement, bookings, events, and your account will appear here.
            </p>
          </div>
        )}

        {/* Compact Notification Rows */}
        {!isLoading && !error && items.length > 0 && (
          <ul className="divide-y divide-white/[0.08]">
            {items.map((n) => {
              const cleanTitle = stripLeadingSymbols(n.title);
              const cleanBody = stripLeadingSymbols(n.body);
              const isSystem =
                n.type === 'SYSTEM' || n.type === 'SUBSCRIPTION_STATUS' || n.type === 'SECURITY_ALERT';
              const actorName = n.actor?.displayName || (isSystem ? 'Deck Salone' : '');
              const avatarSrc = n.actor?.avatar
                ? getAvatarImageUrl(n.actor.avatar)
                : isSystem
                ? '/deck.webp'
                : null;
              const artworkSrc = n.artworkUrl ? getMediaUrl(n.artworkUrl, 160) : null;
              const isFollowNotif = n.type === 'NEW_FOLLOWER' && Boolean(n.actor?.djId);
              const isFollowing =
                n.actor?.djId && followedOverride[n.actor.djId] !== undefined
                  ? followedOverride[n.actor.djId]
                  : Boolean(n.actor?.isFollowing);
              const isPlaylistAdd = n.type === 'MIX_REUPPED' || cleanTitle.toLowerCase().includes('playlist');
              const ctaLabel = n.metadata?.ctaLabel as string | undefined;

              return (
                <li
                  key={n.id}
                  onClick={() => handleNotificationTap(n)}
                  className={`flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-white/[0.03] cursor-pointer ${
                    !n.read ? 'bg-white/[0.02]' : ''
                  }`}
                >
                  {/* Left: Avatar + subtle unread indicator */}
                  <div className="relative shrink-0">
                    {avatarSrc ? (
                      <img
                        src={avatarSrc}
                        alt={actorName || 'Deck Salone'}
                        className="w-11 h-11 rounded-full object-cover bg-[#181818]"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-[#181818] border border-[#FFF559]/40 flex items-center justify-center">
                        <img src="/deck.webp" alt="Deck Salone" className="w-7 h-7 object-contain" />
                      </div>
                    )}
                    {!n.read && (
                      <span
                        aria-label="Unread"
                        className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#FFF559] ring-2 ring-black"
                      />
                    )}
                  </div>

                  {/* Middle: Yellow highlight + clean copy + muted timestamp */}
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] leading-snug text-white">
                      {actorName ? (
                        <>
                          <span className="font-semibold text-[#FFF559]">{actorName}</span>{' '}
                          <span className="text-white/95">
                            {cleanTitle.toLowerCase().startsWith(actorName.toLowerCase())
                              ? cleanTitle.slice(actorName.length).trim()
                              : cleanTitle}
                          </span>
                        </>
                      ) : (
                        <span className="font-semibold text-[#FFF559]">{cleanTitle}</span>
                      )}
                    </p>
                    {cleanBody && (
                      <p className="text-[13px] text-[#CCCCCC] mt-0.5 line-clamp-2 leading-snug">
                        {cleanBody}
                      </p>
                    )}
                    <div className="flex items-center gap-3 mt-1">
                      <span className="text-xs text-[#888888]">
                        {formatRelativeTimestamp(n.createdAt)}
                      </span>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            markRead.mutate(n.id);
                          }}
                          className="text-[11px] text-[#FFF559] hover:underline cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Right: Artwork thumbnail, Follow button, CTA, or Chevron */}
                  <div className="shrink-0 flex items-center">
                    {isFollowNotif && n.actor?.djId ? (
                      <button
                        type="button"
                        disabled={followBusyId === n.actor.djId}
                        onClick={(e) => handleFollowToggle(e, n.actor!.djId!, isFollowing)}
                        className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                          isFollowing
                            ? 'bg-white/10 text-white'
                            : 'border border-[#FFF559] text-[#FFF559] hover:bg-[#FFF559] hover:text-black'
                        }`}
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                    ) : artworkSrc ? (
                      <img
                        src={artworkSrc}
                        alt=""
                        className="w-11 h-11 rounded-md object-cover bg-[#181818]"
                      />
                    ) : ctaLabel ? (
                      <span className="px-3 py-1.5 rounded-full bg-[#FFF559] text-black text-[11px] font-bold whitespace-nowrap">
                        {ctaLabel}
                      </span>
                    ) : isPlaylistAdd ? (
                      <ListPlus className="w-5 h-5 text-[#CCCCCC]" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[#777777]" />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Load more pagination */}
        {hasMore && (
          <div className="px-4 py-4 text-center">
            <button
              type="button"
              disabled={isFetching}
              onClick={() => setLimit((prev) => prev + 25)}
              className="text-xs font-semibold text-[#FFF559] hover:underline cursor-pointer disabled:opacity-50"
            >
              {isFetching ? 'Loading...' : 'Load more'}
            </button>
          </div>
        )}

        {/* Bottom Yellow Mark All as Read CTA (exact reference Screen 1) */}
        {user && unreadCount > 0 && (
          <div className="sticky bottom-20 md:bottom-6 px-4 pt-4">
            <button
              type="button"
              disabled={markAllRead.isPending}
              onClick={() => markAllRead.mutate()}
              className="w-full py-3.5 rounded-full bg-[#FFF559] text-black font-bold text-sm hover:brightness-105 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer shadow-lg"
            >
              {markAllRead.isPending ? 'Marking as Read...' : 'Mark All as Read'}
            </button>
          </div>
        )}
      </div>

      {/* Clear All Confirmation */}
      <AlertDialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <AlertDialogContent className="bg-[#111111] border border-white/10 text-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Clear all notifications?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#999999]">
              This removes all notifications from your inbox. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-transparent border-white/15 text-white hover:bg-white/10">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                clearAll.mutate();
                setConfirmClearOpen(false);
              }}
              className="bg-red-600 text-white hover:bg-red-500"
            >
              Clear All
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
