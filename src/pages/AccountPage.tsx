import { useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  User,
  Music,
  ListMusic,
  Ticket,
  Calendar,
  CalendarCheck,
  Settings,
  HelpCircle,
  Info,
  LogOut,
  ChevronRight,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useUserRole } from '@/hooks/useUserRole';
import SEOHead from '@/components/SEOHead';
import { getAvatarImageUrl } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { toast } from 'sonner';

interface AccountMenuItem {
  label: string;
  icon: React.ElementType;
  path: string;
  show: boolean;
}

export default function AccountPage() {
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoading, logout } = useAuthStore();
  const { isDj, isOrganizer } = useUserRole();

  useEffect(() => {
    if (!isLoading && (!isAuthenticated || !user)) {
      navigate('/login?redirect=/account', { replace: true });
    }
  }, [isLoading, isAuthenticated, user, navigate]);

  if (isLoading || !isAuthenticated || !user) {
    return (
      <div className="min-h-dvh bg-black px-4 py-6 max-w-2xl mx-auto space-y-4">
        <div className="h-8 w-32 rounded skeleton-shimmer" />
        <div className="h-20 rounded-2xl skeleton-shimmer" />
        <div className="h-80 rounded-2xl skeleton-shimmer" />
      </div>
    );
  }

  const displayName =
    user.djProfile?.stageName || user.name || user.username || user.email?.split('@')[0] || 'User';
  const avatarUrl = getAvatarImageUrl(user.djProfile?.avatar || user.avatar);
  const handleDisplay = user.username ? `@${user.username}` : user.email || '';
  const profilePath = isDj ? '/dashboard/profile' : '/user/profile';
  const settingsPath = isDj ? '/dashboard/settings' : '/user/settings';

  const menuItems: AccountMenuItem[] = [
    {
      label: 'Profile',
      icon: User,
      path: profilePath,
      show: true,
    },
    {
      label: isDj ? 'My Sets' : 'My Library',
      icon: Music,
      path: isDj ? '/dashboard/mixes' : '/library',
      show: true,
    },
    {
      label: 'My Playlists',
      icon: ListMusic,
      path: '/library?tab=playlists',
      show: true,
    },
    {
      label: 'My Tickets',
      icon: Ticket,
      path: '/user/tickets',
      show: true,
    },
    {
      label: 'My Events',
      icon: Calendar,
      path: isDj || isOrganizer ? '/dashboard/events' : '/events',
      show: true,
    },
    {
      label: 'Booking Requests',
      icon: CalendarCheck,
      path: isDj ? '/dashboard/bookings' : '/user/bookings',
      show: true,
    },
    {
      label: 'Settings',
      icon: Settings,
      path: settingsPath,
      show: true,
    },
    {
      label: 'Help & Support',
      icon: HelpCircle,
      path: '/help',
      show: true,
    },
    {
      label: 'About Deck Salone',
      icon: Info,
      path: '/about',
      show: true,
    },
  ].filter((item) => item.show);

  const handleLogout = async () => {
    await logout(false);
    toast.success('Signed out');
    navigate('/', { replace: true });
  };

  return (
    <div className="bg-black text-white pb-6">
      <SEOHead title="Account" description="Manage your Deck Salone account, sets, playlists, tickets, and settings." />

      <div className="max-w-2xl mx-auto px-4">
        {/* Account Header Bar with Settings Gear Icon */}
        <header className="flex items-center justify-between py-4 border-b border-white/[0.08]">
          <h1 className="text-xl font-bold tracking-tight text-white">Account</h1>
          <Link
            to={settingsPath}
            aria-label="Settings"
            className="p-2 -mr-2 rounded-full text-neutral-400 hover:text-[#FFF559] transition-colors"
          >
            <Settings className="w-5 h-5" />
          </Link>
        </header>

        {/* User Profile Card */}
        <div className="pt-4">
          <Link
            to={profilePath}
            className="flex items-center justify-between gap-4 rounded-2xl bg-[#111111] border border-white/[0.06] p-4 hover:bg-[#161616] transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <Avatar className="w-14 h-14 border border-[#FFF559]/40 shrink-0">
                <AvatarImage src={avatarUrl} alt={displayName} />
                <AvatarFallback className="bg-[#1A1A1A] text-[#FFF559] font-bold">
                  {displayName.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="text-base font-bold text-white truncate">{displayName}</p>
                <p className="text-sm text-[#8E8E93] truncate">{handleDisplay}</p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#6E6E73] shrink-0" />
          </Link>
        </div>

        {/* Grouped Menu Card */}
        <nav
          aria-label="Account menu"
          className="mt-4 rounded-2xl bg-[#111111] border border-white/[0.06] divide-y divide-white/[0.06] overflow-hidden"
        >
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                to={item.path}
                className="flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-white/[0.05] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-[#FFF559]" strokeWidth={1.85} />
                  </div>
                  <span className="text-[15px] font-medium text-white truncate">{item.label}</span>
                </div>
                <ChevronRight className="w-4 h-4 text-[#6E6E73] shrink-0" />
              </Link>
            );
          })}
        </nav>

        {/* Log Out Card Button */}
        <div className="mt-4">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full rounded-2xl bg-[#111111] border border-white/[0.06] py-4 flex items-center justify-center gap-2.5 text-sm font-semibold text-white hover:bg-[#181818] active:scale-[0.99] transition cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-white" />
            Log Out
          </button>
        </div>
      </div>
    </div>
  );
}
