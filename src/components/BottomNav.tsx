import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Compass, Calendar, User, CalendarCheck, ListMusic } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuthStore } from '@/stores/authStore';
import { useUserRole } from '@/hooks/useUserRole';

export default function BottomNav() {
  const location = useLocation();
  const { user, isAuthenticated } = useAuthStore();
  const { isDj } = useUserRole();
  const navRef = useRef<HTMLElement | null>(null);

  const isAdmin =
    user?.role === 'ADMIN' ||
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'FINANCE_ADMIN' ||
    user?.role === 'VERIFICATION_ADMIN' ||
    user?.role === 'SUPPORT_ADMIN';
  const isModerator = user?.role === 'MODERATOR';

  // Do not show bottom nav on admin, moderator, onboarding, or focused edit/scanner routes
  const isHidden =
    location.pathname.startsWith('/admin') ||
    location.pathname.startsWith('/moderator') ||
    location.pathname.startsWith('/onboarding') ||
    location.pathname.includes('/edit') ||
    location.pathname.includes('/scanner') ||
    location.pathname.includes('/onsite');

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

  const mainItems = [
    {
      label: 'Home',
      path: '/',
      icon: Home,
      match: (pathname: string) => pathname === '/',
    },
    {
      label: 'Explore',
      path: '/discover',
      icon: Compass,
      match: (pathname: string) =>
        pathname.startsWith('/discover') ||
        pathname.startsWith('/explore') ||
        pathname.startsWith('/rankings') ||
        pathname.startsWith('/dj/'),
    },
    isDj
      ? {
          label: 'Book',
          path: '/dashboard/bookings',
          icon: CalendarCheck,
          match: (pathname: string) =>
            pathname.startsWith('/dashboard/bookings') || pathname.startsWith('/booking'),
        }
      : {
          label: 'Feed',
          path: '/feed',
          icon: ListMusic,
          match: (pathname: string) =>
            pathname.startsWith('/feed') ||
            pathname.startsWith('/mixes') ||
            pathname.startsWith('/sets') ||
            pathname.startsWith('/mix/'),
        },
    {
      label: 'Events',
      path: '/events',
      icon: Calendar,
      match: (pathname: string) =>
        pathname.startsWith('/events') || pathname.startsWith('/dashboard/events'),
    },
  ];

  const profilePath = isAdmin || isModerator
    ? isModerator
      ? '/moderator'
      : user?.role === 'FINANCE_ADMIN'
      ? '/finance'
      : user?.role === 'SUPPORT_ADMIN'
      ? '/support'
      : user?.role === 'VERIFICATION_ADMIN'
      ? '/verification'
      : '/admin'
    : '/account';

  const isProfileActive =
    location.pathname.startsWith('/account') ||
    location.pathname.startsWith('/user/') ||
    (location.pathname.startsWith('/dashboard') &&
      !location.pathname.startsWith('/dashboard/bookings') &&
      !location.pathname.startsWith('/dashboard/events')) ||
    location.pathname.startsWith('/library') ||
    location.pathname.startsWith('/my-library');

  return (
    <nav
      ref={navRef}
      className="bottom-nav-container md:hidden fixed bottom-[max(12px,env(safe-area-inset-bottom))] left-3 right-3 z-40 pointer-events-none transition-all duration-200"
    >
      <div className="pointer-events-auto mx-auto max-w-md rounded-full bg-black/90 backdrop-blur-2xl border border-[#FFF559]/25 shadow-[0_12px_36px_rgba(0,0,0,0.85)] p-1.5 flex items-center justify-between">
        {mainItems.map((item) => {
          const isActive = item.match(location.pathname);
          return (
            <Link
              key={item.path}
              to={item.path}
              className="relative flex flex-col items-center justify-center flex-1 py-1.5 rounded-full gap-0.5 transition-colors"
            >
              {isActive && (
                <motion.div
                  layoutId="bottomNavPill"
                  className="absolute inset-0 rounded-full bg-[#FFF559] shadow-[0_0_20px_rgba(255,245,89,0.35)]"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                />
              )}
              <item.icon
                className={`w-5 h-5 relative z-10 transition-colors duration-200 ${
                  isActive ? 'text-black' : 'text-[#999999]'
                }`}
              />
              <span
                className={`text-[0.625rem] font-semibold relative z-10 transition-colors duration-200 ${
                  isActive ? 'text-black font-bold' : 'text-[#999999]'
                }`}
              >
                {item.label}
              </span>
            </Link>
          );
        })}

        <Link
          to={isAuthenticated ? profilePath : '/login'}
          aria-label="Profile"
          className="relative flex flex-col items-center justify-center flex-1 py-1.5 rounded-full gap-0.5 transition-colors"
        >
          {isProfileActive && (
            <motion.div
              layoutId="bottomNavPill"
              className="absolute inset-0 rounded-full bg-[#FFF559] shadow-[0_0_20px_rgba(255,245,89,0.35)]"
              transition={{ type: 'spring', stiffness: 450, damping: 32 }}
            />
          )}
          <User
            className={`w-5 h-5 relative z-10 transition-colors ${
              isProfileActive ? 'text-black' : 'text-[#999999]'
            }`}
          />
          <span
            className={`text-[0.625rem] font-semibold relative z-10 transition-colors duration-200 ${
              isProfileActive ? 'text-black font-bold' : 'text-[#999999]'
            }`}
          >
            Profile
          </span>
        </Link>
      </div>
    </nav>
  );
}
