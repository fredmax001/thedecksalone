import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';
import { useNotificationBadges } from '@/hooks/useNotifications';

interface NavItem {
  icon: LucideIcon;
  label: string;
  path: string;
}

interface MobileTabBarProps {
  items: NavItem[];
}

export default function MobileTabBar({ items }: MobileTabBarProps) {
  const location = useLocation();
  const navRef = useRef<HTMLElement | null>(null);
  const { data: badgeCounts } = useNotificationBadges();

  // Hide tab bar on focused edit and scanner views where bottom actions take priority
  const isHidden =
    location.pathname.includes('/edit') ||
    location.pathname.includes('/scanner');

  useEffect(() => {
    const root = document.documentElement;
    if (isHidden) {
      root.style.setProperty('--bottom-nav-height', '0px');
      return;
    }

    const updateHeight = () => {
      if (window.innerWidth >= 768 || !navRef.current) {
        root.style.setProperty('--bottom-nav-height', '0px');
        return;
      }
      const rect = navRef.current.getBoundingClientRect();
      root.style.setProperty('--bottom-nav-height', `${Math.max(56, Math.ceil(rect.height) + 16)}px`);
    };

    updateHeight();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && navRef.current) {
      ro = new ResizeObserver(updateHeight);
      ro.observe(navRef.current);
    }
    window.addEventListener('resize', updateHeight);

    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', updateHeight);
      root.style.setProperty('--bottom-nav-height', '0px');
    };
  }, [isHidden]);

  if (isHidden) {
    return null;
  }

  const isActive = (path: string) => {
    if (path === '/dashboard' || path === '/user/dashboard') {
      return location.pathname === path;
    }
    return location.pathname.startsWith(path);
  };

  return (
    <nav
      ref={navRef}
      className="mobile-tab-bar md:hidden fixed bottom-[calc(env(safe-area-inset-bottom,0px)+12px)] left-4 right-4 z-40 rounded-2xl liquid-glass-dock shadow-2xl transition-all duration-200"
    >
      <div className="flex items-center overflow-x-auto scrollbar-hide h-14 px-2">
        {items.map((item) => {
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
              key={item.path}
              to={item.path}
              className={cn(
                'btn-press-subtle relative flex flex-col items-center justify-center min-w-[72px] h-full space-y-1 px-2 transition-colors',
                active ? 'text-gold' : 'text-text-muted hover:text-text-primary'
              )}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {badgeCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-3.5 px-1 rounded-full bg-[#FFF559] text-black text-[0.55rem] font-extrabold flex items-center justify-center">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </div>
              <span className="text-[0.625rem] font-medium whitespace-nowrap">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
