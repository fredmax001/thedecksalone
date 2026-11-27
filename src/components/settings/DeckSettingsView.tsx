import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import {
  ArrowLeft,
  ChevronRight,
  Lock,
  Settings as SettingsIcon,
  X,
  Trash2,
  Check,
  HardDrive,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useUserRole } from '@/hooks/useUserRole';
import { api } from '@/lib/api';
import { safeGetItem, safeSetItem } from '@/lib/safeStorage';
import { getAvatarImageUrl } from '@/lib/utils';
import { getInstalledVersionInfo, type InstalledVersionInfo } from '@/lib/appUpdates';
import { queryClient } from '@/lib/queryClient';
import { clearPersistedQueryCache } from '@/lib/queryPersistence';
import { scrollToPageTop } from '@/lib/scrollManager';
import { buildPublicUrl } from '@/lib/publicUrl';
import { toast } from 'sonner';
import SEOHead from '@/components/SEOHead';
import SimplifiedNotificationSettings from '@/components/notifications/SimplifiedNotificationSettings';
import UpdatesSection from '@/components/UpdatesSection';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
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

type SettingsSubView =
  | 'root'
  | 'notifications'
  | 'email'
  | 'password'
  | 'permissions'
  | 'storageCache'
  | 'appUpdates'
  | 'equalizer'
  | 'sleepTimer'
  | 'defaultGenre'
  | 'openSource';

const EQUALIZER_PRESETS = ['Flat', 'Afrobeats Bass', 'Amapiano Deep', 'Club Boost', 'Vocal Clarity'];
const SLEEP_TIMER_OPTIONS = [
  { label: 'Off', minutes: 0 },
  { label: '15 minutes', minutes: 15 },
  { label: '30 minutes', minutes: 30 },
  { label: '45 minutes', minutes: 45 },
  { label: '60 minutes', minutes: 60 },
];
const GENRE_OPTIONS = [
  'Afrobeats',
  'Amapiano',
  'Afro-House',
  'Dancehall',
  'Hip Hop',
  'R&B',
  'Highlife',
  'Old School',
  'Gospel',
];
const OPEN_SOURCE_LIBRARIES = [
  { name: 'React', license: 'MIT License' },
  { name: 'Capacitor', license: 'MIT License' },
  { name: 'Tailwind CSS', license: 'MIT License' },
  { name: 'TanStack Query', license: 'MIT License' },
  { name: 'Framer Motion', license: 'MIT License' },
  { name: 'Lucide Icons', license: 'ISC License' },
  { name: 'Zustand', license: 'MIT License' },
  { name: 'Radix UI', license: 'MIT License' },
];

function SettingsSwitch({
  checked,
  onToggle,
  label,
  disabled,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFF559] disabled:opacity-60 cursor-pointer ${
        checked ? 'bg-[#FFF559]' : 'bg-[#3A3A3C]'
      }`}
    >
      <span
        className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-[22px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

function estimateLocalStorageKb(): number {
  try {
    let bytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      const v = localStorage.getItem(k) || '';
      bytes += (k.length + v.length) * 2;
    }
    return Math.max(1, Math.round(bytes / 1024));
  } catch {
    return 0;
  }
}

interface DeckSettingsViewProps {
  forceDjContext?: boolean;
}

export default function DeckSettingsView({ forceDjContext }: DeckSettingsViewProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, logout, fetchMe } = useAuthStore();
  const { isDj: detectedDj } = useUserRole();
  const isDj = Boolean(forceDjContext || detectedDj);

  const initialTab = searchParams.get('tab');
  const [view, setView] = useState<SettingsSubView>(
    initialTab === 'notifications' ? 'notifications' : 'root'
  );

  // Version & platform metadata for bottom footer
  const [installedVersion, setInstalledVersion] = useState<InstalledVersionInfo | null>(null);

  // Persisted local playback & storage settings
  const [wifiOnly, setWifiOnly] = useState(() => safeGetItem('ds_wifi_downloads') === '1');
  const [autoplay, setAutoplay] = useState(() => safeGetItem('ds_autoplay') !== '0');
  const [eqPreset, setEqPreset] = useState(() => safeGetItem('ds_eq_preset') || 'Flat');
  const [sleepMinutes, setSleepMinutes] = useState(() =>
    parseInt(safeGetItem('ds_sleep_timer') || '0', 10)
  );
  const [defaultGenre, setDefaultGenre] = useState(
    () =>
      (user?.favoriteGenres && user.favoriteGenres[0]) ||
      safeGetItem('ds_default_genre') ||
      'Afrobeats'
  );
  const [cacheKb, setCacheKb] = useState(() => estimateLocalStorageKb());
  const [clearingCache, setClearingCache] = useState(false);

  // Privacy / Permissions toggles (backed by PUT /api/users/settings)
  const [privacy, setPrivacy] = useState({
    publicProfile: true,
    allowMessages: true,
    showActivityFeed: true,
  });
  const [privacyBusy, setPrivacyBusy] = useState<string | null>(null);

  // Account forms
  const [emailInput, setEmailInput] = useState(user?.email || '');
  const [nameInput, setNameInput] = useState(user?.name || '');
  const [emailSaving, setEmailSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  // Delete account dialog
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    getInstalledVersionInfo()
      .then(setInstalledVersion)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'notifications') setView('notifications');
  }, [searchParams]);

  useEffect(() => {
    api
      .get('/users/settings')
      .then((res) => {
        const data = res.data?.data;
        const p = data?.privacyPreferences || {};
        setPrivacy({
          publicProfile: p.publicProfile !== false,
          allowMessages: p.allowMessages !== false,
          showActivityFeed: p.showActivityFeed !== false,
        });
      })
      .catch(() => {});
  }, []);

  const openSubView = (next: SettingsSubView) => {
    setView(next);
    if (next === 'storageCache') {
      setCacheKb(estimateLocalStorageKb());
    }
    if (next === 'notifications') {
      setSearchParams({ tab: 'notifications' }, { replace: true });
    } else if (searchParams.get('tab')) {
      setSearchParams({}, { replace: true });
    }
    scrollToPageTop();
  };

  const handleToggleWifi = () => {
    const next = !wifiOnly;
    setWifiOnly(next);
    safeSetItem('ds_wifi_downloads', next ? '1' : '0');
    toast.success(next ? 'Wi-Fi only downloads enabled' : 'Wi-Fi only downloads disabled');
  };

  const handleToggleAutoplay = async () => {
    const next = !autoplay;
    setAutoplay(next);
    safeSetItem('ds_autoplay', next ? '1' : '0');
    api
      .put('/users/settings', { privacyPreferences: { ...privacy, autoplay: next } })
      .catch(() => {});
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      queryClient.clear();
      clearPersistedQueryCache();
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
      setCacheKb(estimateLocalStorageKb());
      toast.success('App cache cleared');
    } catch {
      toast.error('Could not clear cache');
    } finally {
      setClearingCache(false);
    }
  };

  const handlePrivacyToggle = async (key: 'publicProfile' | 'allowMessages' | 'showActivityFeed') => {
    const prev = privacy[key];
    const nextPrivacy = { ...privacy, [key]: !prev };
    setPrivacy(nextPrivacy);
    setPrivacyBusy(key);
    try {
      await api.put('/users/settings', { privacyPreferences: nextPrivacy });
    } catch {
      setPrivacy((p) => ({ ...p, [key]: prev }));
      toast.error('Could not update permission setting');
    } finally {
      setPrivacyBusy(null);
    }
  };

  const handleSaveEmailProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailSaving(true);
    try {
      await api.put('/users/settings', { name: nameInput.trim(), email: emailInput.trim() });
      toast.success('Account details updated');
      fetchMe?.().catch(() => {});
      openSubView('root');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not update account details');
    } finally {
      setEmailSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    setPasswordSaving(true);
    try {
      const res = await api.put('/users/password', {
        currentPassword,
        newPassword,
      });
      const refreshedToken = res.data?.data?.token;
      if (refreshedToken) {
        useAuthStore.setState({ token: refreshedToken });
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated successfully');
      openSubView('root');
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Could not update password';
      setPasswordError(msg);
      toast.error(msg);
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleSaveDefaultGenre = async (genre: string) => {
    setDefaultGenre(genre);
    safeSetItem('ds_default_genre', genre);
    try {
      await api.put('/users/settings', { favoriteGenres: [genre] });
    } catch {
      // local preference still persisted
    }
    toast.success(`Default genre set to ${genre}`);
    openSubView('root');
  };

  const handleShareApp = async () => {
    const url = 'https://decksalone.com';
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Deck Salone',
          text: 'Stream DJ mixes, follow DJs, and discover events on Deck Salone.',
          url,
        });
        return;
      } catch {
        // user cancelled
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Deck Salone link copied');
    } catch {
      toast.info(url);
    }
  };

  const handleRateApp = () => {
    const platform = Capacitor.getPlatform();
    if (platform === 'android') {
      window.open('https://play.google.com/store/apps/details?id=decksalone.com', '_blank', 'noopener,noreferrer');
      return;
    }
    toast.success('Thank you for supporting Deck Salone!');
  };

  const handleShareProfile = async () => {
    const publicPath =
      isDj && user?.username
        ? `/dj/${user.username}`
        : user?.username
        ? `/u/${user.username}`
        : '/';
    const url = buildPublicUrl(publicPath);
    if (navigator.share) {
      try {
        await navigator.share({ title: `${displayName} on Deck Salone`, url });
        return;
      } catch {
        // user cancelled
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Profile link copied');
    } catch {
      toast.info(url);
    }
  };

  const handleViewProfile = () => {
    if (isDj && user?.username) {
      navigate(`/dj/${user.username}`);
    } else if (user?.username) {
      navigate(`/u/${user.username}`);
    } else {
      navigate(isDj ? '/dashboard/profile' : '/user/profile');
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await api.delete('/users/account');
      setDeleteDialogOpen(false);
      await logout(false);
      toast.success('Your account has been deleted.');
      navigate('/', { replace: true });
    } catch (err: any) {
      toast.error(
        err?.response?.data?.error || 'Failed to delete account. Please sign in again and retry.'
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleLogout = async () => {
    await logout(false);
    toast.success('Signed out');
    navigate('/', { replace: true });
  };

  const displayName =
    user?.djProfile?.stageName || user?.name || user?.username || user?.email?.split('@')[0] || 'User';
  const handleDisplay = user?.username ? `@${user.username}` : user?.email || '';
  const avatarUrl = getAvatarImageUrl(user?.djProfile?.avatar || user?.avatar);

  const subViewTitle: Record<SettingsSubView, string> = {
    root: 'Settings',
    notifications: 'Notifications',
    email: 'Change Email',
    password: 'Change Password',
    permissions: 'Permissions',
    storageCache: 'Storage & Cache',
    appUpdates: 'App Updates',
    equalizer: 'Equalizer',
    sleepTimer: 'Sleep Timer',
    defaultGenre: 'Set Default Genre',
    openSource: 'Open Source Libraries',
  };

  const handleCloseOrBack = () => {
    if (view !== 'root') {
      openSubView('root');
    } else {
      navigate(-1);
    }
  };

  const platformLabel = Capacitor.isNativePlatform()
    ? Capacitor.getPlatform() === 'ios'
      ? 'iOS'
      : 'Android'
    : 'Web / PWA';

  const versionDisplay =
    installedVersion && installedVersion.build > 0
      ? `${installedVersion.version} (${installedVersion.build})`
      : '1.5.0';

  return (
    <div className="bg-[#050505] text-white pb-6">
      <SEOHead
        title={subViewTitle[view]}
        description="Manage your Deck Salone account, playback, storage, and notification settings."
      />

      <div className="max-w-xl mx-auto bg-[#0A0A0A] sm:border-x sm:border-white/[0.06] sm:rounded-2xl">
        {/* Top Sheet-Style Header (Matches Audiomack Settings Reference) */}
        <header className="sticky sticky-below-header z-20 bg-[#0A0A0A]/95 backdrop-blur-md border-b border-white/[0.08]">
          <div className="pt-2.5 pb-1 flex justify-center">
            <div className="w-10 h-1 rounded-full bg-white/20" />
          </div>
          <div className="flex items-center justify-between px-4 pb-3 pt-1">
            {view === 'root' ? (
              <div className="flex items-center gap-2.5">
                <img src="/deck.webp" alt="Deck Salone" className="w-6 h-6 object-contain" />
                <h1 className="font-display text-lg font-black tracking-tight uppercase text-white">
                  Settings
                </h1>
              </div>
            ) : (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openSubView('root')}
                  aria-label="Back to Settings"
                  className="p-1.5 -ml-1.5 text-white hover:text-[#FFF559] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h1 className="text-base font-bold text-white">{subViewTitle[view]}</h1>
              </div>
            )}

            <button
              type="button"
              onClick={handleCloseOrBack}
              aria-label="Close Settings"
              className="p-1.5 -mr-1.5 text-white hover:text-[#FFF559] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        <div className="px-4 py-3">
          {/* ════════ SUBVIEW: SIMPLIFIED NOTIFICATION SETTINGS ════════ */}
          {view === 'notifications' && <SimplifiedNotificationSettings isDj={isDj} />}

          {/* ════════ SUBVIEW: STORAGE & CACHE (Real Cache & Theme Management) ════════ */}
          {view === 'storageCache' && (
            <div className="space-y-5 py-2">
              <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
                <div className="flex items-center justify-between py-4">
                  <div>
                    <p className="text-[15px] font-medium text-white">Appearance</p>
                    <p className="text-xs text-neutral-400">Deck Salone Dark Mode (Default)</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#FFF559]">
                    <Check className="w-3.5 h-3.5" /> Dark
                  </span>
                </div>

                <div className="flex items-center justify-between py-4">
                  <div className="flex items-center gap-3">
                    <HardDrive className="w-4 h-4 text-[#FFF559]" />
                    <div>
                      <p className="text-[15px] font-medium text-white">Cached App Data</p>
                      <p className="text-xs text-neutral-400">
                        Approx. {cacheKb} KB stored locally for faster loading
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={clearingCache}
                    onClick={handleClearCache}
                    className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#FFF559]" />
                    {clearingCache ? 'Clearing...' : 'Clear Cache'}
                  </button>
                </div>

                <div className="flex items-center justify-between py-4">
                  <div>
                    <p className="text-[15px] font-medium text-white">WiFi Downloads</p>
                    <p className="text-xs text-neutral-400">Never download with cellular data</p>
                  </div>
                  <SettingsSwitch
                    checked={wifiOnly}
                    onToggle={handleToggleWifi}
                    label="WiFi Downloads"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ════════ SUBVIEW: APP UPDATES (Cleanly separated from Storage & Cache) ════════ */}
          {view === 'appUpdates' && (
            <div className="py-2 space-y-4">
              <UpdatesSection />
              <div className="rounded-xl bg-[#111111] border border-white/[0.08] p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">App Version</span>
                  <span className="font-medium text-white">{versionDisplay}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">Platform</span>
                  <span className="font-medium text-white">{platformLabel}</span>
                </div>
              </div>
            </div>
          )}

          {/* ════════ SUBVIEW: CHANGE EMAIL ════════ */}
          {view === 'email' && (
            <form onSubmit={handleSaveEmailProfile} className="space-y-4 py-2">
              <div className="space-y-1.5">
                <label className="text-xs text-neutral-400 block">Display Name</label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#141414] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-neutral-400 block">Email Address</label>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#141414] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={emailSaving}
                className="w-full py-3 rounded-full bg-[#FFF559] text-black font-bold text-sm disabled:opacity-60 cursor-pointer"
              >
                {emailSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          )}

          {/* ════════ SUBVIEW: CHANGE PASSWORD ════════ */}
          {view === 'password' && (
            <form onSubmit={handleChangePassword} className="space-y-4 py-2">
              {passwordError && (
                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3.5 py-2.5">
                  {passwordError}
                </p>
              )}
              <div className="space-y-1.5">
                <label className="text-xs text-neutral-400 block">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#141414] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-neutral-400 block">New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#141414] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-neutral-400 block">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#141414] border border-white/15 text-sm text-white focus:border-[#FFF559] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={passwordSaving}
                className="w-full py-3 rounded-full bg-[#FFF559] text-black font-bold text-sm disabled:opacity-60 cursor-pointer"
              >
                {passwordSaving ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}

          {/* ════════ SUBVIEW: PERMISSIONS & PRIVACY ════════ */}
          {view === 'permissions' && (
            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              <div className="flex items-center justify-between py-4">
                <div>
                  <p className="text-[15px] font-medium text-white">Public Profile</p>
                  <p className="text-xs text-neutral-400">Allow others on Deck Salone to find you</p>
                </div>
                <SettingsSwitch
                  checked={privacy.publicProfile}
                  disabled={privacyBusy === 'publicProfile'}
                  onToggle={() => handlePrivacyToggle('publicProfile')}
                  label="Public Profile"
                />
              </div>
              <div className="flex items-center justify-between py-4">
                <div>
                  <p className="text-[15px] font-medium text-white">Allow Direct Messages</p>
                  <p className="text-xs text-neutral-400">Let DJs and event contacts message you</p>
                </div>
                <SettingsSwitch
                  checked={privacy.allowMessages}
                  disabled={privacyBusy === 'allowMessages'}
                  onToggle={() => handlePrivacyToggle('allowMessages')}
                  label="Allow Direct Messages"
                />
              </div>
              <div className="flex items-center justify-between py-4">
                <div>
                  <p className="text-[15px] font-medium text-white">Show Activity Feed</p>
                  <p className="text-xs text-neutral-400">Share your likes and follows publicly</p>
                </div>
                <SettingsSwitch
                  checked={privacy.showActivityFeed}
                  disabled={privacyBusy === 'showActivityFeed'}
                  onToggle={() => handlePrivacyToggle('showActivityFeed')}
                  label="Show Activity Feed"
                />
              </div>
            </div>
          )}

          {/* ════════ SUBVIEW: EQUALIZER ════════ */}
          {view === 'equalizer' && (
            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {EQUALIZER_PRESETS.map((preset) => {
                const selected = eqPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setEqPreset(preset);
                      safeSetItem('ds_eq_preset', preset);
                      toast.success(`Equalizer preset: ${preset}`);
                    }}
                    className="w-full flex items-center justify-between py-4 text-left cursor-pointer"
                  >
                    <span
                      className={`text-[15px] ${
                        selected ? 'text-[#FFF559] font-semibold' : 'text-white'
                      }`}
                    >
                      {preset}
                    </span>
                    {selected && <span className="text-xs font-semibold text-[#FFF559]">Active</span>}
                  </button>
                );
              })}
            </div>
          )}

          {/* ════════ SUBVIEW: SLEEP TIMER ════════ */}
          {view === 'sleepTimer' && (
            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {SLEEP_TIMER_OPTIONS.map((opt) => {
                const selected = sleepMinutes === opt.minutes;
                return (
                  <button
                    key={opt.minutes}
                    type="button"
                    onClick={() => {
                      setSleepMinutes(opt.minutes);
                      safeSetItem('ds_sleep_timer', String(opt.minutes));
                      toast.success(
                        opt.minutes === 0
                          ? 'Sleep timer turned off'
                          : `Sleep timer set for ${opt.label}`
                      );
                    }}
                    className="w-full flex items-center justify-between py-4 text-left cursor-pointer"
                  >
                    <span
                      className={`text-[15px] ${
                        selected ? 'text-[#FFF559] font-semibold' : 'text-white'
                      }`}
                    >
                      {opt.label}
                    </span>
                    {selected && <span className="text-xs font-semibold text-[#FFF559]">Active</span>}
                  </button>
                );
              })}
            </div>
          )}

          {/* ════════ SUBVIEW: DEFAULT GENRE ════════ */}
          {view === 'defaultGenre' && (
            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {GENRE_OPTIONS.map((g) => {
                const selected = defaultGenre === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleSaveDefaultGenre(g)}
                    className="w-full flex items-center justify-between py-4 text-left cursor-pointer"
                  >
                    <span
                      className={`text-[15px] ${
                        selected ? 'text-[#FFF559] font-semibold' : 'text-white'
                      }`}
                    >
                      {g}
                    </span>
                    {selected && <span className="text-xs font-semibold text-[#FFF559]">Selected</span>}
                  </button>
                );
              })}
            </div>
          )}

          {/* ════════ SUBVIEW: OPEN SOURCE LIBRARIES ════════ */}
          {view === 'openSource' && (
            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {OPEN_SOURCE_LIBRARIES.map((lib) => (
                <div key={lib.name} className="py-3.5 flex items-center justify-between">
                  <span className="text-[15px] text-white">{lib.name}</span>
                  <span className="text-xs text-neutral-400">{lib.license}</span>
                </div>
              ))}
            </div>
          )}

          {/* ════════ ROOT SETTINGS MENU (Audiomack Layout in Deck Salone Brand) ════════ */}
          {view === 'root' && (
            <div className="space-y-6 pb-4">
              {/* Profile Summary Row */}
              <button
                type="button"
                onClick={() => navigate(isDj ? '/dashboard/profile' : '/user/profile')}
                className="w-full flex items-center justify-between py-3 border-b border-white/[0.08] text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar className="w-12 h-12 border border-white/10 shrink-0">
                    <AvatarImage src={avatarUrl} alt={displayName} />
                    <AvatarFallback className="bg-[#181818] text-[#FFF559] font-bold">
                      {displayName.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[16px] font-bold text-white truncate">{displayName}</span>
                      {user?.djProfile?.verified && (
                        <VerifiedBadge dj={user.djProfile} size={15} />
                      )}
                    </div>
                    <p className="text-xs text-neutral-400 truncate">{handleDisplay}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-neutral-400">
                  <SettingsIcon className="w-4 h-4 text-white" />
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>

              {/* DATA SAVER */}
              <section>
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#FFF559] mb-2">
                  Data Saver
                </h2>
                <div className="space-y-1">
                  <div className="flex items-center justify-between py-2.5 gap-4">
                    <div className="min-w-0">
                      <p className="text-[15px] font-medium text-white">WiFi Downloads</p>
                      <p className="text-xs text-neutral-400 mt-0.5">
                        Never download with cellular data
                      </p>
                    </div>
                    <SettingsSwitch
                      checked={wifiOnly}
                      onToggle={handleToggleWifi}
                      label="WiFi Downloads"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => openSubView('storageCache')}
                    className="w-full flex items-center justify-between py-2.5 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <div>
                      <p className="text-[15px] font-medium text-white">Storage &amp; Cache</p>
                      <p className="text-xs text-neutral-400 mt-0.5">Theme, storage, cache</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                </div>
              </section>

              {/* ACCOUNT */}
              <section>
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#FFF559] mb-2">
                  Account
                </h2>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => openSubView('email')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Change email</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubView('password')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Change password</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteDialogOpen(true)}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Delete Account</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubView('notifications')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Notifications</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubView('permissions')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Permissions</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(isDj ? '/dashboard/subscription' : '/pricing')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">
                      Subscription &amp; Free Access
                    </span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                </div>
              </section>

              {/* APP */}
              <section>
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#FFF559] mb-2">
                  App
                </h2>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => navigate('/privacy')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Privacy Policy</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRateApp}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Rate this app</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={handleShareApp}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Share this app</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubView('appUpdates')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <div>
                      <p className="text-[15px] font-medium text-white">App Updates</p>
                      <p className="text-xs text-neutral-400 mt-0.5">
                        Version {versionDisplay} · Check for updates
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/help')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Help</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                </div>
              </section>

              {/* PLAYBACK */}
              <section>
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#FFF559] mb-2">
                  Playback
                </h2>
                <div className="space-y-1">
                  <div className="flex items-center justify-between py-2.5 gap-4">
                    <span className="text-[15px] font-medium text-white">Autoplay</span>
                    <SettingsSwitch
                      checked={autoplay}
                      onToggle={handleToggleAutoplay}
                      label="Autoplay"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => openSubView('equalizer')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Equalizer</span>
                    <span className="flex items-center gap-2 text-xs text-neutral-400">
                      <span>{eqPreset}</span>
                      <Lock className="w-4 h-4 text-[#FFF559]" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubView('sleepTimer')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Sleep Timer</span>
                    <span className="flex items-center gap-2 text-xs text-neutral-400">
                      <span>{sleepMinutes > 0 ? `${sleepMinutes}m` : 'Off'}</span>
                      <ChevronRight className="w-4 h-4 text-neutral-500" />
                    </span>
                  </button>
                </div>
              </section>

              {/* PROFILE */}
              <section>
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#FFF559] mb-2">
                  Profile
                </h2>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => navigate(isDj ? '/dashboard/profile' : '/user/profile')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Edit Profile</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubView('defaultGenre')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Set Default Genre</span>
                    <span className="flex items-center gap-2 text-xs text-neutral-400">
                      <span>{defaultGenre}</span>
                      <ChevronRight className="w-4 h-4 text-neutral-500" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShareProfile}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Share Profile</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={handleViewProfile}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">View Profile</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubView('openSource')}
                    className="w-full flex items-center justify-between py-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[15px] font-medium text-white">Open Source Libraries</span>
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  </button>
                </div>
              </section>

              {/* Centered Yellow Pill Log Out Button + App Version Footer */}
              <div className="pt-4 space-y-5 text-center">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full max-w-[260px] mx-auto py-3.5 rounded-full bg-[#FFF559] text-black font-bold text-sm hover:brightness-95 active:scale-[0.99] transition cursor-pointer block"
                >
                  Log Out
                </button>

                <div className="space-y-1 text-xs text-neutral-400">
                  <p>
                    <span className="font-semibold text-white">App Version:</span> {versionDisplay}
                  </p>
                  <p>
                    <span className="font-semibold text-white">Platform:</span> {platformLabel}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Delete Account Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent className="bg-[#111111] border border-white/10 text-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Account</AlertDialogTitle>
            <AlertDialogDescription className="text-neutral-400">
              This will deactivate your Deck Salone account and schedule permanent data deletion. You
              will be signed out immediately and cannot sign back in with this account.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-transparent border-white/15 text-white hover:bg-white/10">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingAccount}
              onClick={(e) => {
                e.preventDefault();
                handleDeleteAccount();
              }}
              className="bg-red-600 text-white hover:bg-red-500"
            >
              {deletingAccount ? 'Deleting...' : 'Delete My Account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
