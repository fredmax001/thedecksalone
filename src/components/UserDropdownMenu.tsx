import { Link, useNavigate } from 'react-router-dom';
import {
  User as UserIcon,
  LayoutDashboard,
  Settings,
  Info,
  HelpCircle,
  LogOut,
  X,
  Crown,
  Music2,
  ListMusic,
  Calendar,
  CalendarCheck,
  Ticket,
  ChevronRight,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useUserRole } from '@/hooks/useUserRole';
import { getAvatarImageUrl, stripEmojis } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';

interface UserDropdownMenuProps {
  align?: 'start' | 'center' | 'end';
  className?: string;
}

export default function UserDropdownMenu({ align = 'end', className }: UserDropdownMenuProps) {
  const navigate = useNavigate();
  const { user, savedAccounts, switchAccount, removeSavedAccount, logout } = useAuthStore();
  const { isDj } = useUserRole();

  if (!user) return null;

  const rawDisplayName =
    user?.djProfile?.stageName || user?.name || user?.username || user?.email?.split('@')[0] || 'Account';
  const displayName = stripEmojis(rawDisplayName) || 'Account';
  const avatarUrl = getAvatarImageUrl(user?.djProfile?.avatar || user?.avatar);
  const subscriptionTier = user?.djProfile?.subscriptionTier || 'free';
  const isLegend = subscriptionTier === 'legend' || subscriptionTier === 'pro_plus';
  const isPro = subscriptionTier === 'pro';

  // Role-aware profile path
  const profilePath = isDj ? '/dashboard/profile' : '/user/profile';

  // Filter other accounts stored on device
  const otherAccounts = (savedAccounts || []).filter((acc) => acc.id !== user.id);

  const handleSwitch = async (accountId: string, accountName: string) => {
    const success = await switchAccount(accountId);
    if (success) {
      toast.success(`Switched account to ${accountName}`);
      navigate('/discover');
    } else {
      toast.error('Could not switch account');
    }
  };

  const handleRemoveAccount = (e: React.MouseEvent, accountId: string, accountName: string) => {
    e.stopPropagation();
    e.preventDefault();
    removeSavedAccount(accountId);
    toast.info(`Removed ${accountName} from saved accounts`);
  };

  const handleLogout = () => {
    logout(false);
    toast.success('Signed out');
    navigate('/');
  };

  return (
    <div className={className}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="flex items-center justify-center rounded-full p-0.5 focus:outline-none hover:ring-2 hover:ring-[#FFF559]/50 transition-all group relative"
            aria-label="User Account Menu"
          >
            <Avatar
              className={`h-8 w-8 sm:h-9 sm:w-9 border transition-all ${
                isLegend
                  ? 'border-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.4)]'
                  : isPro || isDj
                  ? 'border-[#FFF559]/60 shadow-[0_0_8px_rgba(255,245,89,0.2)]'
                  : 'border-white/20'
              }`}
            >
              <AvatarImage src={avatarUrl} alt={displayName} />
              <AvatarFallback className="bg-[#121212] text-[#FFF559] font-bold text-xs">
                {(displayName || 'U').slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            {isLegend && (
              <span className="absolute -top-1 -right-1 bg-yellow-400 text-black rounded-full p-0.5 shadow-sm">
                <Crown className="w-2.5 h-2.5" />
              </span>
            )}
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align={align}
          className="bg-[#0e0e0e] border border-white/10 w-72 max-w-[calc(100vw-1.5rem)] p-1.5 shadow-2xl rounded-2xl z-[160] text-white animate-fadeIn"
        >
          {/* ── Active User Card (Matching Screen 3) ── */}
          <Link
            to={profilePath}
            className="block p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/5 mb-1.5 transition-all group"
          >
            <div className="flex items-center gap-3">
              <Avatar className="h-11 w-11 border border-[#FFF559]/30 shrink-0">
                <AvatarImage src={avatarUrl} alt={displayName} />
                <AvatarFallback className="bg-[#FFF559]/10 text-[#FFF559] text-xs font-bold">
                  {(displayName || 'U').slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate flex items-center gap-1 group-hover:text-[#FFF559] transition-colors">
                  {displayName}
                  {isLegend && <Crown className="w-3 h-3 text-yellow-400 shrink-0" />}
                </p>
                <p className="text-[0.6875rem] text-[#888888] truncate mt-0.5">{user.email}</p>
                {isDj && (
                  <span className="inline-block mt-1 text-[0.5625rem] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#FFF559]/15 text-[#FFF559] border border-[#FFF559]/30">
                    DJ Creator
                  </span>
                )}
              </div>
              <ChevronRight className="w-4 h-4 text-[#666666] group-hover:text-white transition-colors shrink-0" />
            </div>
          </Link>

          {/* ── Saved Account Switcher (if multiple) ── */}
          {otherAccounts.length > 0 && (
            <div className="px-1 py-1 mb-1 border-b border-white/5 space-y-1">
              <p className="text-[0.625rem] font-extrabold uppercase tracking-wider text-[#666666] px-2 py-0.5">
                Switch Account
              </p>
              {otherAccounts.map((acc) => {
                const accName = acc.djProfile?.stageName || acc.name || acc.username || acc.email.split('@')[0];
                const accAvatar = getAvatarImageUrl(acc.djProfile?.avatar || acc.avatar);
                return (
                  <div
                    key={acc.id}
                    onClick={() => handleSwitch(acc.id, accName)}
                    className="group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar className="w-6 h-6 border border-white/10 shrink-0">
                        <AvatarImage src={accAvatar} />
                        <AvatarFallback className="bg-black text-[0.5625rem] text-[#FFF559] font-bold">
                          {(accName || 'U').slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <p className="text-xs font-semibold text-[#AAAAAA] group-hover:text-white truncate">
                        {accName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleRemoveAccount(e, acc.id, accName)}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#666666] hover:text-red-400 transition-all"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── Role-Specific Menu Items matching Screen 3 ── */}
          <div className="space-y-0.5">
            {isDj ? (
              <>
                <DropdownMenuItem asChild>
                  <Link
                    to="/dashboard/profile"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <UserIcon className="w-4 h-4 text-[#FFF559]" />
                    <span>DJ Profile</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/dashboard"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <LayoutDashboard className="w-4 h-4 text-[#FFF559]" />
                    <span>DJ Dashboard</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/dashboard/mixes"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <Music2 className="w-4 h-4 text-[#FFF559]" />
                    <span>My Sets</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/dashboard/events"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <Calendar className="w-4 h-4 text-[#FFF559]" />
                    <span>My Events</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/dashboard/bookings"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <CalendarCheck className="w-4 h-4 text-[#FFF559]" />
                    <span>Booking Requests</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/dashboard/settings"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <Settings className="w-4 h-4 text-[#FFF559]" />
                    <span>Settings</span>
                  </Link>
                </DropdownMenuItem>
              </>
            ) : (
              <>
                <DropdownMenuItem asChild>
                  <Link
                    to="/user/profile"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <UserIcon className="w-4 h-4 text-[#FFF559]" />
                    <span>Profile</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/library"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <Music2 className="w-4 h-4 text-[#FFF559]" />
                    <span>My Sets</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/library"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <ListMusic className="w-4 h-4 text-[#FFF559]" />
                    <span>My Playlists</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/user/tickets"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <Ticket className="w-4 h-4 text-[#FFF559]" />
                    <span>My Tickets</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/events"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <Calendar className="w-4 h-4 text-[#FFF559]" />
                    <span>My Events</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/user/bookings"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <CalendarCheck className="w-4 h-4 text-[#FFF559]" />
                    <span>Booking Requests</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/user/settings"
                    className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
                  >
                    <Settings className="w-4 h-4 text-[#FFF559]" />
                    <span>Settings</span>
                  </Link>
                </DropdownMenuItem>
              </>
            )}

            <DropdownMenuItem asChild>
              <Link
                to="/help"
                className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
              >
                <HelpCircle className="w-4 h-4 text-[#AAAAAA]" />
                <span>Help & Support</span>
              </Link>
            </DropdownMenuItem>

            <DropdownMenuItem asChild>
              <Link
                to="/about"
                className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#CCCCCC] hover:text-white hover:bg-white/5 cursor-pointer transition-all"
              >
                <Info className="w-4 h-4 text-[#AAAAAA]" />
                <span>About Deck Salone</span>
              </Link>
            </DropdownMenuItem>

            <DropdownMenuSeparator className="bg-white/10 my-1" />

            {/* Log Out in Red */}
            <DropdownMenuItem
              onClick={handleLogout}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-bold text-red-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer transition-all"
            >
              <LogOut className="w-4 h-4 text-red-500" />
              <span>Log Out</span>
            </DropdownMenuItem>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
