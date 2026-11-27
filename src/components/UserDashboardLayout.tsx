import { useState, useEffect, useRef } from 'react';
import { Link, useLocation, Outlet, useNavigate } from 'react-router-dom';
import { useSyncAppHeaderHeight } from '@/lib/scrollManager';
import {
  Bell,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Home,
  LogOut,
  Search,
  Settings,
  User,
  Users,
  MessageSquare,
  Ticket,
  CalendarCheck,
  Activity,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { usePlayerStore } from '@/stores/playerStore';
import BottomNav from '@/components/BottomNav';
import NotificationBell from '@/components/NotificationBell';
import UserDropdownMenu from '@/components/UserDropdownMenu';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { getAvatarImageUrl } from '@/lib/utils';
import { useNotificationBadges } from '@/hooks/useNotifications';

const navItems = [
  { icon: CalendarCheck, label: 'My Bookings', path: '/user/bookings' },
  { icon: Ticket, label: 'My Tickets', path: '/user/tickets' },
  { icon: MessageSquare, label: 'Messages', path: '/user/messages' },
  { icon: Users, label: 'Following', path: '/user/following' },
  { icon: Activity, label: 'My Activity', path: '/user/activity' },
  { icon: Bell, label: 'Notifications', path: '/user/notifications' },
  { icon: User, label: 'Profile', path: '/user/profile' },
  { icon: Settings, label: 'Settings', path: '/user/settings' },
];

export default function UserDashboardLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const [collapsed, setCollapsed] = useState(false);
  const [manualCollapse, setManualCollapse] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const headerRef = useRef<HTMLElement | null>(null);
  useSyncAppHeaderHeight(headerRef);

  const displayName = user?.username || user?.email?.split('@')[0] || 'User';
  const { data: badgeCounts } = useNotificationBadges();
  const avatarUrl = getAvatarImageUrl(user?.avatar || user?.djProfile?.avatar);
  const initials = displayName.slice(0, 2).toUpperCase();

  const isActive = (path: string) => {
    if (path === '/user/dashboard') return location.pathname === '/user/dashboard';
    return location.pathname.startsWith(path);
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  useEffect(() => {
    const handleResize = () => {
      if (!manualCollapse) {
        setCollapsed(window.innerWidth < 1280);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [manualCollapse]);

  const sidebarWidth = collapsed ? '72px' : '260px';

  const NavItem = ({ item }: { item: typeof navItems[0] }) => {
    const active = isActive(item.path);
    const Icon = item.icon;
    const badgeCount =
      item.path.includes('/bookings')
        ? badgeCounts?.bookings || 0
        : item.path.includes('/messages')
        ? badgeCounts?.messages || 0
        : item.path.includes('/notifications')
        ? badgeCounts?.notifications || 0
        : 0;

    return (
      <Link
        to={item.path}
        className={cn(
          'flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 group relative',
          active
            ? 'bg-gold/10 text-gold'
            : 'text-text-secondary hover:text-text-primary hover:bg-black-elevated'
        )}
      >
        <div className={cn(
          'relative flex items-center justify-center w-9 h-9 rounded-lg transition-colors',
          active ? 'bg-gold/20' : 'bg-transparent group-hover:bg-black-surface'
        )}>
          <Icon className="w-5 h-5" />
          {collapsed && badgeCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#FFF559] text-black text-[0.5625rem] font-extrabold flex items-center justify-center">
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          )}
        </div>
        {!collapsed && (
          <span className="text-sm font-medium flex-1">{item.label}</span>
        )}
        {!collapsed && badgeCount > 0 && (
          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#FFF559] text-black text-[0.6875rem] font-extrabold flex items-center justify-center">
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        )}
        {!collapsed && active && badgeCount === 0 && (
          <ChevronRight className="w-4 h-4 text-gold/60" />
        )}
      </Link>
    );
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Logo / Brand */}
      <Link to="/" className={cn(
        'flex items-center gap-3 px-4 pt-6 pb-4 hover:opacity-80 transition-opacity',
        collapsed && 'justify-center px-2'
      )}>
        <img
          src="/logo-web.png?v=4"
          alt="Deck Salone"
          className="h-10 w-auto object-contain flex-shrink-0"
        />
        {!collapsed && (
          <div className="overflow-hidden">
            <p className="text-[0.625rem] text-text-muted uppercase tracking-wider">Fan Space</p>
          </div>
        )}
      </Link>

      {/* User Profile Mini */}
      <div className={cn(
        'px-4 py-4 border-b border-dark-gray',
        collapsed && 'px-2 flex justify-center'
      )}>
        <div className={cn(
          'flex items-center gap-3',
          collapsed && 'flex-col gap-1'
        )}>
          <Avatar className="w-10 h-10 border-2 border-gold/30">
            <AvatarImage src={avatarUrl} alt={displayName} />
            <AvatarFallback className="bg-gold/20 text-gold text-xs font-bold">
              {initials}
            </AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="overflow-hidden flex-1 min-w-0">
              <p className="text-sm font-medium text-text-primary truncate">{displayName}</p>
              <p className="text-xs text-text-muted truncate">Fan Account</p>
            </div>
          )}
        </div>
      </div>

      {/* Back to Discover */}
      {!collapsed && (
        <div className="px-3 pt-3">
          <Link
            to="/discover"
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-text-muted hover:text-text-primary hover:bg-black-elevated transition-all"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Back to Discover</span>
          </Link>
        </div>
      )}

      {/* Navigation */}
      <nav className={cn('flex-1 overflow-y-auto py-4 space-y-1', collapsed ? 'px-2' : 'px-3')}>
        {navItems.map((item) => (
          <NavItem key={item.path} item={item} />
        ))}
      </nav>

      {/* Bottom: Logout */}
      <div className={cn('border-t border-dark-gray p-4', collapsed && 'px-2 flex justify-center')}>
        <button
          onClick={handleLogout}
          className={cn(
            'flex items-center gap-3 text-text-muted hover:text-red transition-colors',
            collapsed && 'justify-center'
          )}
        >
          <LogOut className="w-5 h-5" />
          {!collapsed && <span className="text-sm font-medium">Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-black flex">
      {/* Desktop Sidebar */}
      <aside
        className="hidden md:flex flex-col fixed top-0 left-0 h-dvh border-r border-dark-gray transition-all duration-300 z-40 bg-black"
        style={{ width: sidebarWidth }}
      >
        <SidebarContent />
      </aside>

      {/* Main Content Area */}
      <div
        className={cn(
          'flex-1 flex flex-col min-h-dvh min-w-0 overflow-x-clip transition-all duration-300 ml-0',
          collapsed ? 'md:ml-[72px]' : 'md:ml-[260px]'
        )}
      >
        {/* Top Bar (scrolls naturally up on mobile; sticky on desktop) */}
        <header ref={headerRef} data-app-header className="relative md:sticky md:top-0 z-30 bg-black/90 backdrop-blur-xl border-b border-dark-gray pt-[env(safe-area-inset-top,0px)]">
          <div className="flex items-center justify-between h-14 sm:h-16 px-3 sm:px-4 lg:px-6">
            {/* Left: Sidebar toggle + Breadcrumb */}
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm">
              <button
                type="button"
                onClick={() => {
                  setManualCollapse(true);
                  setCollapsed((c) => !c);
                }}
                className="hidden md:flex items-center justify-center w-8 h-8 rounded-lg text-text-muted hover:text-text-primary hover:bg-black-elevated transition-colors"
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {collapsed ? <ChevronsRight className="w-4 h-4" /> : <ChevronsLeft className="w-4 h-4" />}
              </button>
              <Link to="/" className="text-text-muted hover:text-text-primary transition-colors flex items-center gap-1">
                <img src="/logo-mobile.png?v=4" alt="Home" className="h-6 w-auto lg:hidden object-contain" />
                <span className="hidden sm:inline">Home</span>
              </Link>
              <ChevronRight className="w-3 h-3 text-text-muted" />
              <Link to="/user/dashboard" className="text-text-muted hover:text-text-primary transition-colors font-medium">
                Dashboard
              </Link>
              {location.pathname !== '/user/dashboard' && (
                <>
                  <ChevronRight className="w-3 h-3 text-text-muted" />
                  <span className="text-gold capitalize truncate max-w-[100px] sm:max-w-none">
                    {location.pathname.replace('/user/', '').replace(/-/g, ' ')}
                  </span>
                </>
              )}
            </div>

            {/* Center: Search */}
            <div className="hidden md:flex flex-1 max-w-md mx-4">
              <div className="relative w-full">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
                <Input
                  placeholder="Search bookings, DJs, events..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 bg-black-elevated border-dark-gray text-text-primary placeholder:text-text-muted focus:border-gold/50 focus:ring-gold/20 h-9 text-xs"
                />
              </div>
            </div>

            {/* Right: Notifications + Profile */}
            <div className="flex items-center gap-2 sm:gap-3">
              <NotificationBell />

              <UserDropdownMenu align="end" />
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main
          data-app-main
          className={cn(
            'flex-1 transition-all duration-300',
            location.pathname.startsWith('/user/settings') || location.pathname.startsWith('/user/notifications')
              ? 'p-0 md:p-6'
              : 'p-4 md:p-6',
            currentTrack ? 'pb-nav-player-safe md:pb-24' : 'pb-nav-safe md:pb-6'
          )}
        >
          <div key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>

      <BottomNav />
    </div>
  );
}
