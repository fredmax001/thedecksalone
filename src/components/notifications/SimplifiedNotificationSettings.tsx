import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { toast } from 'sonner';

export interface NotificationCategoryItem {
  key: string;
  label: string;
  description: string;
}

const EVERYONE_CATEGORIES: NotificationCategoryItem[] = [
  {
    key: 'newMixes',
    label: 'New Mixes',
    description: 'Notifications when followed DJs upload new mixes',
  },
  {
    key: 'commentsReplies',
    label: 'Comments & Replies',
    description: 'Notifications when someone comments on or replies to your content',
  },
  {
    key: 'likesReups',
    label: 'Likes & Re-ups',
    description: 'Notifications when users like or re-up your mixes',
  },
  {
    key: 'newFollowers',
    label: 'New Followers',
    description: 'Notifications when someone follows your profile',
  },
  {
    key: 'messages',
    label: 'Messages',
    description: 'Notifications about new messages',
  },
  {
    key: 'eventsBookings',
    label: 'Events & Bookings',
    description: 'Notifications about relevant events and booking activities',
  },
  {
    key: 'platformUpdates',
    label: 'Platform Updates',
    description: 'Important Deck Salone platform announcements and updates',
  },
  {
    key: 'marketingPromotions',
    label: 'Marketing & Promotions',
    description: 'Promotional announcements, offers and campaigns',
  },
];

const DJ_ONLY_CATEGORIES: NotificationCategoryItem[] = [
  {
    key: 'mixMilestones',
    label: 'Mix Milestones',
    description: 'Notifications when your mixes reach important engagement milestones',
  },
  {
    key: 'weeklyDjReports',
    label: 'Weekly DJ Reports',
    description: 'Weekly performance and engagement reports',
  },
  {
    key: 'verificationPlaylistUpdates',
    label: 'Verification & Playlist Updates',
    description: 'Updates regarding DJ verification and playlist-related activities',
  },
];

const DEFAULT_PREFS: Record<string, boolean> = {
  newMixes: true,
  commentsReplies: true,
  likesReups: true,
  newFollowers: true,
  messages: true,
  eventsBookings: true,
  platformUpdates: true,
  marketingPromotions: true,
  mixMilestones: true,
  weeklyDjReports: true,
  verificationPlaylistUpdates: true,
};

interface SimplifiedNotificationSettingsProps {
  isDj: boolean;
}

export default function SimplifiedNotificationSettings({
  isDj,
}: SimplifiedNotificationSettingsProps) {
  const [prefs, setPrefs] = useState<Record<string, boolean>>(DEFAULT_PREFS);
  const [serverIsDj, setServerIsDj] = useState<boolean>(isDj);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    api
      .get('/notifications/preferences')
      .then((res) => {
        if (!mounted) return;
        const data = res.data?.data;
        if (data?.simplified && typeof data.simplified === 'object') {
          setPrefs({ ...DEFAULT_PREFS, ...data.simplified });
        }
        if (typeof data?.isDj === 'boolean') {
          setServerIsDj(data.isDj);
        }
      })
      .catch(() => {
        // Keep defaults on transient fetch failure
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const showDjSection = Boolean(isDj || serverIsDj);

  const handleToggle = async (key: string) => {
    const previousValue = prefs[key] !== false;
    const nextValue = !previousValue;

    // Optimistic UI update — no full-screen reload or unmount
    setPrefs((prev) => ({ ...prev, [key]: nextValue }));
    setSavingKey(key);

    try {
      const res = await api.patch('/notifications/preferences', {
        categories: { [key]: nextValue },
      });
      const updatedSimplified = res.data?.data?.simplified;
      if (updatedSimplified && typeof updatedSimplified === 'object') {
        setPrefs((prev) => ({ ...prev, ...updatedSimplified }));
      }
    } catch {
      // Roll back optimistic state on error
      setPrefs((prev) => ({ ...prev, [key]: previousValue }));
      toast.error('Could not save notification preference. Please try again.');
    } finally {
      setSavingKey((curr) => (curr === key ? null : curr));
    }
  };

  const renderSection = (heading: string, items: NotificationCategoryItem[]) => (
    <section className="py-2">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#FFF559] pb-2">
        {heading}
      </h3>
      <div className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
        {items.map((item) => {
          const checked = prefs[item.key] !== false;
          const busy = savingKey === item.key;
          return (
            <div
              key={item.key}
              className="flex items-center justify-between gap-4 py-3.5"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-white leading-snug">
                  {item.label}
                </p>
                <p className="text-xs text-[#999999] mt-0.5 leading-relaxed">
                  {item.description}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-label={item.label}
                disabled={loading || busy}
                onClick={() => handleToggle(item.key)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFF559] disabled:opacity-60 cursor-pointer ${
                  checked ? 'bg-[#FFF559]' : 'bg-[#2A2A2A]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                    checked
                      ? 'translate-x-[22px] bg-black'
                      : 'translate-x-[2px] bg-white'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );

  if (loading) {
    return (
      <div className="bg-black py-2 space-y-6">
        <div className="space-y-3">
          <div className="h-3.5 w-24 rounded skeleton-shimmer" />
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between py-3.5 border-b border-white/[0.08]"
            >
              <div className="space-y-1.5 flex-1 pr-4">
                <div className="h-4 w-36 rounded skeleton-shimmer" />
                <div className="h-3 w-64 max-w-full rounded skeleton-shimmer" />
              </div>
              <div className="h-6 w-11 rounded-full skeleton-shimmer shrink-0" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-black space-y-6">
      {renderSection('EVERYONE', EVERYONE_CATEGORIES)}
      {showDjSection && renderSection('DJs ONLY', DJ_ONLY_CATEGORIES)}
    </div>
  );
}
