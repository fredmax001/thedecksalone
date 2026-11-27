import { useState, useEffect } from 'react';
import {
  Bell,
  Clock,
  Globe,
  Moon,
  ShieldAlert,
  CheckCircle2,
  Loader2,
  Smartphone,
  Mail,
  AppWindow,
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from '@/hooks/useNotifications';
import api from '@/lib/api';
import { toast } from 'sonner';

interface CategoryDefinition {
  id: string;
  title: string;
  description: string;
  essential?: boolean;
  inAppKeys: string[];
  pushKeys: string[];
  emailKeys: string[];
}

const PREFERENCE_CATEGORIES: CategoryDefinition[] = [
  {
    id: 'bookings',
    title: 'Booking Notifications',
    description: 'New booking requests, status changes, counter-offers, and payment confirmations.',
    inAppKeys: ['inAppBookings'],
    pushKeys: ['pushBookings'],
    emailKeys: ['emailBookings'],
  },
  {
    id: 'new_mixes',
    title: 'New Mixes',
    description: 'New mix releases from DJs you follow and mixes in your selected genres.',
    inAppKeys: ['inAppNewMixes'],
    pushKeys: ['pushNewMixes'],
    emailKeys: ['emailNewMixes'],
  },
  {
    id: 'dj_activity',
    title: 'DJ Activity',
    description: 'Mix re-ups, milestones, downloads, and creator activity updates.',
    inAppKeys: ['inAppDjActivity'],
    pushKeys: ['pushReups'],
    emailKeys: ['emailReups'],
  },
  {
    id: 'likes_comments',
    title: 'Likes and Comments',
    description: 'Mix likes, new comments, comment replies, and engagement.',
    inAppKeys: ['inAppLikes', 'inAppComments'],
    pushKeys: ['pushLikes', 'pushComments'],
    emailKeys: ['emailLikes', 'emailComments'],
  },
  {
    id: 'followers',
    title: 'New Followers',
    description: 'Alerts when listeners or creators start following your profile.',
    inAppKeys: ['inAppFollows'],
    pushKeys: ['pushFollows'],
    emailKeys: ['emailFollows'],
  },
  {
    id: 'events',
    title: 'Event Updates',
    description: 'Event announcements, ticket activity, schedule updates, and reminders.',
    inAppKeys: ['inAppEvents'],
    pushKeys: ['pushEvents', 'pushTickets'],
    emailKeys: ['emailEvents', 'emailTickets'],
  },
  {
    id: 'messages',
    title: 'Messages',
    description: 'Direct messages and booking conversation replies.',
    inAppKeys: ['inAppMessages'],
    pushKeys: ['pushMessages'],
    emailKeys: ['emailMessages'],
  },
  {
    id: 'promotions',
    title: 'Promotional Notifications',
    description: 'Curated weekend warmups, personalised recommendations, and platform highlights.',
    inAppKeys: ['inAppPromotions'],
    pushKeys: ['pushPromotions', 'promotions', 'recommendations'],
    emailKeys: ['emailPromotions'],
  },
  {
    id: 'system',
    title: 'System & Security Notifications',
    description: 'Essential account security alerts, verification updates, and system announcements.',
    essential: true,
    inAppKeys: ['inAppSystem'],
    pushKeys: ['pushSystem', 'pushVerifications', 'pushSubscriptions'],
    emailKeys: ['emailSystem', 'emailVerifications', 'emailSubscriptions'],
  },
];

export function NotificationPreferencesPanel() {
  const { data: prefsData, isLoading } = useNotificationPreferences();
  const updatePrefs = useUpdateNotificationPreferences();

  const [localCategories, setLocalCategories] = useState<Record<string, boolean>>({});
  const [quietHoursStart, setQuietHoursStart] = useState('22:00');
  const [quietHoursEnd, setQuietHoursEnd] = useState('08:00');
  const [frequencyLimit, setFrequencyLimit] = useState(5);
  const [allowWeekends, setAllowWeekends] = useState(true);
  const [showPrimingModal, setShowPrimingModal] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default'
  );

  useEffect(() => {
    if (!prefsData) return;
    const rawCats =
      prefsData.notificationPreferences && typeof prefsData.notificationPreferences === 'object'
        ? (prefsData.notificationPreferences as Record<string, boolean>)
        : {};
    setLocalCategories(rawCats);
    if (prefsData.quietHoursStart) setQuietHoursStart(prefsData.quietHoursStart);
    if (prefsData.quietHoursEnd) setQuietHoursEnd(prefsData.quietHoursEnd);
    if (typeof prefsData.notificationFrequencyLimit === 'number') {
      setFrequencyLimit(prefsData.notificationFrequencyLimit);
    }
    if (typeof prefsData.allowWeekendNotifications === 'boolean') {
      setAllowWeekends(prefsData.allowWeekendNotifications);
    }
  }, [prefsData]);

  const isChannelEnabled = (keys: string[], essential = false) => {
    if (essential && keys[0]?.startsWith('inApp')) return true;
    return keys.every((k) => localCategories[k] !== false);
  };

  const handleToggleChannel = (keys: string[], nextVal: boolean) => {
    const previous = localCategories;
    const patch: Record<string, boolean> = {};
    for (const k of keys) {
      patch[k] = nextVal;
    }
    const merged = { ...localCategories, ...patch };
    setLocalCategories(merged);
    updatePrefs.mutate(
      { categories: patch },
      {
        onError: () => {
          setLocalCategories(previous);
        },
      }
    );
  };

  const handleSaveSchedule = () => {
    updatePrefs.mutate({
      quietHoursStart,
      quietHoursEnd,
      notificationFrequencyLimit: frequencyLimit,
      allowWeekendNotifications: allowWeekends,
    });
  };

  const handleRequestBrowserPushAfterPriming = async () => {
    setShowPrimingModal(false);
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast.error('Push notifications are not supported in this browser.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setBrowserPermission(result);
      if (result === 'granted') {
        // Register web device token metadata with backend
        const pseudoToken = `webpush:${navigator.userAgent.slice(0, 60)}:${window.location.host}`;
        await api.post('/notifications/push-token', {
          token: pseudoToken,
          platform: 'web',
        }).catch(() => {});
        toast.success('Push notifications enabled for this device!');
      } else if (result === 'denied') {
        toast.error('Permission denied. You can re-enable notifications in your browser settings.');
      }
    } catch {
      toast.error('Could not request push notification permission.');
    }
  };

  if (isLoading && !prefsData) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#111111] p-6 flex items-center justify-center gap-2 text-xs text-neutral-400">
        <Loader2 className="w-4 h-4 animate-spin text-[#FFF559]" />
        <span>Loading notification preferences...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* OS / Browser Push Permission Card */}
      <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFF559]/15 border border-[#FFF559]/30 flex items-center justify-center flex-shrink-0">
              <Bell className="w-5 h-5 text-[#FFF559]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Device Push Notifications</h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Receive instant push banners for new bookings, messages, and mix releases even when Deck Salone is in the background.
              </p>
            </div>
          </div>

          {browserPermission === 'granted' ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-bold text-emerald-400 flex-shrink-0 self-start sm:self-center">
              <CheckCircle2 className="w-4 h-4" />
              <span>Push Active</span>
            </span>
          ) : browserPermission === 'denied' ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs font-bold text-amber-300 flex-shrink-0 self-start sm:self-center">
              <ShieldAlert className="w-4 h-4" />
              <span>Blocked in Browser</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setShowPrimingModal(true)}
              className="px-[1.15em] py-[0.55em] rounded-xl bg-[#FFF559] text-black text-xs font-bold hover:brightness-105 transition-all flex-shrink-0 self-start sm:self-center"
            >
              Enable Push Alerts
            </button>
          )}
        </div>

        {browserPermission === 'denied' && (
          <Alert variant="warning">
            <ShieldAlert className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
            <div>
              <AlertTitle>Browser Push Permission Denied</AlertTitle>
              <AlertDescription>
                You still receive real-time In-App and Email notifications. To re-enable OS push notifications, click the lock icon in your browser address bar and set Notifications to Allow.
              </AlertDescription>
            </div>
          </Alert>
        )}
      </div>

      {/* Category x Channel Matrix */}
      <div className="rounded-2xl border border-white/10 bg-[#111111] overflow-hidden">
        <div className="p-5 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white">Notification Categories & Channels</h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Customise In-App, Push, and Email delivery independently for every activity type.
            </p>
          </div>
          <div className="flex items-center gap-4 text-[0.6875rem] font-bold uppercase tracking-wider text-neutral-400">
            <span className="inline-flex items-center gap-1">
              <AppWindow className="w-3.5 h-3.5 text-[#FFF559]" /> In-App
            </span>
            <span className="inline-flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5 text-[#FFF559]" /> Push
            </span>
            <span className="inline-flex items-center gap-1">
              <Mail className="w-3.5 h-3.5 text-[#FFF559]" /> Email
            </span>
          </div>
        </div>

        <div className="divide-y divide-white/5">
          {PREFERENCE_CATEGORIES.map((cat) => {
            const inAppOn = isChannelEnabled(cat.inAppKeys, cat.essential);
            const pushOn = isChannelEnabled(cat.pushKeys, false);
            const emailOn = isChannelEnabled(cat.emailKeys, false);

            return (
              <div
                key={cat.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-white">{cat.title}</p>
                    {cat.essential && (
                      <span className="text-[0.625rem] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#FFF559]/15 text-[#FFF559]">
                        Essential Security Protected
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-400 mt-0.5">{cat.description}</p>
                </div>

                <div className="flex items-center gap-5 flex-shrink-0">
                  <label className="flex flex-col items-center gap-1 cursor-pointer">
                    <span className="text-[0.625rem] font-semibold text-neutral-400">In-App</span>
                    <Switch
                      checked={inAppOn}
                      disabled={cat.essential}
                      onCheckedChange={(val) => handleToggleChannel(cat.inAppKeys, val)}
                    />
                  </label>

                  <label className="flex flex-col items-center gap-1 cursor-pointer">
                    <span className="text-[0.625rem] font-semibold text-neutral-400">Push</span>
                    <Switch
                      checked={pushOn}
                      onCheckedChange={(val) => handleToggleChannel(cat.pushKeys, val)}
                    />
                  </label>

                  <label className="flex flex-col items-center gap-1 cursor-pointer">
                    <span className="text-[0.625rem] font-semibold text-neutral-400">Email</span>
                    <Switch
                      checked={emailOn}
                      onCheckedChange={(val) => handleToggleChannel(cat.emailKeys, val)}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Smart Delivery Schedule & Quiet Hours */}
      <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Moon className="w-5 h-5 text-[#FFF559]" />
            <div>
              <h3 className="text-base font-bold text-white">Quiet Hours & Smart Delivery</h3>
              <p className="text-xs text-neutral-400">
                Non-urgent notifications are automatically held during your local quiet hours.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-neutral-400">
            <Globe className="w-3.5 h-3.5 text-[#FFF559]" />
            <span>{prefsData?.timezone || 'Africa/Freetown'}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">
              Quiet Hours Start
            </label>
            <div className="relative">
              <Clock className="w-4 h-4 text-neutral-500 absolute left-3 top-3" />
              <input
                type="time"
                value={quietHoursStart}
                onChange={(e) => setQuietHoursStart(e.target.value)}
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#1A1A1A] border border-white/15 text-xs sm:text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">
              Quiet Hours End
            </label>
            <div className="relative">
              <Clock className="w-4 h-4 text-neutral-500 absolute left-3 top-3" />
              <input
                type="time"
                value={quietHoursEnd}
                onChange={(e) => setQuietHoursEnd(e.target.value)}
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#1A1A1A] border border-white/15 text-xs sm:text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">
              Daily Non-Urgent Cap ({frequencyLimit}/day)
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={frequencyLimit}
              onChange={(e) => setFrequencyLimit(Math.max(1, Math.min(20, Number(e.target.value) || 3)))}
              className="w-full h-10 px-3 rounded-xl bg-[#1A1A1A] border border-white/15 text-xs sm:text-sm text-white"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <label className="inline-flex items-center gap-2.5 text-xs text-neutral-300 cursor-pointer">
            <Switch checked={allowWeekends} onCheckedChange={setAllowWeekends} />
            <span>Allow non-urgent recommendations on weekends</span>
          </label>

          <button
            type="button"
            disabled={updatePrefs.isPending}
            onClick={handleSaveSchedule}
            className="px-[1.2em] py-[0.55em] rounded-xl bg-[#FFF559] text-black text-xs font-bold hover:brightness-105 transition-all self-start sm:self-auto"
          >
            Save Delivery Schedule
          </button>
        </div>
      </div>

      {/* Permission Priming Modal before requesting OS permission */}
      {showPrimingModal && (
        <div className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121212] p-6 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF559]/15 border border-[#FFF559]/30 flex items-center justify-center mb-4">
              <Bell className="w-6 h-6 text-[#FFF559]" />
            </div>
            <h4 className="text-lg font-bold text-white">Enable Push Notifications</h4>
            <p className="text-sm text-neutral-300 mt-2">
              Allow Deck Salone to send device push notifications so you receive real-time alerts for booking updates, direct messages, new mixes from followed DJs, and ticket confirmations.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowPrimingModal(false)}
                className="px-[1em] py-[0.55em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
              >
                Not Now
              </button>
              <button
                type="button"
                onClick={handleRequestBrowserPushAfterPriming}
                className="px-[1.2em] py-[0.55em] rounded-xl bg-[#FFF559] text-black text-xs font-bold"
              >
                Continue & Allow
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
