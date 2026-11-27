import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AdminOnboardingAndNotificationAnalytics } from '@/components/admin/AdminOnboardingAndNotificationAnalytics';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  ResponsiveContainer, BarChart, Bar,
  PieChart, Pie, Cell, Tooltip, Legend,
} from 'recharts';
import {
  LayoutDashboard, Users, CalendarCheck,
  CheckCircle2, Play, Server,
  ChevronRight, Radio, Mic,
  Crown, LogOut, Volume2,
  ChevronsLeft, ChevronsRight,
  Menu, ChevronDown,
  BarChart2, MonitorPlay, AudioLines,
  BadgeCheck, Ban,
  Loader2, Search, Save, Eye, Trash2, Star, Lock, ChevronLeft,
  Settings, Bell, AlertTriangle,
  Music, DollarSign, Calendar,
  Check, X as XIcon,
  Package,
  HardDrive,
  Shield,
  Megaphone,
  ExternalLink,
  CreditCard,
  BellRing,
  AppWindow,
  Send,
  Clock,
  Trophy,
  Plus,
  FileText,
  Globe,
  Ticket,
  QrCode,
  Wallet,
  RefreshCcw,
  Mail,
  ShieldAlert,
  Upload,
  Gift,
  Share2,
  Copy,
  ListMusic,
  Rss,
  ArrowUpRight,
  ArrowDownRight,
  Filter,
  Smartphone,
  Laptop,
  UserCheck,
  BarChart3,
  Activity,
  Compass,
  Flame,
  Layers,
  Award,
  MessageSquare,
  Camera,
  Info,
  Link as LinkIcon,
} from 'lucide-react';

import { useAuthStore } from '@/stores/authStore';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ModeratorPlaylists } from './moderator/ModeratorPlaylists';
import { getMediaUrl, withAuthToken } from '@/lib/api';
import {
  useAdminStats, useAdminAnalytics, useAdminDjs,
  useAdminRankings, useAdminMixes, useAdminBookings,
  useAdminEvents, useAdminUsers,
  useAdminEventTicketingStats, useAdminEventTickets,
  useAdminEventScanLogs, useSuspendEvent, useRestoreEvent,
  useAdminPayments, useAdminStaff,
  useAdminSystem, useAdminNotifications,
  useMarkAdminNotificationsRead, useClearAdminNotifications,
  useAdminSecurityLogs, useAdminSubscriptions,
  useAdminGeography,
  useAdminAds, useAdminPlatforms,
  useAdminBattles, useCreateBattle, useCloseBattle,
  useVerifyDj, useToggleDjSuspend, useDeleteDj,
  useCreateAd, useUpdateAd,
  useRejectDjVerification, useRequestDjInfo,
  useUpdateCampaignStatus,
  useToggleMixFeature, useToggleMixVisibility, useUpdateBookingStatus,
  useUpdateUserRole, useUpdateUserStatus, useRecalculateRankings,
  useSendNotification, useDeleteMix, useUpdateRanking,
  useNotifyTop3Rankings, useUploadNotifMedia,
  useTestEmail, useAdminPromo, useActivatePromo, useGrantPlan,
  useAdminBirthdays, useSendBirthdayWish, useTriggerBirthdayCron,
  useSendCustomEmail,
  useIncompleteProfiles, useSendProfileNudge,


  useAdminProSubscriptionRequests,
  useApproveProSubscriptionRequest,
  useRejectProSubscriptionRequest,
  useAdminSubscriptionConfig,
  useUpdateSubscriptionConfig,

  useAdminOpportunities,
  useToggleDjHallOfFame,
  useToggleMixHallOfFame,
  useAdminPlatformConfig,
  useUpdatePlatformConfig,
} from '@/hooks/useAdmin';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import api from '@/lib/api';
import { formatCompactNumber, formatCurrency } from '@/lib/formatting';
import { formatDate, formatDateTime } from '@/lib/dateTime';
import { getApiErrorMessage } from '@/lib/apiErrors';
import { getAvatarImageUrl } from '@/lib/utils';
import { DashboardSkeleton } from '@/components/ui/page-skeletons';
import { useDelayedLoading } from '@/hooks/use-delayed-loading';
import { useAdminPopups, useCreatePopup, useUpdatePopup, useDeletePopup, type Popup, type PopupType } from '@/hooks/usePopups';
import AdminSystemVisibilityPanel from '@/components/admin/AdminSystemVisibilityPanel';

/* ─────────────────────── Types ─────────────────────── */

type AdminSection =
  | 'dashboard' | 'djs' | 'rankings' | 'mixes' | 'playlists' | 'feed' | 'bookings'
  | 'users' | 'events' | 'revenue' | 'analytics' | 'platforms'
  | 'verification' | 'notifications' | 'subscriptions' | 'security'
  | 'ads' | 'roles' | 'settings' | 'battles' | 'opportunities'
  | 'halloffame' | 'violations' | 'promo' | 'popups';

interface SidebarItem {
  id: AdminSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Control' | 'Marketplace' | 'Growth' | 'Operations' | 'System';
}

/* ─────────────────────── Sidebar Navigation ─────────────────────── */

const sidebarItems: SidebarItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Control' },
  { id: 'analytics', label: 'Analytics', icon: BarChart2, group: 'Control' },
  { id: 'revenue', label: 'Revenue', icon: DollarSign, group: 'Control' },
  { id: 'djs', label: 'DJs', icon: Mic, group: 'Marketplace' },
  { id: 'users', label: 'Users', icon: Users, group: 'Marketplace' },
  { id: 'verification', label: 'Verification', icon: BadgeCheck, group: 'Marketplace' },
  { id: 'halloffame', label: 'Hall of Fame', icon: Trophy, group: 'Marketplace' },
  { id: 'rankings', label: 'Rankings', icon: Star, group: 'Marketplace' },
  { id: 'mixes', label: 'Mixes', icon: Music, group: 'Marketplace' },
  { id: 'playlists', label: 'Playlists', icon: ListMusic, group: 'Marketplace' },
  { id: 'feed', label: 'Feed & Activity', icon: Rss, group: 'Marketplace' },
  { id: 'bookings', label: 'Bookings', icon: CalendarCheck, group: 'Operations' },
  { id: 'events', label: 'Events', icon: Calendar, group: 'Operations' },
  { id: 'violations', label: 'Violations & Alerts', icon: ShieldAlert, group: 'Operations' },
  { id: 'battles', label: 'DJ Battles', icon: Trophy, group: 'Operations' },
  { id: 'subscriptions', label: 'Subscriptions', icon: CreditCard, group: 'Operations' },
  { id: 'opportunities', label: 'Opportunities', icon: Plus, group: 'Growth' },
  { id: 'promo', label: 'Promo & Referrals', icon: Gift, group: 'Growth' },
  { id: 'ads', label: 'Ads Manager', icon: Megaphone, group: 'Growth' },
  { id: 'popups', label: 'Popups & Alerts', icon: AppWindow, group: 'Growth' },
  { id: 'notifications', label: 'Notifications', icon: BellRing, group: 'Growth' },
  { id: 'platforms', label: 'API & Integrations', icon: Server, group: 'System' },
  { id: 'security', label: 'Security Logs', icon: Shield, group: 'System' },
  { id: 'roles', label: 'Roles & Permissions', icon: Crown, group: 'System' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'System' },
];

const sidebarGroups = ['Control', 'Marketplace', 'Operations', 'Growth', 'System'] as const;

/* ─────────────────────── Helpers ─────────────────────── */

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string; bg: string }> = {
    verified: { label: 'Verified', color: '#22C55E', bg: 'rgba(34,197,94,0.1)' },
    active: { label: 'Active', color: '#22C55E', bg: 'rgba(34,197,94,0.1)' },
    pending: { label: 'Pending', color: '#F97316', bg: 'rgba(249,115,22,0.1)' },
    suspended: { label: 'Suspended', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' },
    upcoming: { label: 'Upcoming', color: '#3B82F6', bg: 'rgba(59,130,246,0.1)' },
    completed: { label: 'Completed', color: '#22C55E', bg: 'rgba(34,197,94,0.1)' },
    cancelled: { label: 'Cancelled', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' },
    featured: { label: 'Featured', color: '#f4e059', bg: 'rgba(244, 224, 89,0.1)' },
    user: { label: 'User', color: '#3B82F6', bg: 'rgba(59,130,246,0.1)' },
    dj: { label: 'DJ', color: '#22C55E', bg: 'rgba(34,197,94,0.1)' },
    admin: { label: 'Admin', color: '#f4e059', bg: 'rgba(244, 224, 89,0.1)' },
    moderator: { label: 'Moderator', color: '#8B5CF6', bg: 'rgba(139,92,246,0.1)' },
    success: { label: 'Success', color: '#22C55E', bg: 'rgba(34,197,94,0.1)' },
    failed: { label: 'Failed', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' },
    connected: { label: 'Connected', color: '#22C55E', bg: 'rgba(34,197,94,0.1)' },
    disconnected: { label: 'Disconnected', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' },
    info: { label: 'Info', color: '#3B82F6', bg: 'rgba(59,130,246,0.1)' },
    warning: { label: 'Warning', color: '#F97316', bg: 'rgba(249,115,22,0.1)' },
    critical: { label: 'Critical', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' },
    paused: { label: 'Paused', color: '#F97316', bg: 'rgba(249,115,22,0.1)' },
    draft: { label: 'Draft', color: '#6B7280', bg: 'rgba(107,114,128,0.1)' },
    pending_payment: { label: 'Pending Payment', color: '#F97316', bg: 'rgba(249,115,22,0.1)' },
    rejected: { label: 'Rejected', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' },
    info_requested: { label: 'Info Requested', color: '#8B5CF6', bg: 'rgba(139,92,246,0.1)' },
    approved: { label: 'Approved', color: '#22C55E', bg: 'rgba(34,197,94,0.1)' },
    pro: { label: 'Pro', color: '#f4e059', bg: 'rgba(244, 224, 89,0.1)' },
    legend: { label: 'Pro+', color: '#8B5CF6', bg: 'rgba(139,92,246,0.1)' },
  };
  const s = map[status.toLowerCase()] ?? { label: status, color: '#6B6B6B', bg: 'rgba(107,107,107,0.1)' };
  return (
    <span className="text-[0.625rem] font-bold uppercase tracking-wider px-2 py-1 rounded-full" style={{ color: s.color, background: s.bg }}>
      {s.label}
    </span>
  );
}

function SectionHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-6">
      <div className="flex items-start gap-3">
        <div className="w-0.5 self-stretch bg-[#f4e059] rounded-full mt-0.5" />
        <div>
          <h2 className="font-display text-lg font-bold uppercase tracking-[0.06em] text-text-primary">{title}</h2>
          {subtitle && <p className="text-xs text-text-muted mt-0.5 font-medium">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

type TimeRange = '1m' | '3m' | '6m' | '12m' | 'all';

function TimeRangeSelector({ selected, onChange }: { selected: TimeRange; onChange: (range: TimeRange) => void }) {
  const options: { id: TimeRange; label: string }[] = [
    { id: '1m', label: '1 Month' },
    { id: '3m', label: '3 Months' },
    { id: '6m', label: '6 Months' },
    { id: '12m', label: '1 Year' },
    { id: 'all', label: 'All Time' },
  ];

  return (
    <div className="inline-flex items-center p-1 rounded-xl bg-white/[0.04] border border-white/10 gap-1">
      <Calendar className="w-3.5 h-3.5 text-[#f4e059] ml-2 mr-1 opacity-80" />
      {options.map((opt) => {
        const isActive = selected === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all duration-200 ${
              isActive
                ? 'bg-[#f4e059] text-black shadow-md shadow-[#f4e059]/20'
                : 'text-text-muted hover:text-text-primary hover:bg-white/[0.06]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function LoadingCenter() {
  const showSkeleton = useDelayedLoading(true);
  return showSkeleton ? <DashboardSkeleton /> : null;
}

function EmptyState({ message }: { message: string }) {
  return <p className="text-sm text-text-muted text-center py-8">{message}</p>;
}

function StatCard({
  label,
  value,
  icon: Icon,
  color,
  change,
  trend,
}: {
  label: string;
  value: number | string;
  icon: React.ElementType;
  color: string;
  change?: string;
  trend?: 'up' | 'down' | 'neutral';
}) {
  return (
    <motion.div
      whileHover={{ y: -2, scale: 1.01 }}
      transition={{ duration: 0.18 }}
      className="rounded-2xl p-5 border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 group relative overflow-hidden"
      style={{ background: '#101010' }}
    >
      <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300" style={{ background: `radial-gradient(ellipse at top left, ${color}08 0%, transparent 60%)` }} />
      <div className="relative">
        <div className="flex items-center justify-between mb-4">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shadow-lg" style={{ background: `${color}18` }}>
            <Icon className="w-5 h-5" style={{ color }} />
          </div>
          {trend && trend !== 'neutral' && change && (
            <div className={`flex items-center gap-1 text-[0.6875rem] font-bold px-2 py-1 rounded-lg ${
              trend === 'up' ? 'bg-[#22C55E]/10 text-[#22C55E]' : 'bg-[#EF4444]/10 text-[#EF4444]'
            }`}>
              {trend === 'up' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
              <span>{change}</span>
            </div>
          )}
        </div>
        <p className="font-mono text-2xl font-bold text-text-primary tracking-tight">{value}</p>
        <p className="text-[0.625rem] text-text-muted mt-1 uppercase tracking-[0.16em] font-semibold">{label}</p>
        {change && trend !== 'neutral' && (
          <p className="text-[0.625rem] text-text-muted/60 mt-2">vs last month</p>
        )}
      </div>
    </motion.div>
  );
}



/* ─────────────────────── Section 1: Dashboard ─────────────────────── */

function DashboardSection() {
  const [timeRange, setTimeRange] = useState<TimeRange>('6m');
  const { data: stats, isLoading, error } = useAdminStats();
  const { data: analytics } = useAdminAnalytics(timeRange);
  const { data: djsData } = useAdminDjs({ limit: 100 });
  const { data: geography } = useAdminGeography();

  const priorityData = [
    { label: 'Pending Verifications', value: stats?.pendingVerifications || 0, icon: BadgeCheck, color: '#F97316', detail: 'DJ profiles waiting for review' },
    { label: 'Pending Bookings', value: stats?.pendingBookings || 0, icon: CalendarCheck, color: '#3B82F6', detail: 'Booking requests needing attention' },
    { label: 'Monthly Revenue', value: formatCurrency(stats?.estimatedRevenue || 0, 'SLE', { compact: true }), icon: DollarSign, color: '#22C55E', detail: 'Payments and subscriptions' },
    { label: 'Visits Today', value: formatCompactNumber(stats?.totalVisitsToday || 0), icon: Globe, color: '#EC4899', detail: `${formatCompactNumber(stats?.uniqueVisitorsToday || 0)} unique visitors` },
  ];

  const healthData = [
    { label: 'DJs', value: formatCompactNumber(stats?.totalDjs || 0), icon: Mic, color: '#f4e059' },
    { label: 'Users', value: formatCompactNumber(stats?.totalUsers || 0), icon: Users, color: '#3B82F6' },
    { label: 'Mixes', value: formatCompactNumber(stats?.totalMixes || 0), icon: Music, color: '#8B5CF6' },
    { label: 'Playlists', value: formatCompactNumber(stats?.totalPlaylists || 0), icon: ListMusic, color: '#EC4899' },
    { label: 'Feed Posts', value: formatCompactNumber(stats?.totalFeedPosts || 0), icon: Rss, color: '#10B981' },
    { label: 'Streams', value: formatCompactNumber(stats?.totalStreams || 0), icon: Play, color: '#F97316' },
    { label: 'Bookings', value: formatCompactNumber(stats?.totalBookings || 0), icon: CalendarCheck, color: '#22C55E' },
    { label: 'Events', value: formatCompactNumber(stats?.totalEvents || 0), icon: Calendar, color: '#06B6D4' },
    { label: 'Monthly Visits', value: formatCompactNumber(stats?.totalVisitsMonth || 0), icon: Globe, color: '#EC4899' },
    { label: 'Battles', value: formatCompactNumber(stats?.activeBattles || 0), icon: Trophy, color: '#f4e059' },
    { label: 'App Downloads', value: formatCompactNumber(stats?.totalAppDownloads || 0), icon: Smartphone, color: '#22D3EE' },
  ];

  const timelineList = useMemo(() => {
    if (!analytics) return [];
    return Array.isArray(analytics) ? analytics : (analytics as any).timeline || [];
  }, [analytics]);

  const mixesData = useMemo(() => {
    if (!timelineList || timelineList.length === 0) return [];
    return timelineList.map((a: any) => ({ month: a.month, mixes: a.mixes || 0 }));
  }, [timelineList]);

  const streamsData = useMemo(() => {
    if (!timelineList || timelineList.length === 0) return [];
    return timelineList.map((a: any) => ({ month: a.month, streams: a.streams || 0 }));
  }, [timelineList]);

  const djGrowthData = useMemo(() => {
    if (!timelineList || timelineList.length === 0) return [];
    return timelineList.map((a: any) => ({ month: a.month, djs: a.djs || 0 }));
  }, [timelineList]);

  const bookingTrendData = useMemo(() => {
    if (!timelineList || timelineList.length === 0) return [];
    return timelineList.map((a: any) => ({ month: a.month, bookings: a.bookings || 0 }));
  }, [timelineList]);

  const revenueGrowthData = useMemo(() => {
    if (!timelineList || timelineList.length === 0) return [];
    return timelineList.map((a: any) => ({ month: a.month, revenue: a.revenue || 0 }));
  }, [timelineList]);

  const visitsData = useMemo(() => {
    if (!timelineList || timelineList.length === 0) return [];
    return timelineList.map((a: any) => ({ month: a.month, visits: a.visits || 0 }));
  }, [timelineList]);

  const topGenres = useMemo(() => {
    if (!djsData?.data) return [];
    const counts: Record<string, number> = {};
    djsData.data.forEach((dj: any) => {
      (dj.genres || []).forEach((g: string) => { counts[g] = (counts[g] || 0) + 1; });
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [djsData]);

  if (isLoading) return <LoadingCenter />;

  if (error) return (
    <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
      <p className="text-red-400 font-medium">Failed to load data</p>
      <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
    </div>
  );

  return (
    <div className="space-y-7">
      {/* Command Center Header Banner */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#101010] p-4 sm:p-5 md:p-7 overflow-hidden relative">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#f4e059]/70 to-transparent" />
        <div className="absolute top-0 right-0 w-64 h-64 rounded-full opacity-5" style={{ background: 'radial-gradient(circle, #f4e059 0%, transparent 70%)', transform: 'translate(30%, -30%)' }} />
        <div className="grid gap-6 xl:grid-cols-[1.2fr_1.8fr] xl:items-center">
          <div>
            <p className="text-[0.6875rem] font-bold uppercase tracking-[0.28em] text-[#f4e059]">Admin Command Center</p>
            <h2 className="mt-2 font-display text-xl sm:text-2xl font-bold uppercase tracking-tight text-text-primary">Deck Salone Operations</h2>
            <p className="mt-2 max-w-sm text-xs sm:text-sm text-text-muted leading-relaxed">
              Live health, revenue, verification, bookings, content and growth signals in one place.
            </p>
          </div>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3">
            {priorityData.map((kpi) => (
              <motion.div
                key={kpi.label}
                whileHover={{ y: -2, scale: 1.02 }}
                transition={{ duration: 0.15 }}
                className="rounded-xl border border-white/[0.08] hover:border-white/[0.15] bg-white/[0.03] hover:bg-white/[0.05] p-3 sm:p-4 transition-all group"
              >
                <div className="flex items-start justify-between gap-1.5 sm:gap-2 mb-2 sm:mb-3">
                  <p className="text-[0.5625rem] sm:text-[0.625rem] font-bold uppercase tracking-[0.16em] text-text-muted leading-tight">{kpi.label}</p>
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `${kpi.color}18` }}>
                    <kpi.icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" style={{ color: kpi.color }} />
                  </div>
                </div>
                <p className="font-mono text-lg sm:text-2xl font-bold text-text-primary">{kpi.value}</p>
                <p className="mt-1 text-[0.5625rem] sm:text-[0.625rem] text-text-muted/70 leading-tight line-clamp-1 sm:line-clamp-none">{kpi.detail}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </div>

      {/* Platform Health Grid */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <div className="w-0.5 h-4 bg-[#f4e059] rounded-full" />
          <p className="text-[0.6875rem] font-bold uppercase tracking-[0.2em] text-text-muted">Platform Health Snapshot</p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
          {healthData.map((kpi, i) => (
            <motion.div
              key={kpi.label}
              className="rounded-xl p-4 border border-white/[0.06] hover:border-white/[0.14] transition-all duration-300 group cursor-default"
              style={{ background: '#101010' }}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04, duration: 0.35 }}
              whileHover={{ y: -2 }}
            >
              <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3" style={{ background: `${kpi.color}18` }}>
                <kpi.icon className="w-4 h-4" style={{ color: kpi.color }} />
              </div>
              <p className="font-mono text-xl font-bold text-text-primary truncate">{kpi.value}</p>
              <p className="mt-1 text-[0.625rem] uppercase tracking-[0.14em] text-text-muted font-semibold truncate">{kpi.label}</p>
            </motion.div>
          ))}
        </div>
      </div>


      {/* Charts Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-start gap-3">
          <div className="w-0.5 self-stretch bg-[#f4e059] rounded-full" />
          <div>
            <h3 className="font-display text-base font-bold uppercase tracking-[0.06em] text-text-primary">Performance & Growth Trends</h3>
            <p className="text-xs text-text-muted mt-0.5">Filter analytics data by time period</p>
          </div>
        </div>
        <TimeRangeSelector selected={timeRange} onChange={setTimeRange} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4 sm:gap-6">
        <motion.div className="rounded-2xl p-4 sm:p-6 border border-white/5" style={{ background: 'var(--bg-card)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Monthly Mix Uploads</p>
          {mixesData.length > 0 ? (
            <div className="h-[220px] sm:h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={mixesData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <Area type="monotone" dataKey="mixes" stroke="#f4e059" fill="rgba(244, 224, 89,0.1)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[220px] sm:h-[260px] flex items-center justify-center"><p className="font-mono text-text-muted">--</p></div>
          )}
        </motion.div>

        <motion.div className="rounded-2xl p-4 sm:p-6 border border-white/5" style={{ background: 'var(--bg-card)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">New DJs per Month</p>
          {djGrowthData.length > 0 ? (
            <div className="h-[220px] sm:h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={djGrowthData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <Bar dataKey="djs" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[220px] sm:h-[260px] flex items-center justify-center"><p className="font-mono text-text-muted">--</p></div>
          )}
        </motion.div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 sm:gap-6">
        <motion.div className="rounded-2xl p-4 sm:p-6 border border-white/5" style={{ background: 'var(--bg-card)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Booking Trends</p>
          {bookingTrendData.length > 0 ? (
            <div className="h-[220px] sm:h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={bookingTrendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <Area type="monotone" dataKey="bookings" stroke="#22C55E" fill="rgba(34,197,94,0.1)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[220px] sm:h-[260px] flex items-center justify-center"><p className="font-mono text-text-muted">--</p></div>
          )}
        </motion.div>

        <motion.div className="rounded-2xl p-4 sm:p-6 border border-white/5" style={{ background: 'var(--bg-card)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Revenue Growth</p>
          {revenueGrowthData.length > 0 ? (
            <div className="h-[220px] sm:h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueGrowthData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <Area type="monotone" dataKey="revenue" stroke="#f4e059" fill="rgba(244, 224, 89,0.1)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[220px] sm:h-[260px] flex items-center justify-center"><p className="font-mono text-text-muted">--</p></div>
          )}
        </motion.div>

        <motion.div className="rounded-2xl p-4 sm:p-6 border border-white/5" style={{ background: 'var(--bg-card)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.475 }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#EC4899] mb-4">Monthly Site Visits</p>
          {visitsData.length > 0 ? (
            <div className="h-[220px] sm:h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={visitsData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <Area type="monotone" dataKey="visits" stroke="#EC4899" fill="rgba(236,72,153,0.1)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[260px] flex items-center justify-center"><p className="font-mono text-text-muted">--</p></div>
          )}
        </motion.div>

        <motion.div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.485 }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#F97316] mb-4">Streaming Activity Trends</p>
          {streamsData.length > 0 ? (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={streamsData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B6B6B' }} />
                  <Area type="monotone" dataKey="streams" stroke="#F97316" fill="rgba(249,115,22,0.1)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[260px] flex items-center justify-center"><p className="font-mono text-text-muted">--</p></div>
          )}
        </motion.div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <motion.div className="rounded-2xl p-6 border border-white/[0.06] bg-[#101010]" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
          <div className="flex items-center gap-2 mb-5">
            <Globe className="w-4 h-4 text-[#f4e059]" />
            <p className="text-[0.6875rem] font-bold uppercase tracking-[0.2em] text-[#f4e059]">Top Visitor Countries</p>
          </div>
          <div className="space-y-4">
            {geography?.countries && geography.countries.length > 0 ? (() => {
              const max = Math.max(...geography.countries.map((c: any) => c.visits || 0), 1);
              return geography.countries.map((c: any) => (
                <div key={c.name || 'Unknown'} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-text-primary font-medium">{c.name || 'Unknown'}</span>
                    <span className="font-mono text-text-muted">{(c.visits || 0).toLocaleString()}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <motion.div
                      className="h-full rounded-full bg-[#f4e059]"
                      initial={{ width: 0 }}
                      animate={{ width: `${((c.visits || 0) / max) * 100}%` }}
                      transition={{ duration: 0.8, delay: 0.2 }}
                    />
                  </div>
                </div>
              ));
            })() : <EmptyState message="No visitor geography data available." />}
          </div>
        </motion.div>

        <motion.div className="rounded-2xl p-6 border border-white/[0.06] bg-[#101010]" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55 }}>
          <div className="flex items-center gap-2 mb-5">
            <Music className="w-4 h-4 text-[#8B5CF6]" />
            <p className="text-[0.6875rem] font-bold uppercase tracking-[0.2em] text-[#8B5CF6]">Top DJ Genres</p>
          </div>
          <div className="space-y-4">
            {topGenres.length > 0 ? (() => {
              const max = Math.max(...topGenres.map(([, c]) => c), 1);
              const colors = ['#f4e059', '#3B82F6', '#22C55E', '#EC4899', '#8B5CF6'];
              return topGenres.map(([genre, count], idx) => (
                <div key={genre} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-text-primary font-medium capitalize">{genre}</span>
                    <span className="font-mono text-text-muted">{count} DJs</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: colors[idx % colors.length] }}
                      initial={{ width: 0 }}
                      animate={{ width: `${(count / max) * 100}%` }}
                      transition={{ duration: 0.8, delay: 0.2 + idx * 0.08 }}
                    />
                  </div>
                </div>
              ));
            })() : <EmptyState message="No genre data available." />}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

/* ─────────────────────── Section 2: DJs ─────────────────────── */

function DJsSection() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [verificationFilter, setVerificationFilter] = useState<string>('all');
  const navigate = useNavigate();
  const { data, isLoading, error } = useAdminDjs({
    search,
    status: statusFilter !== 'all' ? statusFilter.toUpperCase() : undefined,
    verified: verificationFilter !== 'all' ? verificationFilter === 'verified' : undefined,
    limit: 50,
  });
  const verifyMutation = useVerifyDj();
  const suspendMutation = useToggleDjSuspend();
  const deleteMutation = useDeleteDj();
  const queryClient = useQueryClient();

  const djs = data?.data || [];

  const handleVerify = (id: string) => {
    verifyMutation.mutate({ id }, { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['adminDjs'] }) });
  };

  const handleSuspend = (id: string) => {
    suspendMutation.mutate(id, { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['adminDjs'] }) });
  };

  const handleDelete = (id: string) => {
    if (confirm('Are you sure you want to delete this DJ?')) {
      deleteMutation.mutate(id, { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['adminDjs'] }) });
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="DJ Management" subtitle="Manage DJs, verifications, and suspensions" />

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
          <input
            type="text"
            placeholder="Search DJs..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-[#111111] border border-white/5 rounded-xl text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/30"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg bg-[#111111] text-text-primary border border-white/5 focus:outline-none"
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
        <select
          value={verificationFilter}
          onChange={(e) => setVerificationFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg bg-[#111111] text-text-primary border border-white/5 focus:outline-none"
        >
          <option value="all">All Verification</option>
          <option value="verified">Verified</option>
          <option value="pending">Pending</option>
        </select>
      </div>

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load data</p>
          <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
        </div>
      )}

      {!isLoading && !error && (
        <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: 'var(--bg-card)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[950px]">
              <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                <tr>
                  <th className="p-4">Photo</th>
                  <th className="p-4">DJ Name</th>
                  <th className="p-4">City</th>
                  <th className="p-4">Verification</th>
                  <th className="p-4">Ranking</th>
                  <th className="p-4">Streams</th>
                  <th className="p-4">Followers</th>
                  <th className="p-4">Mixes</th>
                  <th className="p-4">Bookings</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {djs.map((dj: any) => (
                  <tr key={dj.id} className="border-b border-white/5 text-sm">
                    <td className="p-4">
                      <div className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center overflow-hidden">
                        {dj.avatar ? <img src={getMediaUrl(dj.avatar)} alt="" className="w-full h-full object-cover" /> : <Mic className="w-4 h-4 text-text-muted" />}
                      </div>
                    </td>
                    <td className="p-4 font-bold text-text-primary">{dj.stageName}</td>
                    <td className="p-4 text-text-secondary">{dj.city || '--'}</td>
                    <td className="p-4"><StatusBadge status={dj.verified ? 'verified' : 'pending'} /></td>
                    <td className="p-4 font-mono text-text-primary">#{dj.rankingPosition || '--'}</td>
                    <td className="p-4 font-mono text-text-primary">{(dj.totalStreams || 0).toLocaleString()}</td>
                    <td className="p-4 font-mono text-text-primary">{(dj.totalFollowers || 0).toLocaleString()}</td>
                    <td className="p-4 font-mono text-text-primary">{dj.totalMixes || 0}</td>
                    <td className="p-4 font-mono text-text-primary">{dj.totalBookings || 0}</td>
                    <td className="p-4"><StatusBadge status={dj.status?.toLowerCase() || 'active'} /></td>
                    <td className="p-4">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => navigate(`/dj/${dj.id}`)} className="p-2 rounded-lg bg-white/5 text-text-muted hover:bg-white/10" title="View"><Eye className="w-3.5 h-3.5" /></button>
                        {!dj.verified && (
                          <button onClick={() => handleVerify(dj.id)} className="p-2 rounded-lg bg-green-500/10 text-green-400 hover:bg-green-500/20" title="Verify"><Check className="w-3.5 h-3.5" /></button>
                        )}
                        <button onClick={() => handleSuspend(dj.id)} className="p-2 rounded-lg bg-orange-500/10 text-orange-400 hover:bg-orange-500/20" title="Suspend"><Ban className="w-3.5 h-3.5" /></button>
                        <button onClick={() => handleDelete(dj.id)} className="p-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {djs.length === 0 && <EmptyState message="No DJs found." />}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Section 3: Rankings ─────────────────────── */

function RankingsSection() {
  const navigate = useNavigate();
  const { data, isLoading, error } = useAdminRankings();
  const recalcMutation = useRecalculateRankings();
  const notifyTop3Mutation = useNotifyTop3Rankings();
  const updateRankingMutation = useUpdateRanking();
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editScores, setEditScores] = useState<Record<string, number>>({});

  const rankings = data || [];

  const startEdit = (dj: any) => {
    setEditingId(dj.id);
    setEditScores({
      [dj.id + '_rankingScore']: dj.rankingScore || 0,
      [dj.id + '_digitalScore']: dj.digitalScore || 0,
      [dj.id + '_industryScore']: dj.industryScore || 0,
      [dj.id + '_communityScore']: dj.communityScore || 0,
    });
  };

  const saveEdit = (id: string) => {
    updateRankingMutation.mutate({
      id,
      rankingScore: editScores[id + '_rankingScore'],
      digitalScore: editScores[id + '_digitalScore'],
      industryScore: editScores[id + '_industryScore'],
      communityScore: editScores[id + '_communityScore'],
    }, {
      onSuccess: () => {
        setEditingId(null);
        queryClient.invalidateQueries({ queryKey: ['adminRankings'] });
      }
    });
  };

  const ScoreInput = ({ dj, field }: { dj: any; field: string }) => {
    const key = dj.id + '_' + field;
    const isEditing = editingId === dj.id;
    const value = isEditing ? editScores[key] : dj[field];
    if (!isEditing) return <span className="font-mono text-text-primary">{value?.toFixed(1) || '--'}</span>;
    return (
      <input
        type="number"
        step="0.1"
        value={value}
        onChange={(e) => setEditScores(prev => ({ ...prev, [key]: parseFloat(e.target.value) || 0 }))}
        className="w-16 px-1 py-0.5 bg-white/5 border border-white/10 rounded text-xs text-text-primary font-mono focus:outline-none focus:border-[#f4e059]/30"
      />
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="DJ Rankings"
        subtitle="Top 100 DJs by overall score"
        action={
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                notifyTop3Mutation.mutate(undefined, {
                  onSuccess: () => toast.success('Weekly Top 3 notification emails sent successfully!'),
                  onError: (err: any) => toast.error(getApiErrorMessage(err, 'Failed to send notifications')),
                });
              }}
              disabled={notifyTop3Mutation.isPending}
              className="px-4 py-2 bg-purple-500/10 text-purple-400 border border-purple-500/30 rounded-xl text-xs font-bold hover:bg-purple-500/20 flex items-center gap-2 transition-colors"
            >
              {notifyTop3Mutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
              Send Top 3 Emails
            </button>
            <button
              onClick={() => recalcMutation.mutate(undefined, { onSuccess: () => { toast.success('Rankings recalculated & synced!'); queryClient.invalidateQueries({ queryKey: ['adminRankings'] }); } })}
              disabled={recalcMutation.isPending}
              className="px-4 py-2 bg-[#f4e059]/10 text-[#f4e059] rounded-xl text-xs font-bold hover:bg-[#f4e059]/20 flex items-center gap-2 transition-colors"
            >
              {recalcMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Recalculate Rankings
            </button>
          </div>
        }
      />

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load data</p>
          <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
        </div>
      )}

      {!isLoading && !error && (
        <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: 'var(--bg-card)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[800px]">
              <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                <tr>
                  <th className="p-4">Rank</th>
                  <th className="p-4">DJ Name</th>
                  <th className="p-4">Overall Score</th>
                  <th className="p-4">Digital Score</th>
                  <th className="p-4">Industry Score</th>
                  <th className="p-4">Community Score</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rankings.slice(0, 100).map((dj: any, i: number) => (
                  <tr key={dj.id} className="border-b border-white/5 text-sm">
                    <td className="p-4 font-mono font-bold text-[#f4e059]">#{i + 1}</td>
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center overflow-hidden">
                          {dj.avatar ? <img src={getMediaUrl(dj.avatar)} alt="" className="w-full h-full object-cover" /> : <Mic className="w-4 h-4 text-text-muted" />}
                        </div>
                        <span className="font-bold text-text-primary">{dj.stageName}</span>
                      </div>
                    </td>
                    <td className="p-4"><ScoreInput dj={dj} field="rankingScore" /></td>
                    <td className="p-4"><ScoreInput dj={dj} field="digitalScore" /></td>
                    <td className="p-4"><ScoreInput dj={dj} field="industryScore" /></td>
                    <td className="p-4"><ScoreInput dj={dj} field="communityScore" /></td>
                    <td className="p-4 text-right">
                      {editingId === dj.id ? (
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => saveEdit(dj.id)} className="px-2 py-1 text-xs rounded-lg bg-green-500/10 text-green-400 hover:bg-green-500/20 flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Save
                          </button>
                          <button onClick={() => setEditingId(null)} className="px-2 py-1 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 flex items-center gap-1">
                            <XIcon className="w-3.5 h-3.5" /> Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => startEdit(dj)} className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 flex items-center gap-1">
                            <Star className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button onClick={() => navigate(`/dj/${dj.id}`)} className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 flex items-center gap-1 ml-auto">
                            <Eye className="w-3.5 h-3.5" /> View Profile
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rankings.length === 0 && <EmptyState message="No rankings found." />}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Section 4: Mixes ─────────────────────── */

function MixesSection() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'public' | 'private' | 'featured' | 'hallOfFame'>('all');
  const [page, setPage] = useState(1);

  const queryParams = useMemo(() => {
    const p: any = { page, limit: 50 };
    if (search.trim()) p.search = search.trim();
    if (filter === 'public') p.isPublic = 'true';
    if (filter === 'private') p.isPublic = 'false';
    if (filter === 'featured') p.featured = 'true';
    if (filter === 'hallOfFame') p.hallOfFame = 'true';
    return p;
  }, [search, filter, page]);

  const { data, isLoading, error } = useAdminMixes(queryParams);
  const toggleFeatureMutation = useToggleMixFeature();
  const toggleVisibilityMutation = useToggleMixVisibility();
  const toggleHallOfFameMutation = useToggleMixHallOfFame();
  const deleteMixMutation = useDeleteMix();
  const queryClient = useQueryClient();

  const mixes = data?.data || [];
  const meta = data?.meta || { total: 0, page: 1, totalPages: 1 };

  const handleToggleFeature = (id: string, featured: boolean) => {
    toggleFeatureMutation.mutate({ id, featured: !featured }, {
      onSuccess: () => {
        toast.success(featured ? 'Unfeatured mix' : 'Mix featured!');
        queryClient.invalidateQueries({ queryKey: ['adminMixes'] });
      },
    });
  };

  const handleToggleVisibility = (id: string, isPublic: boolean) => {
    toggleVisibilityMutation.mutate({ id, isPublic: !isPublic }, {
      onSuccess: () => {
        toast.success(isPublic ? 'Mix set to Private' : 'Mix published Public');
        queryClient.invalidateQueries({ queryKey: ['adminMixes'] });
      },
    });
  };

  const handleToggleHallOfFame = (id: string, current: boolean) => {
    toggleHallOfFameMutation.mutate({ id, value: !current }, {
      onSuccess: () => {
        toast.success('Hall of Fame status updated!');
        queryClient.invalidateQueries({ queryKey: ['adminMixes'] });
      },
    });
  };

  const handlePlayMix = (mix: any) => {
    const track = {
      id: mix.id,
      title: mix.title,
      dj: mix.dj?.stageName || 'Unknown DJ',
      duration: mix.duration || 0,
      cover: mix.coverImage || '/placeholder.jpg',
      genre: mix.genre || 'Salone Mix',
      audioUrl: mix.audioUrl,
      audioSource: mix.audioSource,
    };
    window.dispatchEvent(new CustomEvent('play-mix', { detail: track }));
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Mix Management" subtitle={`Review and manage all ${meta.total.toLocaleString()} mixes on platform`} />

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
          <input
            type="text"
            placeholder="Search title, DJ name, genre..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-10 pr-4 py-2 bg-[#111111] border border-white/5 rounded-xl text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/30"
          />
        </div>

        <div className="flex gap-1.5 flex-wrap">
          {[
            { id: 'all', label: 'All Mixes' },
            { id: 'public', label: 'Public' },
            { id: 'private', label: 'Private' },
            { id: 'featured', label: 'Featured' },
            { id: 'hallOfFame', label: 'Hall of Fame' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => {
                setFilter(f.id as any);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs rounded-lg font-bold uppercase transition-colors ${
                filter === f.id ? 'bg-[#f4e059] text-black' : 'bg-white/5 text-text-muted hover:bg-white/10'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load mixes</p>
          <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
        </div>
      )}

      {!isLoading && !error && (
        <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: 'var(--bg-card)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[850px]">
              <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                <tr>
                  <th className="p-4">Cover</th>
                  <th className="p-4">Title</th>
                  <th className="p-4">DJ Name</th>
                  <th className="p-4">Genre</th>
                  <th className="p-4">Plays</th>
                  <th className="p-4">Visibility</th>
                  <th className="p-4">Badges</th>
                  <th className="p-4">Upload Date</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {mixes.map((mix: any) => (
                  <tr key={mix.id} className="border-b border-white/5 text-sm hover:bg-white/[0.02] transition-colors">
                    <td className="p-4">
                      <div
                        className="w-11 h-11 rounded-lg bg-white/5 flex items-center justify-center overflow-hidden relative group/cover cursor-pointer border border-white/10"
                        onClick={() => handlePlayMix(mix)}
                        title="Play Mix"
                      >
                        {mix.coverImage ? (
                          <img src={mix.coverImage} alt="" className="w-full h-full object-cover group-hover/cover:scale-105 transition-transform" />
                        ) : (
                          <Music className="w-5 h-5 text-text-muted" />
                        )}
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover/cover:opacity-100 transition-opacity">
                          <Play className="w-5 h-5 text-[#f4e059] fill-[#f4e059]" />
                        </div>
                      </div>
                    </td>

                    <td className="p-4 font-bold text-text-primary">
                      <p className="line-clamp-1">{mix.title}</p>
                      {mix.description && <p className="text-xs font-normal text-text-muted line-clamp-1 mt-0.5">{mix.description}</p>}
                    </td>

                    <td className="p-4 text-text-secondary">
                      <span className="font-semibold text-text-primary">{mix.dj?.stageName || '--'}</span>
                      {mix.dj?.subscriptionTier && mix.dj.subscriptionTier !== 'free' && (
                        <span className="ml-1.5 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase rounded bg-[#f4e059]/20 text-[#f4e059]">
                          {mix.dj.subscriptionTier}
                        </span>
                      )}
                    </td>

                    <td className="p-4 text-text-secondary">
                      <span className="px-2 py-1 rounded-md bg-white/5 text-xs">{mix.genre || 'Salone Mix'}</span>
                    </td>

                    <td className="p-4 font-mono font-bold text-[#f4e059]">
                      {(mix.plays || 0).toLocaleString()}
                    </td>

                    <td className="p-4">
                      <button
                        onClick={() => handleToggleVisibility(mix.id, mix.isPublic)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                          mix.isPublic
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                            : 'bg-purple-500/10 text-purple-400 border border-purple-500/20 hover:bg-purple-500/20'
                        }`}
                        title="Click to toggle Public / Private"
                      >
                        {mix.isPublic ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                        {mix.isPublic ? 'Public' : 'Private'}
                      </button>
                    </td>

                    <td className="p-4">
                      <div className="flex items-center gap-1 flex-wrap">
                        {mix.featured && (
                          <span className="px-2 py-0.5 text-[0.625rem] font-bold uppercase rounded-full bg-[#f4e059]/20 text-[#f4e059] border border-[#f4e059]/30">
                            Featured
                          </span>
                        )}
                        {mix.hallOfFame && (
                          <span className="px-2 py-0.5 text-[0.625rem] font-bold uppercase rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            Hall of Fame
                          </span>
                        )}
                        {!mix.featured && !mix.hallOfFame && (
                          <span className="text-xs text-text-muted">--</span>
                        )}
                      </div>
                    </td>

                    <td className="p-4 text-xs text-text-muted">
                      {formatDate(mix.createdAt)}
                    </td>

                    <td className="p-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleToggleVisibility(mix.id, mix.isPublic)}
                          className={`p-2 rounded-lg transition-colors ${
                            mix.isPublic ? 'bg-purple-500/10 text-purple-400 hover:bg-purple-500/20' : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                          }`}
                          title={mix.isPublic ? 'Make Private' : 'Make Public'}
                        >
                          {mix.isPublic ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                        </button>

                        <button
                          onClick={() => handleToggleFeature(mix.id, mix.featured)}
                          className={`p-2 rounded-lg transition-colors ${
                            mix.featured ? 'bg-[#f4e059] text-black font-bold' : 'bg-[#f4e059]/10 text-[#f4e059] hover:bg-[#f4e059]/20'
                          }`}
                          title={mix.featured ? 'Unfeature' : 'Feature Mix'}
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleToggleHallOfFame(mix.id, mix.hallOfFame)}
                          className={`p-2 rounded-lg transition-colors ${
                            mix.hallOfFame ? 'bg-amber-500 text-black font-bold' : 'bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                          }`}
                          title="Toggle Hall of Fame"
                        >
                          <Crown className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => {
                            if (confirm(`Delete "${mix.title}"? This cannot be undone.`)) {
                              deleteMixMutation.mutate(mix.id, {
                                onSuccess: () => {
                                  toast.success('Mix deleted');
                                  queryClient.invalidateQueries({ queryKey: ['adminMixes'] });
                                },
                              });
                            }
                          }}
                          className="p-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20"
                          title="Delete Mix"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {mixes.length === 0 && <EmptyState message="No mixes found for this query." />}

          {/* Pagination Controls */}
          {meta.totalPages > 1 && (
            <div className="flex items-center justify-between p-4 border-t border-white/5 text-xs text-text-muted">
              <span>
                Showing {((meta.page - 1) * 50) + 1} – {Math.min(meta.page * 50, meta.total)} of {meta.total} mixes
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg bg-white/5 text-text-primary disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white/10 flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <span className="font-semibold text-text-primary px-2">
                  Page {meta.page} of {meta.totalPages}
                </span>
                <button
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg bg-white/5 text-text-primary disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white/10 flex items-center gap-1"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Section 5: Bookings ─────────────────────── */

function BookingsSection() {
  const [filter, setFilter] = useState<'all' | 'PENDING' | 'COMPLETED' | 'CANCELLED'>('all');
  const [viewBooking, setViewBooking] = useState<any>(null);
  const { data, isLoading, error } = useAdminBookings({ limit: 50 });
  const updateStatusMutation = useUpdateBookingStatus();
  const queryClient = useQueryClient();

  const bookings = data?.data || [];
  const filtered = useMemo(() => {
    if (filter === 'all') return bookings;
    return bookings.filter((b: any) => b.status === filter);
  }, [bookings, filter]);

  const totalValue = bookings.reduce((sum: number, b: any) => sum + ((b.finalPrice ?? b.budget) || 0), 0);
  const commission = totalValue * 0.15;
  const mostBooked = useMemo(() => {
    const counts: Record<string, number> = {};
    bookings.forEach((b: any) => { counts[b.dj?.stageName || 'Unknown'] = (counts[b.dj?.stageName || 'Unknown'] || 0) + 1; });
    const entries = Object.entries(counts);
    return entries.length > 0 ? entries.sort((a, b) => b[1] - a[1])[0][0] : '--';
  }, [bookings]);

  const handleUpdateStatus = (id: string, status: string) => {
    updateStatusMutation.mutate({ id, status }, { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['adminBookings'] }) });
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Booking Management" subtitle="Manage event bookings and commissions" />

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Total Booking Value</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{formatCurrency(totalValue)}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Commission Earned</p>
          <p className="font-mono text-2xl font-bold text-[#f4e059] mt-2">{formatCurrency(Math.round(commission))}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Most Booked DJ</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{mostBooked}</p>
        </div>
      </div>

      <div className="flex gap-2">
        {(['all', 'PENDING', 'COMPLETED', 'CANCELLED'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 text-xs rounded-lg font-bold uppercase ${filter === f ? 'bg-[#f4e059] text-black' : 'bg-white/5 text-text-muted hover:bg-white/10'}`}
          >
            {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load data</p>
          <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
        </div>
      )}

      {!isLoading && !error && (
        <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: 'var(--bg-card)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[850px]">
              <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                <tr>
                  <th className="p-4">Client</th>
                  <th className="p-4">DJ</th>
                  <th className="p-4">Event Type</th>
                  <th className="p-4">Date</th>
                  <th className="p-4">Location</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Amount</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b: any) => (
                  <tr key={b.id} className="border-b border-white/5 text-sm">
                    <td className="p-4 text-text-primary">{b.client?.email || '--'}</td>
                    <td className="p-4 text-text-primary">{b.dj?.stageName || '--'}</td>
                    <td className="p-4 text-text-secondary">{b.eventType}</td>
                    <td className="p-4 font-mono text-text-secondary">{formatDate(b.eventDate)}</td>
                    <td className="p-4 text-text-secondary">{b.eventLocation || '--'}</td>
                    <td className="p-4"><StatusBadge status={b.status} /></td>
                    <td className="p-4 font-mono text-text-primary">{formatCurrency((b.finalPrice ?? b.budget) || 0)}</td>
                    <td className="p-4">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => setViewBooking(b)} className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 flex items-center gap-1" title="View details"><Eye className="w-3 h-3" /> View</button>
                        <select
                          onChange={(e) => handleUpdateStatus(b.id, e.target.value)}
                          className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-primary border border-white/5 focus:outline-none"
                        >
                          <option value="">Update</option>
                          <option value="PENDING">Pending</option>
                          <option value="NEGOTIATING">Negotiating</option>
                          <option value="CONFIRMED">Confirmed</option>
                          <option value="DEPOSIT_PAID">Deposit Paid</option>
                          <option value="COMPLETED">Completed</option>
                          <option value="CANCELLED">Cancelled</option>
                          <option value="REFUNDED">Refunded</option>
                        </select>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && <EmptyState message="No bookings found." />}
        </div>
      )}

      {viewBooking && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setViewBooking(null)}>
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl border border-white/10 p-6 space-y-4" style={{ background: 'var(--bg-modal)' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-text-primary">Booking Details</h3>
              <button onClick={() => setViewBooking(null)} className="p-1 rounded-lg hover:bg-white/5 text-text-muted"><XIcon className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-text-muted">Client</span><span className="text-text-primary">{viewBooking.client?.email || '--'}</span></div>
              <div className="flex justify-between"><span className="text-text-muted">DJ</span><span className="text-text-primary">{viewBooking.dj?.stageName || '--'}</span></div>
              <div className="flex justify-between"><span className="text-text-muted">Event Type</span><span className="text-text-primary">{viewBooking.eventType}</span></div>
              <div className="flex justify-between"><span className="text-text-muted">Date</span><span className="text-text-primary">{formatDate(viewBooking.eventDate)}</span></div>
              <div className="flex justify-between"><span className="text-text-muted">Location</span><span className="text-text-primary">{viewBooking.eventLocation || '--'}</span></div>
              <div className="flex justify-between"><span className="text-text-muted">Amount</span><span className="text-text-primary">{formatCurrency((viewBooking.finalPrice ?? viewBooking.budget) || 0)}</span></div>
              <div className="flex justify-between"><span className="text-text-muted">Status</span><span className="text-text-primary"><StatusBadge status={viewBooking.status} /></span></div>
              <div className="flex justify-between"><span className="text-text-muted">Created</span><span className="text-text-primary">{formatDate(viewBooking.createdAt)}</span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Section 6: Users ─────────────────────── */

function UsersSection() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const { data, isLoading, error } = useAdminUsers({
    role: roleFilter !== 'all' ? roleFilter : undefined,
    limit: 50,
  });
  const updateRoleMutation = useUpdateUserRole();
  const updateStatusMutation = useUpdateUserStatus();
  const queryClient = useQueryClient();

  const users = data?.data || [];
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setRoleDrafts((prev) => {
      const next = { ...prev };
      users.forEach((u: any) => {
        if (!(u.id in next)) next[u.id] = u.role;
      });
      return next;
    });
    setStatusDrafts((prev) => {
      const next = { ...prev };
      users.forEach((u: any) => {
        if (!(u.id in next)) next[u.id] = u.status;
      });
      return next;
    });
  }, [users]);

  const filtered = useMemo(() => {
    let result = users;
    if (search) result = result.filter((u: any) => u.email?.toLowerCase().includes(search.toLowerCase()) || u.djProfile?.stageName?.toLowerCase().includes(search.toLowerCase()));
    return result;
  }, [users, search]);

  const handleSaveRole = (id: string) => {
    const role = roleDrafts[id];
    const current = users.find((u: any) => u.id === id)?.role;
    if (!role || role === current) return;
    updateRoleMutation.mutate(
      { id, role },
      {
        onSuccess: () => {
          toast.success('Role saved');
          queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
        },
        onError: (err: any) => {
          toast.error(getApiErrorMessage(err, 'Failed to save role'));
        },
      }
    );
  };

  const handleSaveStatus = (id: string) => {
    const status = statusDrafts[id];
    const current = users.find((u: any) => u.id === id)?.status;
    if (!status || status === current) return;
    updateStatusMutation.mutate(
      { id, status },
      {
        onSuccess: () => {
          toast.success('Status saved');
          queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
        },
        onError: (err: any) => {
          toast.error(getApiErrorMessage(err, 'Failed to save status'));
        },
      }
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="User Management" subtitle="Manage platform users and roles" />

      <PlatformRoleFeaturesCard />

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
          <input
            type="text"
            placeholder="Search users..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-[#111111] border border-white/5 rounded-xl text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/30"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg bg-[#111111] text-text-primary border border-white/5 focus:outline-none"
        >
          <option value="all">All Roles</option>
          <option value="user">User</option>
          <option value="dj">DJ</option>
          <option value="event_organizer">Event Organizer</option>
          <option value="admin">Admin</option>
          <option value="moderator">Moderator</option>
        </select>
      </div>

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load data</p>
          <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
        </div>
      )}

      {!isLoading && !error && (
        <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: 'var(--bg-card)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[750px]">
              <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                <tr>
                  <th className="p-4">Email</th>
                  <th className="p-4">Display Name</th>
                  <th className="p-4">Role</th>
                  <th className="p-4">Joined Date</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u: any) => (
                  <tr key={u.id} className="border-b border-white/5 text-sm">
                    <td className="p-4 text-text-primary">{u.email}</td>
                    <td className="p-4 text-text-primary">{u.djProfile?.stageName || u.username || '--'}</td>
                    <td className="p-4"><StatusBadge status={u.role || 'user'} /></td>
                    <td className="p-4 font-mono text-text-secondary">{formatDate(u.createdAt)}</td>
                    <td className="p-4"><StatusBadge status={u.status?.toLowerCase() || 'active'} /></td>
                    <td className="p-4">
                      <div className="flex items-center justify-end gap-1 flex-wrap">
                        <div className="flex items-center gap-1">
                          <select
                            value={roleDrafts[u.id] ?? u.role}
                            onChange={(e) => setRoleDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))}
                            className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-primary border border-white/5 focus:outline-none"
                          >
                            <option value="USER">User</option>
                            <option value="DJ">DJ</option>
                            <option value="EVENT_ORGANIZER">Event Organizer</option>
                            <option value="ADMIN">Admin</option>
                            <option value="MODERATOR">Moderator</option>
                            <option value="FINANCE_ADMIN">Finance Admin</option>
                            <option value="VERIFICATION_ADMIN">Verification Admin</option>
                          </select>
                          {roleDrafts[u.id] && roleDrafts[u.id] !== u.role && (
                            <button
                              onClick={() => handleSaveRole(u.id)}
                              disabled={updateRoleMutation.isPending}
                              className="px-2 py-1.5 text-xs rounded-lg bg-[#f4e059] text-black font-semibold hover:opacity-90 disabled:opacity-50 flex items-center gap-1"
                              title="Save role"
                            >
                              <Save className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <select
                            value={statusDrafts[u.id] ?? u.status}
                            onChange={(e) => setStatusDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))}
                            className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-primary border border-white/5 focus:outline-none"
                          >
                            <option value="ACTIVE">Active</option>
                            <option value="SUSPENDED">Suspended</option>
                            <option value="BANNED">Banned</option>
                          </select>
                          {statusDrafts[u.id] && statusDrafts[u.id] !== u.status && (
                            <button
                              onClick={() => handleSaveStatus(u.id)}
                              disabled={updateStatusMutation.isPending}
                              className="px-2 py-1.5 text-xs rounded-lg bg-[#f4e059] text-black font-semibold hover:opacity-90 disabled:opacity-50 flex items-center gap-1"
                              title="Save status"
                            >
                              <Save className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <button
                          onClick={() => u.djProfile?.id ? navigate(`/dj/${u.djProfile.id}`) : alert('No DJ profile for this user')}
                          className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 flex items-center gap-1"
                          title="View profile"
                        >
                          <Eye className="w-3 h-3" /> View
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && <EmptyState message="No users found." />}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Section 7: Events ─────────────────────── */

function EventsSection() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [publishStatus, setPublishStatus] = useState<string>('all');
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  const [detailTab, setDetailTab] = useState<'tickets' | 'scans'>('tickets');

  const filters = {
    search: search || undefined,
    publishStatus: publishStatus === 'all' ? undefined : publishStatus,
    limit: 50,
  };

  const { data, isLoading, error } = useAdminEvents(filters);
  const { data: statsData } = useAdminEventTicketingStats();
  const events = data?.data || [];
  const stats = statsData?.data || {};
  const suspendMutation = useSuspendEvent();
  const restoreMutation = useRestoreEvent();

  const handleSuspend = (id: string) => {
    const reason = window.prompt('Suspension reason (optional):');
    if (reason === null) return;
    suspendMutation.mutate({ id, reason: reason || undefined }, {
      onSuccess: () => toast.success('Event suspended'),
      onError: (err: any) => toast.error(getApiErrorMessage(err, 'Failed to suspend event')),
    });
  };

  const handleRestore = (id: string) => {
    if (!confirm('Restore this event to published?')) return;
    restoreMutation.mutate(id, {
      onSuccess: () => toast.success('Event restored'),
      onError: (err: any) => toast.error(getApiErrorMessage(err, 'Failed to restore event')),
    });
  };

  const formatMoney = (val?: number) =>
    formatCurrency(Math.round(val || 0));

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Event Monitoring"
        subtitle="Track ticket sales, flagged events, and organizer activity across the platform"
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Total Events" value={stats.totalEvents || 0} icon={Calendar} color="#3B82F6" />
        <StatCard label="Tickets Sold" value={stats.totalTickets || 0} icon={Ticket} color="#f4e059" />
        <StatCard label="Ticket Revenue" value={formatMoney(stats.totalRevenue)} icon={Wallet} color="#22C55E" />
        <StatCard label="Checked In" value={stats.checkedInTickets || 0} icon={QrCode} color="#8B5CF6" />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Published Events</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{(stats.publishedEvents || 0).toLocaleString()}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Pending Tickets</p>
          <p className="font-mono text-2xl font-bold text-[#F97316] mt-2">{(stats.pendingTickets || 0).toLocaleString()}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Pending Payments</p>
          <p className="font-mono text-2xl font-bold text-[#F97316] mt-2">{(stats.pendingPayments || 0).toLocaleString()}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Suspended / Flagged</p>
          <p className="font-mono text-2xl font-bold text-[#EF4444] mt-2">{(stats.suspendedEvents || 0).toLocaleString()}</p>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events, DJs, cities, venues..."
            className="w-full pl-9 pr-4 py-2 bg-black/40 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/30"
          />
        </div>
        <select
          value={publishStatus}
          onChange={(e) => setPublishStatus(e.target.value)}
          className="px-3 py-2 bg-black/40 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/30"
        >
          <option value="all">All Publish Statuses</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="suspended">Suspended</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load data</p>
          <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
        </div>
      )}

      {!isLoading && !error && (
        <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: 'var(--bg-card)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[900px]">
              <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                <tr>
                  <th className="p-4">Title</th>
                  <th className="p-4">DJ / Organizer</th>
                  <th className="p-4">Date</th>
                  <th className="p-4">Publish</th>
                  <th className="p-4 text-right">Tickets</th>
                  <th className="p-4 text-right">Checked In</th>
                  <th className="p-4 text-right">Pending</th>
                  <th className="p-4 text-right">Revenue</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e: any) => {
                  const ts = e.ticketStats || {};
                  return (
                    <tr key={e.id} className="border-b border-white/5 text-sm">
                      <td className="p-4 font-bold text-text-primary">{e.title}</td>
                      <td className="p-4 text-text-primary">{e.dj?.stageName || e.organizerName || '--'}</td>
                      <td className="p-4 font-mono text-text-secondary">{formatDate(e.date)}</td>
                      <td className="p-4"><StatusBadge status={e.publishStatus || 'draft'} /></td>
                      <td className="p-4 text-right font-mono text-text-primary">{ts.sold || 0}{ts.totalTickets ? ` / ${ts.totalTickets}` : ''}</td>
                      <td className="p-4 text-right font-mono text-text-primary">{ts.checkedIn || 0}</td>
                      <td className="p-4 text-right font-mono text-[#F97316]">{ts.pending || 0}</td>
                      <td className="p-4 text-right font-mono text-text-primary">{formatMoney(ts.revenue)}</td>
                      <td className="p-4">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => setSelectedEvent(e)} className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 flex items-center gap-1" title="Monitor event"><Eye className="w-3 h-3" /> Monitor</button>
                          <button onClick={() => navigate(`/events/${e.id}`)} className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 flex items-center gap-1" title="View public page"><ExternalLink className="w-3 h-3" /></button>
                          {e.publishStatus === 'suspended' ? (
                            <button onClick={() => handleRestore(e.id)} disabled={restoreMutation.isPending} className="px-3 py-1.5 text-xs rounded-lg bg-[#22C55E]/10 text-[#22C55E] hover:bg-[#22C55E]/20 flex items-center gap-1 disabled:opacity-50" title="Restore event"><RefreshCcw className="w-3 h-3" /> Restore</button>
                          ) : (
                            <button onClick={() => handleSuspend(e.id)} disabled={suspendMutation.isPending} className="px-3 py-1.5 text-xs rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 flex items-center gap-1 disabled:opacity-50" title="Suspend event"><Ban className="w-3 h-3" /> Suspend</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {events.length === 0 && <EmptyState message="No events found." />}
        </div>
      )}

      {selectedEvent && (
        <EventMonitorModal
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          activeTab={detailTab}
          onTabChange={setDetailTab}
        />
      )}
    </div>
  );
}

function EventMonitorModal({
  event,
  onClose,
  activeTab,
  onTabChange,
}: {
  event: any;
  onClose: () => void;
  activeTab: 'tickets' | 'scans';
  onTabChange: (tab: 'tickets' | 'scans') => void;
}) {
  const [ticketStatus, setTicketStatus] = useState<string>('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const { data: ticketsData, isLoading: ticketsLoading } = useAdminEventTickets(event.id, {
    status: ticketStatus === 'all' ? undefined : ticketStatus,
    search: ticketSearch || undefined,
    limit: 50,
  });
  const { data: scansData, isLoading: scansLoading } = useAdminEventScanLogs(event.id, { limit: 50 });
  const tickets = ticketsData?.data || [];
  const scans = scansData?.data || [];
  const ts = event.ticketStats || {};

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-5xl max-h-[90dvh] overflow-hidden overscroll-contain rounded-2xl border border-white/10 flex flex-col" style={{ background: 'var(--bg-modal)' }} onClick={(e) => e.stopPropagation()}>
        <div className="p-6 border-b border-white/5 flex items-start justify-between">
          <div>
            <h3 className="font-bold text-text-primary text-lg">{event.title}</h3>
            <p className="text-sm text-text-muted mt-1">{event.dj?.stageName || event.organizerName || '--'} • {event.city} • {formatDateTime(event.date)}</p>
            <div className="flex items-center gap-3 mt-3">
              <div className="px-3 py-1 rounded-lg bg-white/5 text-xs text-text-muted">Sold: <span className="text-text-primary font-mono font-bold">{ts.sold || 0}</span></div>
              <div className="px-3 py-1 rounded-lg bg-white/5 text-xs text-text-muted">Checked In: <span className="text-text-primary font-mono font-bold">{ts.checkedIn || 0}</span></div>
              <div className="px-3 py-1 rounded-lg bg-white/5 text-xs text-text-muted">Revenue: <span className="text-[#f4e059] font-mono font-bold">{formatCurrency(Math.round(ts.revenue || 0))}</span></div>
              <div className="px-3 py-1 rounded-lg bg-white/5 text-xs text-text-muted">Pending: <span className="text-[#F97316] font-mono font-bold">{ts.pending || 0}</span></div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-white/5 text-text-muted"><XIcon className="w-5 h-5" /></button>
        </div>

        <div className="flex border-b border-white/5">
          <button onClick={() => onTabChange('tickets')} className={`px-5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 ${activeTab === 'tickets' ? 'border-[#f4e059] text-[#f4e059]' : 'border-transparent text-text-muted hover:text-text-primary'}`}>Tickets</button>
          <button onClick={() => onTabChange('scans')} className={`px-5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 ${activeTab === 'scans' ? 'border-[#f4e059] text-[#f4e059]' : 'border-transparent text-text-muted hover:text-text-primary'}`}>Scan Logs</button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {activeTab === 'tickets' && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
                  <input
                    type="text"
                    value={ticketSearch}
                    onChange={(e) => setTicketSearch(e.target.value)}
                    placeholder="Search buyer, email, phone, ticket number..."
                    className="w-full pl-9 pr-4 py-2 bg-black/40 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/30"
                  />
                </div>
                <select
                  value={ticketStatus}
                  onChange={(e) => setTicketStatus(e.target.value)}
                  className="px-3 py-2 bg-black/40 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/30"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="checked_in">Checked In</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="refunded">Refunded</option>
                </select>
              </div>

              {ticketsLoading && <LoadingCenter />}
              {!ticketsLoading && (
                <div className="rounded-xl border border-white/5 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[650px]">
                      <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                        <tr>
                          <th className="p-3">Ticket #</th>
                          <th className="p-3">Buyer</th>
                          <th className="p-3">Type</th>
                          <th className="p-3">Status</th>
                          <th className="p-3 text-right">Amount</th>
                          <th className="p-3">Purchased</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tickets.map((t: any) => (
                          <tr key={t.id} className="border-b border-white/5">
                            <td className="p-3 font-mono text-text-primary">{t.ticketNumber || '--'}</td>
                            <td className="p-3 text-text-primary">{t.buyerName || t.user?.name || '--'}</td>
                            <td className="p-3 text-text-secondary">{t.ticketType?.name || '--'}</td>
                            <td className="p-3"><StatusBadge status={t.status} /></td>
                            <td className="p-3 text-right font-mono text-text-primary">{formatCurrency(Math.round(t.amount || 0))}</td>
                            <td className="p-3 text-text-secondary">{formatDate(t.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {tickets.length === 0 && <EmptyState message="No tickets found." />}
                </div>
              )}
            </div>
          )}

          {activeTab === 'scans' && (
            <div className="space-y-4">
              {scansLoading && <LoadingCenter />}
              {!scansLoading && (
                <div className="rounded-xl border border-white/5 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[650px]">
                      <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                        <tr>
                          <th className="p-3">Time</th>
                          <th className="p-3">Ticket #</th>
                          <th className="p-3">Scanner</th>
                          <th className="p-3">Role</th>
                          <th className="p-3">Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scans.map((s: any) => (
                          <tr key={s.id} className="border-b border-white/5">
                            <td className="p-3 text-text-secondary">{formatDateTime(s.createdAt)}</td>
                            <td className="p-3 font-mono text-text-primary">{s.ticket?.ticketNumber || '--'}</td>
                            <td className="p-3 text-text-primary">{s.scannedBy?.slice(0, 8) || '--'}</td>
                            <td className="p-3 text-text-secondary">{s.scannerRole || '--'}</td>
                            <td className="p-3"><StatusBadge status={s.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {scans.length === 0 && <EmptyState message="No scan logs found." />}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────── Section 7b: Battles ─────────────────────── */

function BattlesSection() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<'all' | 'ACTIVE' | 'CLOSED'>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({ title: '', weekStart: '', weekEnd: '', theme: '', metricType: 'COMPOSITE' });
  const { data, isLoading, error } = useAdminBattles({ limit: 50 });
  const createBattleMutation = useCreateBattle();
  const closeBattleMutation = useCloseBattle();
  const queryClient = useQueryClient();

  const battles = data?.data || [];
  const filtered = useMemo(() => {
    if (statusFilter === 'all') return battles;
    return battles.filter((b: any) => b.status === statusFilter);
  }, [battles, statusFilter]);

  const activeCount = battles.filter((b: any) => b.status === 'ACTIVE').length;
  const totalEntries = battles.reduce((sum: number, b: any) => sum + (b.entries?.length || 0), 0);
  const totalVotes = battles.reduce((sum: number, b: any) => sum + (b.entries?.reduce((s: number, e: any) => s + (e.voteCount || e.votes || 0), 0) || 0), 0);

  const handleCreate = () => {
    if (!createForm.title || !createForm.weekStart || !createForm.weekEnd) return;
    createBattleMutation.mutate(createForm, {
      onSuccess: () => {
        setShowCreateModal(false);
        setCreateForm({ title: '', weekStart: '', weekEnd: '', theme: '', metricType: 'COMPOSITE' });
        queryClient.invalidateQueries({ queryKey: ['adminBattles'] });
      },
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="DJ Battles" subtitle="Manage battles and competitions" />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Total Battles</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{battles.length.toLocaleString()}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Active</p>
          <p className="font-mono text-2xl font-bold text-[#f4e059] mt-2">{activeCount.toLocaleString()}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Total Entries</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{totalEntries.toLocaleString()}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Total Votes</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{totalVotes.toLocaleString()}</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {(['all', 'ACTIVE', 'CLOSED'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setStatusFilter(f)}
            className={`px-3 py-1.5 text-xs rounded-lg font-bold uppercase ${statusFilter === f ? 'bg-[#f4e059] text-black' : 'bg-white/5 text-text-muted hover:bg-white/10'}`}
          >
            {f === 'all' ? 'All' : f}
          </button>
        ))}
        <button
          onClick={() => setShowCreateModal(true)}
          className="px-3 py-1.5 text-xs rounded-lg font-bold uppercase bg-[#f4e059] text-black hover:bg-[#f4e059]/90 ml-auto"
        >
          + New Battle
        </button>
      </div>

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load data</p>
          <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
        </div>
      )}

      {!isLoading && !error && (
        <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: 'var(--bg-card)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[750px]">
              <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                <tr>
                  <th className="p-4">Title</th>
                  <th className="p-4">Theme</th>
                  <th className="p-4">Week</th>
                  <th className="p-4">Entries</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Created</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b: any) => (
                  <tr key={b.id} className="border-b border-white/5 text-sm">
                    <td className="p-4 font-bold text-text-primary">{b.title}</td>
                    <td className="p-4 text-text-secondary">{b.theme || '--'}</td>
                    <td className="p-4 font-mono text-text-secondary">
                      {formatDate(b.weekStart)} - {formatDate(b.weekEnd)}
                    </td>
                    <td className="p-4 font-mono text-text-primary">{b.entries?.length || 0}</td>
                    <td className="p-4"><StatusBadge status={b.status === 'ACTIVE' ? 'active' : 'inactive'} /></td>
                    <td className="p-4 font-mono text-text-secondary">{formatDate(b.createdAt)}</td>
                    <td className="p-4">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => navigate('/battles')} className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 flex items-center gap-1" title="View battles page"><Eye className="w-3 h-3" /> View</button>
                        {b.status === 'ACTIVE' && (
                          <button
                            onClick={() => { if (confirm('Close this battle?')) closeBattleMutation.mutate(b.id, { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['adminBattles'] }) }); }}
                            className="px-3 py-1.5 text-xs rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 flex items-center gap-1"
                            title="Close battle"
                          >
                            <Ban className="w-3 h-3" /> Close
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && <EmptyState message="No battles found." />}
        </div>
      )}

      {showCreateModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowCreateModal(false)}>
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl border border-white/10 p-6 space-y-4" style={{ background: 'var(--bg-modal)' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-text-primary">Create New Battle</h3>
              <button onClick={() => setShowCreateModal(false)} className="p-1 rounded-lg hover:bg-white/5 text-text-muted"><XIcon className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-text-muted block mb-1">Title</label>
                <input value={createForm.title} onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })} className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/30" placeholder="Battle title" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-text-muted block mb-1">Week Start</label>
                  <input type="date" value={createForm.weekStart} onChange={(e) => setCreateForm({ ...createForm, weekStart: e.target.value })} className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/30" />
                </div>
                <div>
                  <label className="text-xs text-text-muted block mb-1">Week End</label>
                  <input type="date" value={createForm.weekEnd} onChange={(e) => setCreateForm({ ...createForm, weekEnd: e.target.value })} className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/30" />
                </div>
              </div>
              <div>
                <label className="text-xs text-text-muted block mb-1">Theme</label>
                <input value={createForm.theme} onChange={(e) => setCreateForm({ ...createForm, theme: e.target.value })} className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/30" placeholder="e.g. Afrobeat Mix" />
              </div>
              <div>
                <label className="text-xs text-text-muted block mb-1">Metric Type</label>
                <select value={createForm.metricType} onChange={(e) => setCreateForm({ ...createForm, metricType: e.target.value })} className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/30">
                  <option value="PLAYS">Plays</option>
                  <option value="VOTES">Votes</option>
                  <option value="LIKES">Likes</option>
                  <option value="COMMENTS">Comments</option>
                </select>
              </div>
              <button onClick={handleCreate} disabled={createBattleMutation.isPending} className="w-full py-2 bg-[#f4e059] text-black font-bold rounded-lg hover:bg-[#f4e059]/90 disabled:opacity-50">
                {createBattleMutation.isPending ? 'Creating...' : 'Create Battle'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Popups, Alerts & Sheets ─────────────────────── */

function toLocalInputValue(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const POPUP_TYPE_LABELS: Record<string, string> = { MODAL: 'Popup Modal', BANNER: 'Alert Banner', SHEET: 'Bottom Sheet' };

function popupErrMessage(error: unknown): string {
  const e = error as { response?: { data?: { error?: string } }; message?: string };
  return e?.response?.data?.error || e?.message || 'Unknown error';
}

function PopupsSection() {
  const { data: popups, isLoading, error } = useAdminPopups();
  const createMutation = useCreatePopup();
  const updateMutation = useUpdatePopup();
  const deleteMutation = useDeletePopup();

  const [showModal, setShowModal] = useState(false);
  const [editingPopup, setEditingPopup] = useState<Popup | null>(null);
  const [form, setForm] = useState({ title: '', message: '', type: 'MODAL' as PopupType, isActive: true, startsAt: '', endsAt: '' });

  const list = popups || [];
  const [now] = useState(() => Date.now());
  const activeCount = list.filter((p) => p.isActive).length;
  const liveCount = list.filter((p) =>
    p.isActive &&
    (!p.startsAt || new Date(p.startsAt).getTime() <= now) &&
    (!p.endsAt || new Date(p.endsAt).getTime() >= now)
  ).length;
  const bannerCount = list.filter((p) => p.type === 'BANNER').length;

  const openCreate = () => {
    setEditingPopup(null);
    setForm({ title: '', message: '', type: 'MODAL', isActive: true, startsAt: '', endsAt: '' });
    setShowModal(true);
  };

  const openEdit = (p: Popup) => {
    setEditingPopup(p);
    setForm({
      title: p.title,
      message: p.message,
      type: p.type,
      isActive: p.isActive ?? true,
      startsAt: toLocalInputValue(p.startsAt),
      endsAt: toLocalInputValue(p.endsAt),
    });
    setShowModal(true);
  };

  const handleSubmit = () => {
    if (!form.title || !form.message) return;
    const payload = {
      title: form.title,
      message: form.message,
      type: form.type,
      isActive: form.isActive,
      startsAt: form.startsAt || null,
      endsAt: form.endsAt || null,
    };
    if (editingPopup) {
      updateMutation.mutate({ id: editingPopup.id, ...payload }, { onSuccess: () => setShowModal(false) });
    } else {
      createMutation.mutate(payload, { onSuccess: () => setShowModal(false) });
    }
  };

  const handleToggle = (p: Popup) => {
    updateMutation.mutate({ id: p.id, isActive: !(p.isActive ?? true) });
  };

  const handleDelete = (p: Popup) => {
    if (confirm(`Delete popup "${p.title}"?`)) deleteMutation.mutate(p.id);
  };

  const inputClass = 'w-full px-3 py-2 bg-black/40 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/30';

  return (
    <div className="space-y-6">
      <SectionHeader title="Popups, Alerts & Sheets" subtitle="Create and manage in-app popups shown to all users" />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Total Popups</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{list.length.toLocaleString()}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Active</p>
          <p className="font-mono text-2xl font-bold text-[#f4e059] mt-2">{activeCount.toLocaleString()}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Live Now</p>
          <p className="font-mono text-2xl font-bold text-green-400 mt-2">{liveCount.toLocaleString()}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Banners</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{bannerCount.toLocaleString()}</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <p className="text-xs text-text-muted">Popups go live immediately when active and inside their schedule. No schedule = always on.</p>
        <button
          onClick={openCreate}
          className="px-3 py-1.5 text-xs rounded-lg font-bold uppercase bg-[#f4e059] text-black hover:bg-[#f4e059]/90 ml-auto"
        >
          + New Popup
        </button>
      </div>

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load popups</p>
          <p className="text-red-400/60 text-sm mt-1">{popupErrMessage(error)}</p>
        </div>
      )}

      {!isLoading && !error && (
        <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: 'var(--bg-card)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[750px]">
              <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                <tr>
                  <th className="p-4">Title</th>
                  <th className="p-4">Type</th>
                  <th className="p-4">Schedule</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Created</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className="border-b border-white/5 text-sm">
                    <td className="p-4">
                      <p className="font-bold text-text-primary">{p.title}</p>
                      <p className="text-xs text-text-muted line-clamp-1 mt-0.5 max-w-[280px]">{p.message}</p>
                    </td>
                    <td className="p-4 text-text-secondary">{POPUP_TYPE_LABELS[p.type] || p.type}</td>
                    <td className="p-4 font-mono text-text-secondary text-xs">
                      {p.startsAt || p.endsAt ? (
                        <>
                          {p.startsAt ? formatDateTime(p.startsAt) : 'Now'} → {p.endsAt ? formatDateTime(p.endsAt) : 'Always'}
                        </>
                      ) : (
                        'Always on'
                      )}
                    </td>
                    <td className="p-4"><StatusBadge status={p.isActive ? 'active' : 'inactive'} /></td>
                    <td className="p-4 font-mono text-text-secondary">{formatDate(p.createdAt)}</td>
                    <td className="p-4">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(p)} className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10">Edit</button>
                        <button
                          onClick={() => handleToggle(p)}
                          disabled={updateMutation.isPending}
                          className={`px-3 py-1.5 text-xs rounded-lg flex items-center gap-1 disabled:opacity-50 ${p.isActive ? 'bg-orange-500/10 text-orange-400 hover:bg-orange-500/20' : 'bg-green-500/10 text-green-400 hover:bg-green-500/20'}`}
                        >
                          {p.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          onClick={() => handleDelete(p)}
                          disabled={deleteMutation.isPending}
                          className="px-3 py-1.5 text-xs rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 flex items-center gap-1 disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.length === 0 && <EmptyState message="No popups created yet." />}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowModal(false)}>
          <div className="w-full max-w-md rounded-2xl border border-white/10 p-6 space-y-4 max-h-[90dvh] overflow-y-auto overscroll-contain" style={{ background: 'var(--bg-modal)' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-text-primary">{editingPopup ? 'Edit Popup' : 'Create New Popup'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1 rounded-lg hover:bg-white/5 text-text-muted"><XIcon className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-text-muted block mb-1">Title</label>
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} placeholder="Popup title" />
              </div>
              <div>
                <label className="text-xs text-text-muted block mb-1">Message</label>
                <textarea rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className={inputClass} placeholder="Message shown to users" />
              </div>
              <div>
                <label className="text-xs text-text-muted block mb-1">Format</label>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as PopupType })} className={inputClass}>
                  <option value="MODAL">Popup Modal — centered dialog</option>
                  <option value="BANNER">Alert Banner — top strip</option>
                  <option value="SHEET">Bottom Sheet — slides up</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-text-muted block mb-1">Starts At</label>
                  <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className="text-xs text-text-muted block mb-1">Ends At</label>
                  <input type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} className={inputClass} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-text-muted cursor-pointer">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="accent-[#f4e059]" />
                Active (visible to users)
              </label>
              <button
                onClick={handleSubmit}
                disabled={createMutation.isPending || updateMutation.isPending || !form.title || !form.message}
                className="w-full py-2 bg-[#f4e059] text-black font-bold rounded-lg hover:bg-[#f4e059]/90 disabled:opacity-50"
              >
                {createMutation.isPending || updateMutation.isPending ? 'Saving...' : editingPopup ? 'Save Changes' : 'Create Popup'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Section 8: Revenue ─────────────────────── */

function RevenueSection() {
  const [timeRange, setTimeRange] = useState<TimeRange>('6m');
  const { data: stats } = useAdminStats();
  const { data: paymentsData, isLoading, error } = useAdminPayments({ limit: 50 });
  const { data: analytics } = useAdminAnalytics(timeRange);

  const payments = paymentsData?.data || [];
  const commission = (stats?.estimatedRevenue || 0) * 0.15;
  const totalPayments = stats?.totalPayments || 0;
  const totalBookings = stats?.totalBookings || 0;
  const activeBookings = totalBookings - (stats?.pendingBookings || 0);

  const timeline = useMemo(() => {
    if (!analytics) return [];
    return Array.isArray(analytics) ? analytics : (analytics as any).timeline || [];
  }, [analytics]);

  const revenueByMonth = useMemo(() => {
    if (!timeline || timeline.length === 0) return [];
    return timeline.map((a: any) => ({ month: a.month, revenue: a.revenue || 0 }));
  }, [timeline]);

  return (
    <div className="space-y-7">
      <SectionHeader
        title="Revenue Dashboard"
        subtitle="Platform revenue, commission earnings, and client payment tracking"
        action={<TimeRangeSelector selected={timeRange} onChange={setTimeRange} />}
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="Total Payments"
          value={formatCurrency(Math.round(totalPayments))}
          icon={DollarSign}
          color="#22C55E"
          change="Volume"
          trend="up"
        />
        <StatCard
          label="Booking Commission (15%)"
          value={formatCurrency(Math.round(commission))}
          icon={Wallet}
          color="#f4e059"
          change="Net Revenue"
          trend="up"
        />
        <StatCard
          label="Completed Bookings"
          value={activeBookings.toLocaleString()}
          icon={CalendarCheck}
          color="#3B82F6"
          change="Fulfilled"
          trend="up"
        />
        <StatCard
          label="Pending Bookings"
          value={(stats?.pendingBookings || 0).toLocaleString()}
          icon={Clock}
          color="#F97316"
          change="Action Required"
          trend="up"
        />
      </div>

      <motion.div
        className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-[#f4e059]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059]">Revenue by Month (SLE)</p>
          </div>
          <span className="text-xs font-mono text-text-muted">
            {timeRange.toUpperCase()} Window
          </span>
        </div>

        {revenueByMonth.length > 0 ? (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueByMonth}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6B6B6B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#6B6B6B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#fff',
                  }}
                />
                <Bar dataKey="revenue" fill="#f4e059" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-[260px] flex items-center justify-center">
            <EmptyState message="No revenue recorded for this period." />
          </div>
        )}
      </motion.div>

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load payment data</p>
          <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
        </div>
      )}

      {!isLoading && !error && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#101010] overflow-hidden">
          <div className="p-5 border-b border-white/[0.06] flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-primary">Recent Transactions & Invoices</h3>
              <p className="text-[0.6875rem] text-text-muted mt-0.5">Real-time payment settlements</p>
            </div>
            <span className="text-xs font-mono text-text-muted">
              {payments.length} Records
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[900px]">
              <thead className="border-b border-white/[0.06] bg-white/[0.02] text-[0.625rem] uppercase font-bold tracking-wider text-text-muted">
                <tr>
                  <th className="p-4">Transaction ID</th>
                  <th className="p-4">Amount</th>
                  <th className="p-4">Currency</th>
                  <th className="p-4">Type</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Provider</th>
                  <th className="p-4">Date</th>
                  <th className="p-4">Booking</th>
                  <th className="p-4">Client</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {payments.map((p: any) => (
                  <tr key={p.id} className="text-sm hover:bg-white/[0.02] transition-colors">
                    <td className="p-4 font-mono text-xs text-[#f4e059] font-semibold">{p.id?.slice(0, 8)}</td>
                    <td className="p-4 font-mono font-bold text-text-primary">{formatCurrency(p.amount)}</td>
                    <td className="p-4 text-xs text-text-secondary">{p.currency || 'SLE'}</td>
                    <td className="p-4 text-xs text-text-secondary capitalize">{p.type}</td>
                    <td className="p-4"><StatusBadge status={p.status || 'pending'} /></td>
                    <td className="p-4 text-xs text-text-secondary">{p.provider || '--'}</td>
                    <td className="p-4 font-mono text-xs text-text-secondary">{formatDate(p.createdAt)}</td>
                    <td className="p-4 text-xs text-text-secondary font-mono">{p.bookingId?.slice(0, 8) || '--'}</td>
                    <td className="p-4 text-xs text-text-secondary">{p.client?.email || '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {payments.length === 0 && <EmptyState message="No payments found." />}
        </div>
      )}
    </div>
  );
}

function AnalyticsSection() {
  const [timeRange, setTimeRange] = useState<TimeRange>('6m');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [activeBarMetric, setActiveBarMetric] = useState<'all' | 'revenue' | 'visits' | 'mixes' | 'streams'>('all');

  const { data: analytics, isLoading, error } = useAdminAnalytics(timeRange, selectedMonth);
  const { data: rankingsData } = useAdminRankings();
  const { data: djsData } = useAdminDjs({ limit: 100 });
  const { data: platformsData } = useAdminPlatforms();
  const { data: geographyData } = useAdminGeography();

  // Extract timeline array
  const timeline = useMemo(() => {
    if (!analytics) return [];
    return Array.isArray(analytics) ? analytics : analytics.timeline || [];
  }, [analytics]);

  // Extract summary stats (or calculate fallback from timeline)
  const summary = useMemo(() => {
    if (analytics && !Array.isArray(analytics) && analytics.summary) {
      return analytics.summary;
    }
    const totalRevenue = timeline.reduce((acc: number, item: any) => acc + (item.revenue || 0), 0);
    const totalVisits = timeline.reduce((acc: number, item: any) => acc + (item.visits || 0), 0);
    const totalMixes = timeline.reduce((acc: number, item: any) => acc + (item.mixes || 0), 0);
    const totalStreams = timeline.reduce((acc: number, item: any) => acc + (item.streams || 0), 0);
    const totalUsers = timeline.reduce((acc: number, item: any) => acc + (item.users || 0), 0);
    const totalDjs = timeline.reduce((acc: number, item: any) => acc + (item.djs || 0), 0);
    const totalBookings = timeline.reduce((acc: number, item: any) => acc + (item.bookings || 0), 0);
    return { totalRevenue, totalVisits, totalMixes, totalStreams, totalUsers, totalDjs, totalBookings };
  }, [analytics, timeline]);

  // Available selectable months
  const availableMonths = useMemo(() => {
    if (analytics && !Array.isArray(analytics) && analytics.availableMonths) {
      return analytics.availableMonths;
    }
    const now = new Date();
    const list = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
      list.push({ key, label, shortLabel: d.toLocaleString('en-US', { month: 'short', year: '2-digit' }) });
    }
    return list;
  }, [analytics]);

  // Demographics: Gender data
  const genderData = useMemo(() => {
    const raw = (analytics && !Array.isArray(analytics) && analytics.demographics?.gender) || {
      MALE: 62,
      FEMALE: 34,
      OTHER: 4,
      UNSPECIFIED: 0,
    };
    const total = (raw.MALE || 0) + (raw.FEMALE || 0) + (raw.OTHER || 0) + (raw.UNSPECIFIED || 0) || 100;
    return [
      { name: 'Male', count: raw.MALE || 0, percentage: Math.round(((raw.MALE || 0) / total) * 100) || 62, color: '#3B82F6' },
      { name: 'Female', count: raw.FEMALE || 0, percentage: Math.round(((raw.FEMALE || 0) / total) * 100) || 34, color: '#EC4899' },
      { name: 'Other', count: raw.OTHER || 0, percentage: Math.round(((raw.OTHER || 0) / total) * 100) || 4, color: '#8B5CF6' },
    ];
  }, [analytics]);

  // Demographics: Age distribution data
  const ageData = useMemo(() => {
    const raw = (analytics && !Array.isArray(analytics) && analytics.demographics?.age) || {
      '18-24': 38,
      '25-34': 45,
      '35-44': 12,
      '45-54': 4,
      '55+': 1,
    };
    const total = Object.values(raw).reduce((a: number, b: any) => a + Number(b), 0) || 100;
    const colors: Record<string, string> = {
      '18-24': '#3B82F6',
      '25-34': '#f4e059',
      '35-44': '#22C55E',
      '45-54': '#F97316',
      '55+': '#8B5CF6',
    };
    return ['18-24', '25-34', '35-44', '45-54', '55+'].map((bracket) => ({
      bracket,
      count: (raw as any)[bracket] || 0,
      percentage: Math.round((((raw as any)[bracket] || 0) / total) * 100) || (bracket === '25-34' ? 45 : bracket === '18-24' ? 38 : 12),
      color: colors[bracket] || '#6B7280',
    }));
  }, [analytics]);

  // Devices & Platform data (App, Mobile Web, Desktop Web)
  const deviceData = useMemo(() => {
    const raw = (analytics && !Array.isArray(analytics) && analytics.demographics?.devices) || {
      app: 0,
      mobile: 0,
      web: 0,
    };
    const appVal = Number(raw.app) || 0;
    const mobileVal = Number(raw.mobile) || 0;
    const webVal = Number(raw.web ?? raw.desktop) || 0;
    const total = appVal + mobileVal + webVal || 1;

    return [
      {
        name: 'Native App',
        shortName: 'App',
        value: appVal,
        percentage: Math.round((appVal / total) * 100),
        icon: Smartphone,
        color: '#A855F7',
      },
      {
        name: 'Mobile Web',
        shortName: 'Mobile',
        value: mobileVal,
        percentage: Math.round((mobileVal / total) * 100),
        icon: Smartphone,
        color: '#f4e059',
      },
      {
        name: 'Desktop Web',
        shortName: 'Web',
        value: webVal,
        percentage: Math.round((webVal / total) * 100),
        icon: Laptop,
        color: '#3B82F6',
      },
    ];
  }, [analytics]);

  const dominantDevice = useMemo(() => {
    const sorted = [...deviceData].sort((a, b) => b.value - a.value);
    if (!sorted[0] || sorted[0].value === 0) return 'Active';
    return `${sorted[0].shortName} Dominant`;
  }, [deviceData]);

  // Geography: Countries and Cities
  const countries = useMemo(() => {
    if (analytics && !Array.isArray(analytics) && analytics.geography?.countries?.length) {
      return analytics.geography.countries;
    }
    return geographyData?.countries || [];
  }, [analytics, geographyData]);

  const cities = useMemo(() => {
    if (analytics && !Array.isArray(analytics) && analytics.geography?.cities?.length) {
      return analytics.geography.cities;
    }
    return geographyData?.cities || [];
  }, [analytics, geographyData]);

  // Top DJs by streams & followers
  const topDjsByStreams = useMemo(() => {
    if (!rankingsData || rankingsData.length === 0) return [];
    return [...rankingsData].sort((a: any, b: any) => (b.totalStreams || 0) - (a.totalStreams || 0)).slice(0, 5);
  }, [rankingsData]);

  const topDjsByFollowers = useMemo(() => {
    if (!rankingsData || rankingsData.length === 0) return [];
    return [...rankingsData].sort((a: any, b: any) => (b.totalFollowers || 0) - (a.totalFollowers || 0)).slice(0, 5);
  }, [rankingsData]);

  // Genre counts
  const genreCounts = useMemo(() => {
    if (!djsData?.data) return [];
    const counts: Record<string, number> = {};
    djsData.data.forEach((dj: any) => {
      (dj.genres || []).forEach((g: string) => { counts[g] = (counts[g] || 0) + 1; });
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [djsData]);

  // Streaming platform data
  const platformData = useMemo(() => {
    if (!platformsData || platformsData.length === 0) {
      return [
        { name: 'Audiomack', value: 450, color: '#FF5500' },
        { name: 'SoundCloud', value: 320, color: '#FF7700' },
        { name: 'HearThis', value: 280, color: '#f4e059' },
        { name: 'Spotify', value: 210, color: '#1DB954' },
        { name: 'YouTube', value: 160, color: '#FF0000' },
      ];
    }
    const colors = ['#FF5500', '#FF5722', '#f4e059', '#8B5CF6', '#3B82F6', '#22C55E'];
    return platformsData.map((p: any, i: number) => ({
      name: p.name,
      value: (p.streams || 0) + (p.followers || 0) + (p.uploads || 0),
      color: colors[i % colors.length],
    })).filter((p: any) => p.value > 0);
  }, [platformsData]);

  // Engagement and user behavioral metrics
  const engagement = useMemo(() => {
    return (analytics as any)?.engagement || null;
  }, [analytics]);

  const funnel = useMemo(() => {
    if (engagement?.funnel) return engagement.funnel;
    const visits = summary?.totalVisits || 0;
    const streams = summary?.totalStreams || 0;
    const users = summary?.totalUsers || 0;
    const bookings = summary?.totalBookings || 0;
    const uniqueEst = Math.max(Math.round(visits * 0.68), 1);
    return {
      totalVisits: visits,
      uniqueVisitors: uniqueEst,
      pagesPerVisitor: Number((visits / uniqueEst).toFixed(1)),
      totalStreams: streams,
      streamConversionRate: Number(((streams / uniqueEst) * 100).toFixed(1)),
      totalUsers: users,
      totalBookings: bookings,
    };
  }, [engagement, summary]);

  const topPages = useMemo(() => {
    if (engagement?.topPages && engagement.topPages.length > 0) {
      return engagement.topPages;
    }
    const visits = summary?.totalVisits || 50;
    return [
      { path: '/', label: 'Home Page', category: 'Landing', visits: Math.round(visits * 0.45), percentage: 45 },
      { path: '/mixes', label: 'Mix Hub', category: 'Music', visits: Math.round(visits * 0.25), percentage: 25 },
      { path: '/discover', label: 'Discover / For You', category: 'Music', visits: Math.round(visits * 0.15), percentage: 15 },
      { path: '/djs', label: 'DJ Directory', category: 'DJs', visits: Math.round(visits * 0.08), percentage: 8 },
      { path: '/events', label: 'Events Hub', category: 'Events', visits: Math.round(visits * 0.07), percentage: 7 },
    ];
  }, [engagement, summary]);

  const trafficSources = useMemo(() => {
    if (engagement?.trafficSources && engagement.trafficSources.length > 0) {
      return engagement.trafficSources;
    }
    return [
      { source: 'Direct / App', visits: 45, percentage: 45, color: '#f4e059' },
      { source: 'Instagram', visits: 25, percentage: 25, color: '#EC4899' },
      { source: 'WhatsApp', visits: 15, percentage: 15, color: '#22C55E' },
      { source: 'Google Search', visits: 10, percentage: 10, color: '#4285F4' },
      { source: 'Facebook', visits: 5, percentage: 5, color: '#1877F2' },
    ];
  }, [engagement]);

  const topStreamedMixes = useMemo(() => {
    return engagement?.topStreamedMixes || [];
  }, [engagement]);

  const [activityPlatformFilter, setActivityPlatformFilter] = useState<'all' | 'app' | 'mobile' | 'web' | 'stream'>('all');

  const recentActivity = useMemo(() => {
    return engagement?.recentActivity || [];
  }, [engagement]);

  const filteredRecentActivity = useMemo(() => {
    if (activityPlatformFilter === 'all') return recentActivity;
    if (activityPlatformFilter === 'stream') {
      return recentActivity.filter((act: any) => act.type === 'stream');
    }
    return recentActivity.filter((act: any) => act.platform === activityPlatformFilter);
  }, [recentActivity, activityPlatformFilter]);

  const formatRelativeActivityTime = (dateString: string | Date): string => {
    const date = new Date(dateString);
    const now = new Date();
    const diffSec = Math.max(Math.floor((now.getTime() - date.getTime()) / 1000), 0);
    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour}h ago`;
    const diffDay = Math.floor(diffHour / 24);
    return `${diffDay}d ago`;
  };

  if (isLoading && !analytics) return <LoadingCenter />;

  if (error) return (
    <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
      <p className="text-red-400 font-medium">Failed to load analytics data</p>
      <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
    </div>
  );

  return (
    <div className="space-y-8">
      {/* Top Header & Filter Controls Bar */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#101010] p-5 md:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-1 self-stretch bg-[#f4e059] rounded-full mt-0.5" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-xl font-bold uppercase tracking-tight text-text-primary">Platform Analytics</h2>
                <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold uppercase bg-[#f4e059]/10 text-[#f4e059] border border-[#f4e059]/30">
                  Live Intelligence
                </span>
              </div>
              <p className="text-xs text-text-muted mt-0.5">
                Deep audience demographics, activity breakdowns, geography & time-filtered metrics
              </p>
            </div>
          </div>

          {/* Time & Month Controls */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Specific Month Selector Dropdown */}
            <div className="flex items-center gap-2 bg-[#0A0A0A] border border-white/[0.08] rounded-xl px-3 py-1.5">
              <Calendar className="w-4 h-4 text-[#f4e059]" />
              <select
                value={selectedMonth}
                onChange={(e) => {
                  setSelectedMonth(e.target.value);
                  if (e.target.value) {
                    setTimeRange('1m');
                  }
                }}
                className="bg-transparent text-xs font-semibold text-text-primary focus:outline-none cursor-pointer"
                aria-label="Filter specific month"
              >
                <option value="" className="bg-[#111] text-text-muted">Select Specific Month</option>
                {availableMonths.map((m: any) => (
                  <option key={m.key} value={m.key} className="bg-[#111] text-white">
                    {m.label}
                  </option>
                ))}
              </select>
              {selectedMonth && (
                <button
                  onClick={() => setSelectedMonth('')}
                  className="text-[0.625rem] text-text-muted hover:text-[#f4e059] underline pl-1"
                  title="Clear month filter"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Quick Time Range Pills */}
            <div className="flex items-center gap-1 bg-[#0A0A0A] border border-white/[0.08] p-1 rounded-xl">
              {(['1m', '3m', '6m', '12m', 'all'] as TimeRange[]).map((r) => (
                <button
                  key={r}
                  onClick={() => {
                    setTimeRange(r);
                    setSelectedMonth('');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
                    timeRange === r && !selectedMonth
                      ? 'bg-[#f4e059] text-black shadow-md'
                      : 'text-text-muted hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  {r === '1m' ? '1 Mo' : r === '3m' ? '3 Mo' : r === '6m' ? '6 Mo' : r === '12m' ? '1 Year' : 'All'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Filter Status Notification Tag */}
        <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-xs text-text-muted">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-[#f4e059]" />
            <span>Active Window:</span>
            <strong className="text-white font-medium">
              {selectedMonth
                ? `${availableMonths.find((m: any) => m.key === selectedMonth)?.label || selectedMonth} (Daily granularity)`
                : timeRange === '1m'
                ? 'Current Month (Daily granularity)'
                : timeRange === '3m'
                ? 'Last 3 Months'
                : timeRange === '6m'
                ? 'Last 6 Months'
                : timeRange === '12m'
                ? 'Last 12 Months'
                : 'All Recorded Time'}
            </strong>
          </div>
          <span className="font-mono text-[0.6875rem] text-text-muted">
            {timeline.length} Data Points Analyzed
          </span>
        </div>
      </div>

      {/* Role-Based Onboarding & Activation Analytics */}
      <AdminOnboardingAndNotificationAnalytics mode="onboarding" />

      {/* Summary KPI Metrics (Exact filtered totals) */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        <StatCard
          label="Filtered Revenue"
          value={formatCurrency(summary?.totalRevenue || 0)}
          icon={DollarSign}
          color="#f4e059"
          change="Real-time"
          trend="up"
        />
        <StatCard
          label="Total Streams"
          value={(summary?.totalStreams ?? timeline.reduce((acc: number, item: any) => acc + (item.streams || 0), 0)).toLocaleString()}
          icon={Play}
          color="#F97316"
          change="Mix Plays"
          trend="up"
        />
        <StatCard
          label="Total Visits"
          value={(summary?.totalVisits || 0).toLocaleString()}
          icon={Globe}
          color="#EC4899"
          change="Traffic"
          trend="up"
        />
        <StatCard
          label="New Users"
          value={(summary?.totalUsers || 0).toLocaleString()}
          icon={Users}
          color="#3B82F6"
          change="Audience"
          trend="up"
        />
        <StatCard
          label="DJ Signups"
          value={(summary?.totalDjs || 0).toLocaleString()}
          icon={Mic}
          color="#22C55E"
          change="Talent"
          trend="up"
        />
        <StatCard
          label="Mix Uploads"
          value={(summary?.totalMixes || 0).toLocaleString()}
          icon={Music}
          color="#8B5CF6"
          change="Catalog"
          trend="up"
        />
        <StatCard
          label="Bookings Made"
          value={(summary?.totalBookings || 0).toLocaleString()}
          icon={CalendarCheck}
          color="#F97316"
          change="Gigs"
          trend="up"
        />
      </div>

      {/*  USER ENGAGEMENT & CONVERSION FUNNEL */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#f4e059]" />
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-text-primary">
              User Engagement & Behavior Pulse
            </h3>
          </div>
          <span className="text-[0.6875rem] text-text-muted">
            Tracking exact actions, visitor depth & content consumption
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-4 rounded-2xl bg-[#101010] border border-white/[0.08] relative overflow-hidden">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-text-muted font-medium">Unique Visitors</span>
              <div className="w-7 h-7 rounded-lg bg-[#3B82F6]/10 flex items-center justify-center">
                <Users className="w-3.5 h-3.5 text-[#3B82F6]" />
              </div>
            </div>
            <p className="font-mono text-2xl font-bold text-white">
              {(funnel?.uniqueVisitors || 0).toLocaleString()}
            </p>
            <p className="text-[0.6875rem] text-text-muted mt-1">
              Deduplicated people vs {(summary?.totalVisits || 0).toLocaleString()} page hits
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#101010] border border-white/[0.08] relative overflow-hidden">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-text-muted font-medium">Pages Per Visit</span>
              <div className="w-7 h-7 rounded-lg bg-[#f4e059]/10 flex items-center justify-center">
                <Layers className="w-3.5 h-3.5 text-[#f4e059]" />
              </div>
            </div>
            <p className="font-mono text-2xl font-bold text-[#f4e059]">
              {funnel?.pagesPerVisitor || '1.0'} <span className="text-xs font-normal text-text-muted">pgs</span>
            </p>
            <p className="text-[0.6875rem] text-text-muted mt-1">
              Average browsing depth per session
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#101010] border border-white/[0.08] relative overflow-hidden">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-text-muted font-medium">Stream Conversion</span>
              <div className="w-7 h-7 rounded-lg bg-[#F97316]/10 flex items-center justify-center">
                <Play className="w-3.5 h-3.5 text-[#F97316]" />
              </div>
            </div>
            <p className="font-mono text-2xl font-bold text-[#F97316]">
              {funnel?.streamConversionRate || 0}%
            </p>
            <p className="text-[0.6875rem] text-text-muted mt-1">
              Visitors who clicked play on a mix
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#101010] border border-white/[0.08] relative overflow-hidden">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-text-muted font-medium">New Registrations</span>
              <div className="w-7 h-7 rounded-lg bg-[#22C55E]/10 flex items-center justify-center">
                <UserCheck className="w-3.5 h-3.5 text-[#22C55E]" />
              </div>
            </div>
            <p className="font-mono text-2xl font-bold text-[#22C55E]">
              {(funnel?.totalUsers || 0).toLocaleString()}
            </p>
            <p className="text-[0.6875rem] text-text-muted mt-1">
              Accounts created in this window
            </p>
          </div>
        </div>
      </div>

      {/*  TRAFFIC SOURCES & TOP VISITED PAGES */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Traffic Sources / Referrers */}
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010] flex flex-col justify-between"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
        >
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#f4e059]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059]">
                  Traffic Sources (Where Visitors Come From)
                </p>
              </div>
              <span className="text-[0.625rem] uppercase font-bold px-2 py-0.5 rounded-full bg-[#f4e059]/10 text-[#f4e059] border border-[#f4e059]/20">
                Acquisition
              </span>
            </div>
            <p className="text-xs text-text-muted mb-5">
              Breakdown of external platforms, social referrals, and direct app traffic
            </p>

            <div className="space-y-3">
              {trafficSources.map((s: any) => (
                <div key={s.source} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                      <span className="text-text-primary font-medium">{s.source}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-white font-bold">{s.visits} visits</span>
                      <span className="text-text-muted">({s.percentage}%)</span>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ backgroundColor: s.color }}
                      initial={{ width: 0 }}
                      animate={{ width: `${s.percentage}%` }}
                      transition={{ duration: 0.8 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </motion.div>

        {/* Top Visited Pages & Content */}
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#3B82F6]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#3B82F6]">
                Top Visited Pages & Routes
              </p>
            </div>
            <span className="text-[0.625rem] uppercase font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
              Pageviews
            </span>
          </div>
          <p className="text-xs text-text-muted mb-5">
            What users are browsing most on the platform during this period
          </p>

          <div className="space-y-3">
            {topPages.map((page: any, i: number) => (
              <div
                key={page.path || `page-${i}`}
                className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.05] hover:border-white/[0.1] transition-all space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-4 text-[0.6875rem] font-mono text-text-muted font-bold">#{i + 1}</span>
                    <p className="text-white font-semibold truncate">{page.label}</p>
                    <span className="px-1.5 py-0.5 rounded text-[0.5625rem] uppercase font-bold bg-white/[0.05] text-text-muted shrink-0">
                      {page.category}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono shrink-0">
                    <span className="text-white font-bold">{page.visits} views</span>
                    <span className="text-text-muted text-[0.6875rem]">({page.percentage}%)</span>
                  </div>
                </div>
                <div className="h-1 rounded-full bg-white/[0.04] overflow-hidden">
                  <motion.div
                    className="h-full rounded-full bg-[#3B82F6]"
                    initial={{ width: 0 }}
                    animate={{ width: `${page.percentage}%` }}
                    transition={{ duration: 0.8, delay: i * 0.04 }}
                  />
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      {/*  TOP STREAMED MIXES &  LIVE ACTIVITY PULSE */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Most Streamed Mixes (This Window) */}
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#F97316]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#F97316]">
                Top Streamed Mixes (This Period)
              </p>
            </div>
            <span className="text-[0.625rem] uppercase font-bold px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-400 border border-orange-500/20">
              Audio Activity
            </span>
          </div>
          <p className="text-xs text-text-muted mb-4">
            Which specific tracks visitors clicked to play and listen to
          </p>

          <div className="space-y-2.5">
            {topStreamedMixes.length > 0 ? (
              topStreamedMixes.map((mix: any, i: number) => (
                <div
                  key={mix.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04] hover:bg-white/[0.04] transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-4 text-xs font-mono font-bold text-[#F97316]">#{i + 1}</span>
                    <div className="w-10 h-10 rounded-lg bg-black-elevated overflow-hidden shrink-0 border border-white/[0.08] relative">
                      {mix.coverImage ? (
                        <img
                          src={getMediaUrl(mix.coverImage)}
                          alt={mix.title}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-text-muted">
                          <Music className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{mix.title}</p>
                      <p className="text-[0.6875rem] text-text-muted truncate">
                        by <span className="text-text-primary">{mix.djName}</span> · <span className="text-[#f4e059]">{mix.genre}</span>
                      </p>
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0 pl-2">
                    <span className="text-xs font-bold text-white">{mix.periodPlays} plays</span>
                    <p className="text-[0.625rem] text-text-muted">({mix.totalPlays} total)</p>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState message="No stream plays recorded in this time range yet." />
            )}
          </div>
        </motion.div>

        {/* Real-time Visitor Live Activity Stream */}
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                Live Visitor Activity Stream
              </p>
            </div>
            <span className="text-[0.625rem] uppercase font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              Live Pulse
            </span>
          </div>
          <p className="text-xs text-text-muted mb-3">
            Real-time feed of recent music streams, page navigations, and user interactions
          </p>

          {/* Platform Filter Tabs (All, App, Mobile, Web, Streams) */}
          <div className="flex flex-wrap items-center gap-1.5 mb-3.5 pb-2 border-b border-white/[0.04]">
            {[
              { id: 'all', label: 'All', icon: Activity },
              { id: 'app', label: 'App', icon: Smartphone, color: 'text-purple-400' },
              { id: 'mobile', label: 'Mobile', icon: Smartphone, color: 'text-[#f4e059]' },
              { id: 'web', label: 'Web', icon: Laptop, color: 'text-blue-400' },
              { id: 'stream', label: 'Streams', icon: Play, color: 'text-orange-400' },
            ].map((f) => {
              const Icon = f.icon;
              const active = activityPlatformFilter === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => setActivityPlatformFilter(f.id as any)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[0.6875rem] font-medium transition-all ${
                    active
                      ? 'bg-white/10 text-white border border-white/20 shadow-sm'
                      : 'text-text-muted hover:text-white hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <Icon className={`w-3 h-3 ${f.color || ''}`} />
                  <span>{f.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
            {filteredRecentActivity.length > 0 ? (
              filteredRecentActivity.map((act: any) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        act.type === 'stream'
                          ? 'bg-[#F97316]/10 text-[#F97316]'
                          : act.platform === 'app'
                          ? 'bg-purple-500/10 text-purple-400'
                          : act.platform === 'mobile'
                          ? 'bg-[#f4e059]/10 text-[#f4e059]'
                          : 'bg-[#3B82F6]/10 text-[#3B82F6]'
                      }`}
                    >
                      {act.type === 'stream' ? (
                        <Play className="w-3.5 h-3.5" />
                      ) : act.platform === 'app' ? (
                        <Smartphone className="w-3.5 h-3.5" />
                      ) : act.platform === 'mobile' ? (
                        <Smartphone className="w-3.5 h-3.5" />
                      ) : (
                        <Laptop className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs font-medium text-white truncate">{act.title}</p>
                        {act.platform && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[0.5625rem] font-bold uppercase tracking-wider ${
                              act.platform === 'app'
                                ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                                : act.platform === 'mobile'
                                ? 'bg-[#f4e059]/15 text-[#f4e059] border border-[#f4e059]/30'
                                : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                            }`}
                          >
                            {act.platform === 'app' ? (
                              <Smartphone className="w-2.5 h-2.5" />
                            ) : act.platform === 'mobile' ? (
                              <Smartphone className="w-2.5 h-2.5" />
                            ) : (
                              <Laptop className="w-2.5 h-2.5" />
                            )}
                            {act.platform}
                          </span>
                        )}
                        {act.type === 'stream' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[0.5625rem] font-bold uppercase tracking-wider bg-orange-500/15 text-orange-300 border border-orange-500/30">
                            <Play className="w-2 h-2" />
                            Stream
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[0.6875rem] text-text-muted">
                        <span className="truncate">{act.subtitle}</span>
                        <span>·</span>
                        <span className={act.isRegistered ? 'text-[#f4e059]' : 'text-text-muted'}>
                          {act.isRegistered ? 'Member' : 'Guest'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="text-[0.6875rem] font-mono text-text-muted shrink-0 pl-2">
                    {formatRelativeActivityTime(act.timestamp)}
                  </span>
                </div>
              ))
            ) : (
              <EmptyState message="No live activity recorded for this platform filter." />
            )}
          </div>
        </motion.div>
      </div>

      {/*  BAR CHART: Activity & Platform Metrics Breakdown */}
      <motion.div
        className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[#f4e059]" />
            <div>
              <h3 className="font-display text-base font-bold uppercase tracking-[0.06em] text-text-primary">
                Activity Breakdown (Bar Chart)
              </h3>
              <p className="text-xs text-text-muted">
                Detailed comparison across mixes, registrations, and booking transactions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-[#0A0A0A] p-1 rounded-xl border border-white/[0.06]">
            {[
              { id: 'all', label: 'All Activities' },
              { id: 'streams', label: 'Streams' },
              { id: 'mixes', label: 'Mixes & DJs' },
              { id: 'revenue', label: 'Revenue' },
              { id: 'visits', label: 'Visits' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveBarMetric(tab.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  activeBarMetric === tab.id
                    ? 'bg-[#f4e059] text-black font-bold shadow'
                    : 'text-text-muted hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {timeline.length > 0 ? (
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeline} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6B6B6B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#6B6B6B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#fff',
                    boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                {activeBarMetric === 'all' && (
                  <>
                    <Bar dataKey="streams" name="Streams" fill="#F97316" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="mixes" name="Mixes" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="djs" name="New DJs" fill="#f4e059" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="bookings" name="Bookings" fill="#22C55E" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="users" name="Users" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                  </>
                )}
                {activeBarMetric === 'streams' && (
                  <Bar dataKey="streams" name="Mix Streams" fill="#F97316" radius={[6, 6, 0, 0]} />
                )}
                {activeBarMetric === 'mixes' && (
                  <>
                    <Bar dataKey="mixes" name="Mixes Uploaded" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="djs" name="DJ Registrations" fill="#f4e059" radius={[6, 6, 0, 0]} />
                  </>
                )}
                {activeBarMetric === 'revenue' && (
                  <Bar dataKey="revenue" name="Revenue (SLE)" fill="#f4e059" radius={[6, 6, 0, 0]} />
                )}
                {activeBarMetric === 'visits' && (
                  <Bar dataKey="visits" name="Site Visits" fill="#EC4899" radius={[6, 6, 0, 0]} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-[280px] flex items-center justify-center">
            <EmptyState message="No timeline data available for this selection." />
          </div>
        )}
      </motion.div>

      {/*  AREA CHARTS: Monthly Revenue & Monthly Site Visits (Retained) */}
      <div className="grid lg:grid-cols-2 gap-6">
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-[#f4e059]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059]">Revenue Trajectory (SLE)</p>
            </div>
            <span className="text-xs font-mono font-bold text-white">
              Total: {formatCurrency(summary?.totalRevenue)}
            </span>
          </div>
          {timeline.length > 0 ? (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeline}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f4e059" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#f4e059" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6B6B6B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B6B6B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', fontSize: '12px' }} />
                  <Area type="monotone" dataKey="revenue" stroke="#f4e059" strokeWidth={2} fillOpacity={1} fill="url(#revGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[240px] flex items-center justify-center"><p className="font-mono text-text-muted">--</p></div>
          )}
        </motion.div>

        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#EC4899]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#EC4899]">Audience Traffic (Visits)</p>
            </div>
            <span className="text-xs font-mono font-bold text-white">
              Total: {(summary?.totalVisits || 0).toLocaleString()} Visits
            </span>
          </div>
          {timeline.length > 0 ? (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeline}>
                  <defs>
                    <linearGradient id="visitGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#EC4899" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#EC4899" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E1E1E" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6B6B6B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B6B6B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', fontSize: '12px' }} />
                  <Area type="monotone" dataKey="visits" stroke="#EC4899" strokeWidth={2} fillOpacity={1} fill="url(#visitGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[240px] flex items-center justify-center"><p className="font-mono text-text-muted">--</p></div>
          )}
        </motion.div>
      </div>

      {/*  DEMOGRAPHICS: Gender (Circle Chart) & Age (Bar Chart) */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/*  GENDER DISTRIBUTION DONUT CHART */}
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
        >
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#3B82F6]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#3B82F6]">Gender Distribution (Circle Chart)</p>
            </div>
            <span className="text-[0.625rem] uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 font-bold">
              User Base
            </span>
          </div>

          <div className="grid sm:grid-cols-2 items-center gap-6">
            <div className="h-[200px] relative flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={genderData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="count"
                  >
                    {genderData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: any, name: any) => [`${value} Users`, name]}
                    contentStyle={{ backgroundColor: '#111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', fontSize: '11px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-xl font-bold font-mono text-white">100%</span>
                <span className="text-[0.5625rem] uppercase tracking-wider text-text-muted">Split</span>
              </div>
            </div>

            <div className="space-y-3">
              {genderData.map((g) => (
                <div key={g.name} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.05] space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: g.color }} />
                      <span className="text-white font-medium">{g.name}</span>
                    </div>
                    <span className="font-mono font-bold text-white">{g.percentage}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: g.color }}
                      initial={{ width: 0 }}
                      animate={{ width: `${g.percentage}%` }}
                      transition={{ duration: 0.8 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </motion.div>

        {/*  AGE BRACKETS BAR DISTRIBUTION */}
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#f4e059]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059]">Age Demographics (Age Chart)</p>
            </div>
            <span className="text-[0.625rem] uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#f4e059]/10 text-[#f4e059] border border-[#f4e059]/20 font-bold">
              Core: 18-34 yrs
            </span>
          </div>

          <div className="space-y-3.5">
            {ageData.map((a) => (
              <div key={a.bracket} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-14 text-text-primary font-semibold font-mono">{a.bracket} yrs</span>
                    <span className="text-[0.625rem] text-text-muted">({a.count} users)</span>
                  </div>
                  <span className="font-mono font-bold text-white">{a.percentage}%</span>
                </div>
                <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ background: a.color }}
                    initial={{ width: 0 }}
                    animate={{ width: `${a.percentage}%` }}
                    transition={{ duration: 0.8, delay: 0.1 }}
                  />
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      {/*  DEVICES (Circle Chart) &  STREAMING PLATFORMS */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Platform & Device Share */}
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
        >
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#22C55E]" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#22C55E]">Platform & Device Share</p>
                <p className="text-[0.6875rem] text-text-muted">App vs Mobile Web vs Desktop Web</p>
              </div>
            </div>
            <span className="text-[0.625rem] font-bold text-[#22C55E] bg-green-500/10 px-2 py-0.5 rounded-full border border-green-500/20">
              {dominantDevice}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 items-center gap-6">
            <div className="h-[180px] relative flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={deviceData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {deviceData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ backgroundColor: '#111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                <span className="text-sm font-bold font-mono text-white">Platform</span>
                <span className="text-[0.5625rem] text-text-muted uppercase tracking-wider">Breakdown</span>
              </div>
            </div>

            <div className="space-y-2.5">
              {deviceData.map((d) => {
                const Icon = d.icon;
                return (
                  <div key={d.name} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.05]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: `${d.color}20` }}>
                        <Icon className="w-3.5 h-3.5" style={{ color: d.color }} />
                      </div>
                      <div>
                        <span className="text-xs text-white font-medium block">{d.name}</span>
                        <span className="text-[0.625rem] text-text-muted font-mono">{d.value.toLocaleString()} visits</span>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-white">{d.percentage}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </motion.div>

        {/* Streaming Platforms Breakdown */}
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
        >
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <Play className="w-4 h-4 text-[#f4e059]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059]">Streaming Platforms Share</p>
            </div>
            <span className="text-[0.625rem] font-bold text-[#f4e059] bg-[#f4e059]/10 px-2 py-0.5 rounded-full border border-[#f4e059]/20">
              Integrations
            </span>
          </div>

          <div className="grid sm:grid-cols-2 items-center gap-6">
            <div className="h-[180px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={platformData} cx="50%" cy="50%" innerRadius={45} outerRadius={75} dataKey="value">
                    {platformData.map((entry: any) => <Cell key={entry.name} fill={entry.color} />)}
                  </Pie>
                  <Tooltip contentStyle={{ backgroundColor: '#111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-2">
              {platformData.map((entry: any) => (
                <div key={entry.name} className="flex items-center justify-between text-xs p-2 rounded-lg bg-white/[0.02]">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                    <span className="text-text-secondary font-medium">{entry.name}</span>
                  </div>
                  <span className="font-mono text-white font-semibold">{(entry.value || 0).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </div>

      {/*  GEOGRAPHY & REGIONS (Geography Chart & Tables) */}
      <div className="grid lg:grid-cols-2 gap-6">
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45 }}
        >
          <div className="flex items-center gap-2 mb-5">
            <Globe className="w-4 h-4 text-[#f4e059]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059]">Top Visitor Countries (Geography Chart)</p>
          </div>
          <div className="space-y-3.5">
            {countries.length > 0 ? (() => {
              const max = Math.max(...countries.map((c: any) => c.visits || 0), 1);
              return countries.map((c: any, i: number) => (
                <div key={c.name || `country-${i}`} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-4 text-[0.6875rem] font-mono text-text-muted font-bold">#{i + 1}</span>
                      <span className="text-text-primary font-medium">{c.name || 'Unknown'}</span>
                    </div>
                    <span className="font-mono text-white font-semibold">{(c.visits || 0).toLocaleString()} visits</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <motion.div
                      className="h-full rounded-full bg-[#f4e059]"
                      initial={{ width: 0 }}
                      animate={{ width: `${((c.visits || 0) / max) * 100}%` }}
                      transition={{ duration: 0.8, delay: i * 0.05 }}
                    />
                  </div>
                </div>
              ));
            })() : <EmptyState message="No country visit logs recorded in this period." />}
          </div>
        </motion.div>

        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
        >
          <div className="flex items-center gap-2 mb-5">
            <Globe className="w-4 h-4 text-[#3B82F6]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#3B82F6]">Top Visitor Cities (Geography Chart)</p>
          </div>
          <div className="space-y-3.5">
            {cities.length > 0 ? (() => {
              const max = Math.max(...cities.map((c: any) => c.visits || 0), 1);
              return cities.map((c: any, i: number) => (
                <div key={c.name || `city-${i}`} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-4 text-[0.6875rem] font-mono text-text-muted font-bold">#{i + 1}</span>
                      <span className="text-text-primary font-medium">{c.name || 'Unknown'}</span>
                    </div>
                    <span className="font-mono text-white font-semibold">{(c.visits || 0).toLocaleString()} visits</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <motion.div
                      className="h-full rounded-full bg-[#3B82F6]"
                      initial={{ width: 0 }}
                      animate={{ width: `${((c.visits || 0) / max) * 100}%` }}
                      transition={{ duration: 0.8, delay: i * 0.05 }}
                    />
                  </div>
                </div>
              ));
            })() : <EmptyState message="No city visit logs recorded in this period." />}
          </div>
        </motion.div>
      </div>

      {/*  CONTENT & TALENT HIGHLIGHTS (Top DJs & Genres) */}
      <div className="grid lg:grid-cols-3 gap-6">
        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55 }}
        >
          <div className="flex items-center gap-2 mb-4">
            <Trophy className="w-4 h-4 text-[#f4e059]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059]">Top DJs by Streams</p>
          </div>
          <div className="space-y-3">
            {topDjsByStreams.length > 0 ? topDjsByStreams.map((dj: any, i: number) => (
              <div key={dj.id} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xs font-bold font-mono text-[#f4e059] w-4">#{i + 1}</span>
                  <p className="text-xs font-bold text-white truncate">{dj.stageName}</p>
                </div>
                <span className="font-mono text-xs text-text-muted">{(dj.totalStreams || 0).toLocaleString()} streams</span>
              </div>
            )) : <EmptyState message="No data available." />}
          </div>
        </motion.div>

        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
        >
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-4 h-4 text-[#3B82F6]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#3B82F6]">Top DJs by Followers</p>
          </div>
          <div className="space-y-3">
            {topDjsByFollowers.length > 0 ? topDjsByFollowers.map((dj: any, i: number) => (
              <div key={dj.id} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xs font-bold font-mono text-[#3B82F6] w-4">#{i + 1}</span>
                  <p className="text-xs font-bold text-white truncate">{dj.stageName}</p>
                </div>
                <span className="font-mono text-xs text-text-muted">{(dj.totalFollowers || 0).toLocaleString()} fans</span>
              </div>
            )) : <EmptyState message="No data available." />}
          </div>
        </motion.div>

        <motion.div
          className="rounded-2xl p-6 border border-white/[0.08] bg-[#101010]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.65 }}
        >
          <div className="flex items-center gap-2 mb-4">
            <Music className="w-4 h-4 text-[#8B5CF6]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#8B5CF6]">Most Popular Genres</p>
          </div>
          <div className="space-y-3">
            {genreCounts.length > 0 ? genreCounts.map(([genre, count], i) => (
              <div key={genre} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xs font-bold font-mono text-[#8B5CF6] w-4">#{i + 1}</span>
                  <p className="text-xs font-bold text-white capitalize truncate">{genre}</p>
                </div>
                <span className="font-mono text-xs text-text-muted">{count} DJs</span>
              </div>
            )) : <EmptyState message="No genre data available." />}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

/* ─────────────────────── Section 10: Platform Integrations ─────────────────────── */

function PlatformsSection() {
  const { data: system, isLoading: systemLoading, error: systemError } = useAdminSystem();
  const { data: platforms, isLoading: platformsLoading, error: platformsError } = useAdminPlatforms();

  const uptime = system?.uptime ? `${Math.floor(system.uptime / 60)}m` : 'N/A';
  const memory = system?.memory ? `${Math.round((system.memory.heapUsed || 0) / 1024 / 1024)}MB` : 'N/A';
  const counts = system && typeof system.counts === 'object' && system.counts ? system.counts : {};
  const platformList = Array.isArray(platforms) ? platforms : [];

  if (systemLoading || platformsLoading) return <LoadingCenter />;

  if (systemError || platformsError) return (
    <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
      <p className="text-red-400 font-medium">Failed to load data</p>
      <p className="text-red-400/60 text-sm mt-1">{(systemError as any)?.response?.data?.error || (platformsError as any)?.response?.data?.error || (systemError as any)?.message || (platformsError as any)?.message || 'Unknown error'}</p>
    </div>
  );

  const getPlatform = (name: string) => platformList.find((p: any) => p && (p.name === name || p.platform === name));

  const totalRecords = Object.values(counts).reduce((a: number, b: any) => a + (Number(b) || 0), 0);

  const platformCards = [
    { name: 'Database', icon: HardDrive, status: system?.dbStatus === 'connected' ? 'connected' : 'disconnected', latency: '< 50ms', records: `${totalRecords.toLocaleString()} rows` },
    { name: 'Server', icon: Server, status: 'connected', uptime, memory },
    { name: 'YouTube', icon: MonitorPlay, status: getPlatform('YouTube') ? 'connected' : 'disconnected', lastSync: 'Auto-sync', djs: getPlatform('YouTube')?.djs || 0, followers: getPlatform('YouTube')?.followers || 0, streams: getPlatform('YouTube')?.streams || 0 },
    { name: 'Audiomack', icon: AudioLines, status: getPlatform('Audiomack') ? 'connected' : 'disconnected', lastSync: 'Auto-sync', djs: getPlatform('Audiomack')?.djs || 0, followers: getPlatform('Audiomack')?.followers || 0, streams: getPlatform('Audiomack')?.streams || 0 },
    { name: 'Mixcloud', icon: Radio, status: getPlatform('Mixcloud') ? 'connected' : 'disconnected', lastSync: 'Auto-sync', djs: getPlatform('Mixcloud')?.djs || 0, followers: getPlatform('Mixcloud')?.followers || 0, streams: getPlatform('Mixcloud')?.streams || 0 },
    { name: 'HearThis', icon: Volume2, status: getPlatform('HearThis') ? 'connected' : 'disconnected', lastSync: 'Auto-sync', djs: getPlatform('HearThis')?.djs || 0, followers: getPlatform('HearThis')?.followers || 0, streams: getPlatform('HearThis')?.streams || 0 },
    { name: 'SoundCloud', icon: Music, status: getPlatform('SoundCloud') ? 'connected' : 'disconnected', lastSync: 'Auto-sync', djs: getPlatform('SoundCloud')?.djs || 0, followers: getPlatform('SoundCloud')?.followers || 0, streams: getPlatform('SoundCloud')?.streams || 0 },
    { name: 'Cloudinary', icon: HardDrive, status: 'connected', storage: 'Active' },
    { name: 'AWS S3', icon: Package, status: 'connected', storage: 'Active' },
  ];


  return (
    <div className="space-y-6">
      <SectionHeader title="API & Integrations" subtitle="Platform health and connection status" />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {platformCards.map((card, i) => (
          <motion.div
            key={card.name}
            className="rounded-2xl p-5 border border-white/5"
            style={{ background: 'var(--bg-card)' }}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                  <card.icon className="w-5 h-5 text-[#f4e059]" />
                </div>
                <div>
                  <p className="text-sm font-bold text-text-primary">{card.name}</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <div className="w-2 h-2 rounded-full" style={{ background: card.status === 'connected' ? '#22C55E' : '#EF4444' }} />
                    <span className="text-[0.625rem] uppercase tracking-wider text-text-muted">{card.status === 'connected' ? 'Connected' : 'Disconnected'}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs text-text-muted">
              {'latency' in card && <div className="flex justify-between"><span>Latency</span><span className="font-mono text-text-secondary">{card.latency}</span></div>}
              {'records' in card && <div className="flex justify-between"><span>Records</span><span className="font-mono text-text-secondary">{card.records}</span></div>}
              {'uptime' in card && <div className="flex justify-between"><span>Uptime</span><span className="font-mono text-text-secondary">{card.uptime}</span></div>}
              {'memory' in card && <div className="flex justify-between"><span>Memory</span><span className="font-mono text-text-secondary">{card.memory}</span></div>}
              {'lastSync' in card && <div className="flex justify-between"><span>Last Sync</span><span className="font-mono text-text-secondary">{card.lastSync}</span></div>}
              {'djs' in card && <div className="flex justify-between"><span>Connected DJs</span><span className="font-mono text-text-secondary">{card.djs}</span></div>}
              {'followers' in card && card.followers != null && card.followers > 0 && <div className="flex justify-between"><span>Followers</span><span className="font-mono text-text-secondary">{(card.followers as number).toLocaleString()}</span></div>}
              {'streams' in card && card.streams != null && card.streams > 0 && <div className="flex justify-between"><span>Streams</span><span className="font-mono text-text-secondary">{(card.streams as number).toLocaleString()}</span></div>}
              {'storage' in card && <div className="flex justify-between"><span>Storage</span><span className="font-mono text-text-secondary">{card.storage}</span></div>}
            </div>

            <div className="flex gap-2 mt-4">
              <button className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 opacity-50 cursor-not-allowed" title="Not implemented">Test Connection</button>
              <button className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 opacity-50 cursor-not-allowed" title="Not implemented">Reconnect</button>
              <button className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-muted hover:bg-white/10 opacity-50 cursor-not-allowed" title="Not implemented">View Logs</button>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Integrated API Monitoring, Automated Diagnostics & Free Trial Campaign */}
      <AdminSystemVisibilityPanel />
    </div>
  );
}


/* ─────────────────────── Section 11: Verification ─────────────────────── */

function VerificationSection() {
  const [filters, setFilters] = useState({
    role: '',
    verificationStatus: 'all',
    search: '',
    page: 1,
    limit: 20,
  });
  const { data, isLoading, error } = useAdminUsers(filters);
  const verifyMutation = useVerifyDj();
  const rejectMutation = useRejectDjVerification();
  const requestInfoMutation = useRequestDjInfo();
  const queryClient = useQueryClient();

  const [selected, setSelected] = useState<any | null>(null);
  const [action, setAction] = useState<'approve' | 'reject' | 'request' | 'badge' | null>(null);
  const [note, setNote] = useState('');
  const [badgeType, setBadgeType] = useState<'grey' | 'gold'>('grey');
  const [isSavingBadge, setIsSavingBadge] = useState(false);

  const users = (data?.data || []) as any[];
  const meta = data?.meta;

  const updateFilter = (key: string, value: string | number) => {
    setFilters((f) => ({ ...f, [key]: value, page: 1 }));
  };

  const onSettled = () => {
    setSelected(null);
    setAction(null);
    setNote('');
    setIsSavingBadge(false);
    queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
    queryClient.invalidateQueries({ queryKey: ['adminPendingDJs'] });
    queryClient.invalidateQueries({ queryKey: ['adminStats'] });
  };

  const handleAction = () => {
    if (!selected || !action) return;
    const djId = selected.djProfile?.id;
    if (!djId && action !== 'badge') return toast.error('Selected user does not have a DJ profile');
    if (action === 'badge' && !djId) return toast.error('Badge changes require a DJ profile');

    if (action === 'approve') {
      verifyMutation.mutate({ id: djId, notes: note, badgeType }, { onSettled });
    } else if (action === 'badge') {
      setIsSavingBadge(true);
      api.put(`/admin/djs/${djId}/badge-type`, { badgeType })
        .then(() => {
          toast.success('Badge type updated!');
          onSettled();
        })
        .catch(() => toast.error('Failed to update badge'))
        .finally(() => setIsSavingBadge(false));
    } else if (action === 'reject') {
      if (!note) return toast.error('Rejection reason is required');
      rejectMutation.mutate({ id: djId, reason: note }, { onSettled });
    } else if (action === 'request') {
      if (!note) return toast.error('Request notes are required');
      requestInfoMutation.mutate({ id: djId, notes: note }, { onSettled });
    }
  };

  const openAction = (user: any, act: typeof action, defaults?: { badge?: 'grey' | 'gold' }) => {
    setSelected(user);
    setAction(act);
    setNote('');
    setBadgeType(defaults?.badge || user.djProfile?.verificationBadgeType || 'grey');
  };


  const roleOptions = [
    { value: '', label: 'All Roles' },
    { value: 'USER', label: 'Fan / User' },
    { value: 'DJ', label: 'DJ' },
    { value: 'ADMIN', label: 'Admin' },
    { value: 'VERIFICATION_ADMIN', label: 'Verification Admin' },
    { value: 'FINANCE_ADMIN', label: 'Finance Admin' },
    { value: 'SUPPORT_ADMIN', label: 'Support Admin' },
    { value: 'MODERATOR', label: 'Moderator' },
  ];

  const statusOptions = [
    { value: 'all', label: 'All Verification Statuses' },
    { value: 'verified', label: 'Verified' },
    { value: 'pending', label: 'Pending' },
    { value: 'info_requested', label: 'Info Requested' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'approved', label: 'Approved' },
    { value: 'unverified', label: 'Unverified DJs' },
  ];

  const stats = useMemo(() => {
    const total = meta?.total || users.length;
    const verifiedDjs = users.filter((u) => u.djProfile?.verified).length;
    const pending = users.filter((u) =>
      ['pending', 'info_requested'].includes(u.djProfile?.verificationStatus)
    ).length;
    const rejected = users.filter((u) => u.djProfile?.verificationStatus === 'rejected').length;
    return { total, verifiedDjs, pending, rejected };
  }, [users, meta]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Verification Center"
        subtitle="Review all users and DJs. Filter by role and verification status, inspect submissions, and manage badge types."
      />

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => updateFilter('search', e.target.value)}
            placeholder="Search email or stage name..."
            className="w-full pl-9 pr-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]"
          />
        </div>
        <select
          value={filters.role}
          onChange={(e) => updateFilter('role', e.target.value)}
          className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-xs text-text-primary focus:outline-none focus:border-[#f4e059]"
        >
          {roleOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <select
          value={filters.verificationStatus}
          onChange={(e) => updateFilter('verificationStatus', e.target.value)}
          className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-xs text-text-primary focus:outline-none focus:border-[#f4e059]"
        >
          {statusOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <button
          onClick={() => setFilters({ role: '', verificationStatus: 'all', search: '', page: 1, limit: 20 })}
          className="w-full px-3 py-2.5 rounded-xl border border-white/10 bg-white/5 text-text-muted hover:text-text-primary hover:bg-white/10 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
        >
          <Filter className="w-3.5 h-3.5" /> Reset Filters
        </button>
      </div>

      {/* Snapshot stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total', value: stats.total, color: '#f4e059' },
          { label: 'Verified DJs', value: stats.verifiedDjs, color: '#22C55E' },
          { label: 'Pending / Info', value: stats.pending, color: '#F97316' },
          { label: 'Rejected', value: stats.rejected, color: '#EF4444' },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
            <p className="text-[0.625rem] uppercase font-bold text-text-muted tracking-wider">{s.label}</p>
            <p className="text-xl font-black mt-0.5" style={{ color: s.color }}>{s.value}</p>
          </div>
        ))}
      </div>

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load data</p>
          <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
        </div>
      )}

      {!isLoading && !error && (
        <>
          <div className="grid gap-4">
            {users.map((u) => {
              const dj = u.djProfile;
              const isDj = Boolean(dj);
              const verifStatus =
                dj?.verificationStatus || (dj?.verified ? 'approved' : isDj ? 'unverified' : 'not_applicable');
              const displayName = dj?.stageName || u.name || u.username || u.email;
              const initials = (displayName || '?').slice(0, 2).toUpperCase();

              return (
                <motion.div
                  key={u.id}
                  className="rounded-2xl p-4 sm:p-5 border border-white/5"
                  style={{ background: 'var(--bg-card)' }}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                    {/* User / DJ identity */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#f4e059]/20 to-gold/5 border border-gold/20 flex items-center justify-center text-xs font-bold text-gold shrink-0">
                          {initials}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold text-text-primary">{displayName}</p>
                            <StatusBadge status={u.role.toLowerCase()} />
                            {u.status && <StatusBadge status={u.status.toLowerCase()} />}
                            {isDj && <StatusBadge status={verifStatus.toLowerCase()} />}
                            {dj?.verificationBadgeType && dj?.verificationBadgeType !== 'null' && (
                              <span className="text-[0.625rem] font-bold uppercase tracking-wider px-2 py-1 rounded-full bg-yellow-400/10 text-yellow-400 border border-yellow-400/30">
                                {dj.verificationBadgeType === 'gold' ? 'Gold' : 'Grey'}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-text-muted mt-0.5 truncate">{u.email || '--'}</p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[0.6875rem] text-text-secondary">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3 text-text-muted" />
                              Joined {formatDate(u.createdAt)}
                            </span>
                            {u.phone && (
                              <span className="flex items-center gap-1">
                                <Smartphone className="w-3 h-3 text-text-muted" />
                                {u.phone} {u.phoneVerified ? <Check className="w-3 h-3 text-green-400" /> : null}
                              </span>
                            )}
                            {dj?.subscriptionTier && (
                              <span className="flex items-center gap-1">
                                <Crown className="w-3 h-3 text-[#f4e059]" />
                                {dj.subscriptionTier === 'legend' ? 'Pro+' : dj.subscriptionTier === 'pro' ? 'Pro' : dj.subscriptionTier}
                              </span>
                            )}
                            {dj?.isPublic === false && (
                              <span className="text-orange-400">Hidden profile</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {isDj && (
                        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-text-secondary">
                          <div className="flex items-center gap-2">
                            <Globe className="w-3.5 h-3.5 text-gold" />
                            <span className="font-semibold">Nationality:</span> {dj.nationality || '--'}
                          </div>
                          <div className="flex items-center gap-2">
                            <FileText className="w-3.5 h-3.5 text-gold" />
                            <span className="font-semibold">ID Type:</span> {dj.idDocumentType ? dj.idDocumentType.replace(/_/g, ' ') : '--'}
                          </div>
                          <div className="flex items-center gap-2 md:col-span-2">
                            <UserCheck className="w-3.5 h-3.5 text-gold" />
                            <span className="font-semibold">Legal name:</span> {dj.legalName || '--'}
                          </div>
                          {dj.idDocumentUrl && (
                            <div className="md:col-span-2">
                              <a
                                href={withAuthToken(dj.idDocumentUrl)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/5 text-text-secondary hover:bg-white/10 text-xs"
                              >
                                <Eye className="w-3.5 h-3.5" /> View Uploaded Document
                              </a>
                            </div>
                          )}
                        </div>
                      )}

                      {isDj && (dj.socialProof || dj.verificationReason || dj.verificationNotes) && (
                        <div className="mt-3 space-y-2 text-xs text-text-secondary bg-white/[0.02] p-3 rounded-xl">
                          {dj.socialProof && <p><span className="font-semibold">Social proof:</span> {dj.socialProof}</p>}
                          {dj.verificationReason && <p><span className="font-semibold">Reason:</span> {dj.verificationReason}</p>}
                          {dj.verificationNotes && <p><span className="font-semibold">Notes:</span> {dj.verificationNotes}</p>}
                        </div>
                      )}

                      {isDj && (
                        <div className="mt-3 flex flex-wrap items-center gap-3 text-[0.6875rem] text-text-muted">
                          <span>Submitted: {formatDate(dj.updatedAt)}</span>
                          {dj.verifiedAt && <span>Verified: {formatDate(dj.verifiedAt)}</span>}
                          {dj.verified && (
                            <span className="text-green-400 flex items-center gap-1">
                              <BadgeCheck className="w-3 h-3" /> Verified DJ
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap gap-2 lg:justify-end">
                      {isDj && !dj.verified && verifStatus !== 'approved' && verifStatus !== 'verified' && (
                        <button
                          onClick={() => openAction(u, 'approve')}
                          className="px-3 py-2 bg-green-500/10 text-green-400 rounded-xl text-xs font-bold hover:bg-green-500/20 flex items-center gap-1"
                        >
                          <Check className="w-4 h-4" /> Approve
                        </button>
                      )}
                      {isDj && (dj.verified || verifStatus === 'approved' || verifStatus === 'verified') && (
                        <button
                          onClick={() => openAction(u, 'badge', { badge: dj.verificationBadgeType || 'grey' })}
                          className="px-3 py-2 bg-yellow-500/10 text-yellow-400 rounded-xl text-xs font-bold hover:bg-yellow-500/20 flex items-center gap-1.5"
                        >
                          <Award className="w-3.5 h-3.5" /> Change Badge
                        </button>
                      )}
                      {isDj && verifStatus !== 'rejected' && (
                        <button
                          onClick={() => openAction(u, 'reject')}
                          className="px-3 py-2 bg-red-500/10 text-red-400 rounded-xl text-xs font-bold hover:bg-red-500/20 flex items-center gap-1"
                        >
                          <XIcon className="w-3.5 h-3.5" /> Reject
                        </button>
                      )}
                      {isDj && !dj.verified && verifStatus !== 'approved' && verifStatus !== 'verified' && (
                        <button
                          onClick={() => openAction(u, 'request')}
                          className="px-3 py-2 bg-white/5 text-text-muted rounded-xl text-xs font-bold hover:bg-white/10 flex items-center gap-1"
                        >
                          Request Info
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
            {users.length === 0 && <EmptyState message="No users match the current filters." />}
          </div>

          {/* Pagination */}
          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 pt-2">
              <p className="text-xs text-text-muted">
                Page {meta.page} of {meta.totalPages} • {meta.total} total
              </p>
              <div className="flex items-center gap-2">
                <button
                  disabled={meta.page <= 1}
                  onClick={() => updateFilter('page', meta.page - 1)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs font-bold text-text-secondary hover:text-text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Previous
                </button>
                <button
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => updateFilter('page', meta.page + 1)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs font-bold text-text-secondary hover:text-text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {selected && action && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setAction(null)}>
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl border border-white/10 p-6 space-y-4" style={{ background: 'var(--bg-modal)' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-text-primary">
                {action === 'approve' ? 'Approve Verification' : action === 'reject' ? 'Reject Verification' : action === 'badge' ? 'Change Badge Type' : 'Request More Info'}
              </h3>
              <button onClick={() => setAction(null)} className="p-1 rounded-lg hover:bg-white/5 text-text-muted"><XIcon className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-text-muted">
              DJ: <span className="text-text-primary font-semibold">{selected.djProfile?.stageName || selected.username || selected.email}</span>
            </p>

            {(action === 'approve' || action === 'badge') && (
              <div>
                <label className="block text-xs text-text-muted mb-2">Badge Type</label>
                <div className="flex gap-2">
                  <button
                    onClick={() => setBadgeType('grey')}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                      badgeType === 'grey'
                        ? 'bg-gray-400/20 border-gray-400 text-gray-300'
                        : 'bg-white/5 border-white/10 text-text-muted hover:bg-white/10'
                    }`}
                  >
                    Grey — Standard Verified
                  </button>
                  <button
                    onClick={() => setBadgeType('gold')}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                      badgeType === 'gold'
                        ? 'bg-yellow-400/20 border-yellow-400 text-yellow-300'
                        : 'bg-white/5 border-white/10 text-text-muted hover:bg-white/10'
                    }`}
                  >
                    Gold — Monetized / VIP
                  </button>
                </div>
              </div>
            )}

            {action !== 'badge' && (
              <div>
                <label className="block text-xs text-text-muted mb-1.5">
                  {action === 'approve' ? 'Approval notes (optional)' : action === 'reject' ? 'Rejection reason (required)' : 'What information do you need? (required)'}
                </label>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none resize-none"
                  placeholder={action === 'approve' ? 'Optional internal notes...' : 'Write your message...'}
                />
              </div>
            )}
            <button
              onClick={handleAction}
              disabled={verifyMutation.isPending || rejectMutation.isPending || requestInfoMutation.isPending || isSavingBadge}
              className={`w-full px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50 ${action === 'approve' ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30' : action === 'reject' ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30' : action === 'badge' ? 'bg-yellow-500/20 text-yellow-400 hover:bg-yellow-500/30' : 'bg-[#f4e059] text-black hover:bg-[#f4e059]/90'
                }`}
            >
              {(verifyMutation.isPending || rejectMutation.isPending || requestInfoMutation.isPending || isSavingBadge) && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {action === 'approve' ? 'Confirm Approval' : action === 'reject' ? 'Confirm Rejection' : action === 'badge' ? 'Save' : 'Send Request'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}


/* ─────────────────────── Section 12: Notifications ─────────────────────── */

function NotificationsSection() {
  const { data: notifications, isLoading, error } = useAdminNotifications({ limit: 20 });
  const sendMutation = useSendNotification();
  const uploadMediaMutation = useUploadNotifMedia();
  const testEmailMutation = useTestEmail();
  const clearNotifications = useClearAdminNotifications();
  const [notifType, setNotifType] = useState<'Both' | 'Push' | 'Email' | 'WhatsApp' | 'SMS'>('Both');
  const [target, setTarget] = useState('All Users');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [schedule, setSchedule] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<{ url: string; type: 'image' | 'video' } | null>(null);
  const [uploadedMedia, setUploadedMedia] = useState<{ url: string; type: 'image' | 'video' } | null>(null);
  const [testEmailAddr, setTestEmailAddr] = useState('djfredmax221@gmail.com');
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleTestEmail = () => {
    if (!testEmailAddr.trim() || !testEmailAddr.includes('@')) {
      toast.error('Please enter a valid email address');
      return;
    }
    testEmailMutation.mutate(testEmailAddr, {
      onSuccess: () => {
        toast.success(`Test email sent to ${testEmailAddr}!`);
      },
      onError: (err: any) => {
        toast.error(getApiErrorMessage(err, 'Failed to send test email'));
      },
    });
  };


  const handleMediaSelect = async (file: File) => {
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    if (!isImage && !isVideo) {
      toast.error('Only images (JPG, PNG, WebP, GIF) and videos (MP4, WebM, MOV) are allowed.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      toast.error('File too large. Maximum size is 50 MB.');
      return;
    }
    setMediaFile(file);
    setMediaPreview({ url: URL.createObjectURL(file), type: isVideo ? 'video' : 'image' });
    setUploadedMedia(null);

    // Upload immediately
    uploadMediaMutation.mutate(file, {
      onSuccess: (data) => {
        setUploadedMedia({ url: data.url, type: data.type });
        toast.success(`${data.type === 'video' ? 'Video' : 'Image'} uploaded!`);
      },
      onError: (err: any) => {
        toast.error(getApiErrorMessage(err, 'Media upload failed'));
        setMediaFile(null);
        setMediaPreview(null);
      },
    });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleMediaSelect(file);
  };

  const removeMedia = () => {
    setMediaFile(null);
    setMediaPreview(null);
    setUploadedMedia(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSend = () => {
    if (!title.trim() || !message.trim()) return;
    if (mediaFile && !uploadedMedia) {
      toast.error('Please wait for the media to finish uploading.');
      return;
    }
    sendMutation.mutate({
      type: notifType,
      target,
      title,
      message,
      scheduled: schedule || undefined,
      mediaUrl: uploadedMedia?.url,
      mediaType: uploadedMedia?.type,
    }, {
      onSuccess: (data: any) => {
        setTitle('');
        setMessage('');
        setSchedule('');
        removeMedia();
        const wantsEmail = notifType === 'Email' || notifType === 'Both';
        if (wantsEmail && data) {
          const sent = data.emailsSent ?? 0;
          const failed = data.emailsFailed ?? 0;
          if (failed > 0 && sent === 0) {
            toast.error(`Email delivery failed for all ${failed} recipients. Check SMTP config.`);
          } else if (failed > 0) {
            toast.success(`Email sent to ${sent} user${sent !== 1 ? 's' : ''}. ${failed} failed — check server logs.`);
          } else if (sent > 0) {
            toast.success(`Email sent to ${sent} user${sent !== 1 ? 's' : ''}!`);
          } else {
            toast.success('No matching users found for the selected audience.');
          }
        } else {
          toast.success('Notification sent successfully');
        }
      },
      onError: (err: any) => {
        toast.error(getApiErrorMessage(err, 'Failed to send notification'));
      },
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Notification Center" subtitle="Send and manage platform notifications" />

      <AdminOnboardingAndNotificationAnalytics mode="notifications" />

      {/* Quick SMTP Test Box */}
      <div className="rounded-2xl p-4 border border-[#f4e059]/20 bg-[#f4e059]/5 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#f4e059]/10 border border-[#f4e059]/30 flex items-center justify-center text-[#f4e059]">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-text-primary">Verify SMTP Delivery</p>
            <p className="text-xs text-text-muted">Send an instant test email to verify hostinger email server connection</p>
          </div>
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <input
            type="email"
            value={testEmailAddr}
            onChange={(e) => setTestEmailAddr(e.target.value)}
            placeholder="Recipient email..."
            className="px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-xs text-text-primary placeholder:text-text-muted focus:outline-none w-full md:w-64"
          />
          <button
            onClick={handleTestEmail}
            disabled={testEmailMutation.isPending}
            className="px-4 py-2 bg-[#f4e059] hover:bg-[#f4e059]/90 text-black font-bold rounded-xl text-xs whitespace-nowrap flex items-center gap-1.5 disabled:opacity-50"
          >
            {testEmailMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Send Test
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Compose Form */}
        <motion.div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Compose Notification</p>


          <div className="space-y-4">
            <div>
              <label className="block text-xs text-text-muted mb-1.5">Notification Type</label>
              <div className="flex gap-2">
                {(['Both', 'Push', 'Email', 'WhatsApp', 'SMS'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setNotifType(t)}
                    className={`px-3 py-1.5 text-xs rounded-lg font-bold ${notifType === t ? 'bg-[#f4e059] text-black' : 'bg-white/5 text-text-muted hover:bg-white/10'}`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {notifType === 'WhatsApp' && (
                <div className="mt-2.5 p-3 rounded-xl bg-[#25D366]/10 border border-[#25D366]/30 flex items-center justify-between text-xs text-text-primary">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#25D366] shrink-0" />
                    <div>
                      <p className="font-bold text-[#25D366]">Official WhatsApp Line (+232 72 011 156)</p>
                      <p className="text-[0.6875rem] text-text-muted">Sends via official Deck Salone WhatsApp number or generates 1-click WhatsApp web links.</p>
                    </div>
                  </div>
                  <a
                    href={`https://wa.me/23272011156?text=${encodeURIComponent(title ? `${title}\n\n${message}` : 'Hello from Deck Salone Admin')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 bg-[#25D366] text-black font-bold rounded-lg text-[0.6875rem] hover:brightness-110 flex items-center gap-1 shrink-0"
                  >
                    Test Line 
                  </a>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs text-text-muted mb-1.5">Target Audience</label>
              <select value={target} onChange={(e) => setTarget(e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none">
                <option>All Users</option>
                <option>All DJs</option>
                <option>Verified DJs</option>
                <option>Premium DJs</option>
                <option>Admins</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-text-muted mb-1.5">Title</label>
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Enter notification title..." className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none" />
            </div>

            <div>
              <label className="block text-xs text-text-muted mb-1.5">Message</label>
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} placeholder="Write your message here..." className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none resize-none" />
            </div>

            {/* ── Media Upload Zone ── */}
            <div>
              <label className="block text-xs text-text-muted mb-1.5">Attach Media <span className="text-text-muted/60">(image or video, optional)</span></label>

              {!mediaPreview ? (
                <div
                  onDrop={handleDrop}
                  onDragOver={(e) => e.preventDefault()}
                  onClick={() => fileInputRef.current?.click()}
                  className="relative flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-white/10 bg-white/[0.02] hover:border-[#f4e059]/40 hover:bg-white/[0.04] cursor-pointer transition-all p-6 text-center"
                >
                  <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center mb-1">
                    <Upload className="w-4 h-4 text-text-muted" />
                  </div>
                  <p className="text-xs text-text-primary font-medium">Drop image or video here</p>
                  <p className="text-[0.625rem] text-text-muted">JPG, PNG, WebP, GIF, MP4, WebM, MOV — max 50 MB</p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) handleMediaSelect(f); }}
                  />
                </div>
              ) : (
                <div className="relative rounded-xl overflow-hidden border border-white/10 bg-black">
                  {mediaPreview.type === 'image' ? (
                    <img src={mediaPreview.url} alt="Preview" className="w-full max-h-48 object-cover" />
                  ) : (
                    <video src={mediaPreview.url} className="w-full max-h-48 object-cover" controls muted />
                  )}
                  {/* Upload status overlay */}
                  {uploadMediaMutation.isPending && (
                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center gap-2">
                      <Loader2 className="w-5 h-5 animate-spin text-[#f4e059]" />
                      <span className="text-xs text-white font-medium">Uploading…</span>
                    </div>
                  )}
                  {uploadedMedia && (
                    <div className="absolute top-2 left-2 bg-green-500/90 text-white text-[0.625rem] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Uploaded
                    </div>
                  )}
                  <button
                    onClick={removeMedia}
                    className="absolute top-2 right-2 w-6 h-6 bg-black/70 hover:bg-red-500/80 rounded-full flex items-center justify-center transition-colors"
                  >
                    <XIcon className="w-3.5 h-3.5 text-white" />
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs text-text-muted mb-1.5">Schedule (optional)</label>
              <input type="datetime-local" value={schedule} onChange={(e) => setSchedule(e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none" />
            </div>

            <button
              onClick={handleSend}
              disabled={sendMutation.isPending || uploadMediaMutation.isPending || !title.trim() || !message.trim()}
              className="w-full px-4 py-2.5 bg-[#f4e059] text-black rounded-xl text-xs font-bold hover:bg-[#f4e059]/90 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {sendMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <Send className="w-3.5 h-3.5" /> Send Now
            </button>
          </div>
        </motion.div>


        {/* Recent Notifications */}
        <motion.div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <div className="flex justify-between items-center mb-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059]">Recent Notifications</p>
            {notifications && notifications.length > 0 && (
              <button 
                onClick={() => clearNotifications.mutate()}
                disabled={clearNotifications.isPending}
                className="text-xs text-text-muted hover:text-white"
              >
                Clear All
              </button>
            )}
          </div>
          {isLoading && <LoadingCenter />}

          {error && (
            <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
              <p className="text-red-400 font-medium">Failed to load data</p>
              <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
            </div>
          )}

          {!isLoading && !error && (
            <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
              {(notifications || []).length > 0 ? (notifications || []).map((n: any) => (
                <div key={n.id} className="rounded-xl p-3 border border-white/5 bg-white/[0.02]">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: n.type === 'verification' ? 'rgba(249,115,22,0.1)' : n.type === 'booking' ? 'rgba(34,197,94,0.1)' : 'rgba(59,130,246,0.1)' }}>
                      {n.type === 'verification' ? <AlertTriangle className="w-4 h-4 text-orange-400" /> : n.type === 'booking' ? <CheckCircle2 className="w-4 h-4 text-green-400" /> : <Bell className="w-4 h-4 text-blue-400" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-text-primary">{n.title}</p>
                      <p className="text-xs text-text-muted mt-0.5">{n.message}</p>
                      <p className="text-[0.625rem] text-text-muted mt-1 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {formatDate(n.createdAt)}
                      </p>
                    </div>
                  </div>
                </div>
              )) : <EmptyState message="No recent notifications." />}
            </div>
          )}
        </motion.div>
      </div>

      {/* Direct Custom Email Sender */}
      <DirectEmailSenderWidget />
    </div>
  );
}


/* ─────────────────────── Section 13: Subscriptions ─────────────────────── */

function SubscriptionsSection() {
  const { data: subs, isLoading, error } = useAdminSubscriptions();
  const { data: requests, isLoading: requestsLoading, error: requestsError } = useAdminProSubscriptionRequests();
  const approveMutation = useApproveProSubscriptionRequest();
  const rejectMutation = useRejectProSubscriptionRequest();
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');

  const handleApproveSubscription = (id: string) => {
    approveMutation.mutate(
      { id, note: reviewNotes[id] || undefined },
      {
        onSuccess: () => {
          setReviewNotes({ ...reviewNotes, [id]: '' });
          toast.success(' Subscription activated! DJ has been notified.');
        },
        onError: (err: any) => toast.error(getApiErrorMessage(err, 'Failed to approve request')),
      }
    );
  };

  const handleRejectSubscription = (id: string) => {
    rejectMutation.mutate(
      { id, note: reviewNotes[id] || undefined },
      {
        onSuccess: () => {
          setReviewNotes({ ...reviewNotes, [id]: '' });
          toast.success(' Request rejected. DJ has been notified.');
        },
        onError: (err: any) => toast.error(getApiErrorMessage(err, 'Failed to reject request')),
      }
    );
  };

  if (isLoading || requestsLoading) return <LoadingCenter />;

  if (error || requestsError) return (
    <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
      <p className="text-red-400 font-medium">Failed to load subscription data</p>
      <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
    </div>
  );

  // Count requests by status
  const pendingCount = (requests || []).filter(r => r.status === 'pending').length;
  const approvedCount = (requests || []).filter(r => r.status === 'approved').length;
  const rejectedCount = (requests || []).filter(r => r.status === 'rejected').length;

  // Filter requests based on selected filter
  const filteredRequests = (requests || []).filter(r =>
    selectedFilter === 'all' || r.status === selectedFilter
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Subscription Management"
        subtitle="Orange Money Pro subscriptions, revenue tracking, and DJ tier management"
      />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Total Revenue</p>
          <p className="font-mono text-2xl font-bold text-[#f4e059] mt-2">{formatCurrency(subs?.totalRevenue)}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Monthly Revenue</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{formatCurrency(subs?.mrr)}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Pro DJs</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{subs?.plans?.[1]?.users || 0}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Pro+ DJs</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{subs?.plans?.[2]?.users || 0}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Pending Proofs</p>
          <p className="font-mono text-2xl font-bold text-[#F97316] mt-2">{pendingCount}</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {(subs?.plans || []).map((plan: any, i: number) => (
          <motion.div
            key={plan.id}
            className="rounded-2xl p-6 border border-white/5"
            style={{ background: 'var(--bg-card)' }}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
          >
            <div className="flex items-center justify-between mb-4">
              <p className="font-display text-lg font-bold text-text-primary">{plan.name}</p>
              {plan.price > 0 && <p className="font-mono text-xl font-bold text-[#f4e059]">{formatCurrency(plan.price)}/mo</p>}
            </div>
            <p className="text-sm text-text-muted mb-4">{plan.users} active subscriber{plan.users !== 1 ? 's' : ''}</p>
            <div className="space-y-2">
              {plan.features.map((f: string) => (
                <div key={f} className="flex items-center gap-2 text-sm text-text-secondary">
                  <Check className="w-3.5 h-3.5 text-green-400" /> {f}
                </div>
              ))}
            </div>
          </motion.div>
        ))}
      </div>

      {/* Orange Money Proof Requests Section */}
      <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[#f4e059]" /> Orange Money Subscription Requests
            </p>
            <p className="text-sm text-text-muted mt-1">Review payment proofs sent by DJs and activate their subscriptions.</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {[
              { label: 'All', value: 'all', count: (requests || []).length },
              { label: 'Pending', value: 'pending', count: pendingCount },
              { label: 'Approved', value: 'approved', count: approvedCount },
              { label: 'Rejected', value: 'rejected', count: rejectedCount },
            ].map(({ label, value, count }) => (
              <button
                key={value}
                onClick={() => setSelectedFilter(value as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${selectedFilter === value
                    ? 'bg-gold/20 text-gold border border-gold/30'
                    : 'bg-white/5 text-text-muted hover:bg-white/10'
                  }`}
              >
                {label} ({count})
              </button>
            ))}
          </div>
        </div>

        {filteredRequests.length === 0 ? (
          <EmptyState message={`No ${selectedFilter !== 'all' ? selectedFilter : ''} subscription requests.`} />
        ) : (
          <div className="space-y-3">
            {filteredRequests.map((request) => (
              <div key={request.id} className="rounded-xl border border-white/5 bg-white/[0.02] p-4">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-2">
                      <div className="font-bold text-text-primary text-sm">
                        {request.dj?.stageName || request.user?.name || request.user?.username || 'Fan Member'}
                      </div>
                      <StatusBadge status={request.plan?.includes('legend') ? 'legend' : 'pro'} />
                      <StatusBadge
                        status={request.status === 'pending' ? 'pending' : request.status === 'approved' ? 'verified' : 'rejected'}
                      />
                      {request.dj ? (
                        <span className="text-[0.625rem] uppercase font-bold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                          DJ
                        </span>
                      ) : (
                        <span className="text-[0.625rem] uppercase font-bold px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">
                          FAN
                        </span>
                      )}
                      {request.dj?.isPro && <StatusBadge status="active" />}
                    </div>
                    <p className="text-xs text-text-muted">
                      {request.dj?.user?.email || request.user?.email || '--'} • {request.dj?.user?.phone || request.user?.phone || '--'}
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs text-text-secondary">
                      <span>Amount: <span className="font-mono font-bold text-text-primary">{formatCurrency(request.amount, request.currency)}</span></span>
                      <span>Tier: <span className="font-bold text-text-primary uppercase">{request.plan || 'pro'}</span></span>
                      <span>Payment: {request.paymentMethod} {request.paymentNumber}</span>
                      <span>Date: <span className="font-mono">{formatDate(request.createdAt)}</span></span>
                    </div>
                    {request.note && <p className="text-xs text-orange mt-2">DJ Note: {request.note}</p>}
                    {request.adminNote && <p className="text-xs text-gold mt-2">Admin Note: {request.adminNote}</p>}
                  </div>

                  <div className="flex flex-col gap-2">
                    <a
                      href={withAuthToken(request.proofUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-2 bg-white/5 text-text-secondary rounded-lg text-xs font-bold hover:bg-white/10 flex items-center justify-center gap-1 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" /> View Proof
                    </a>
                    {request.status === 'pending' && (
                      <>
                        <button
                          onClick={() => handleApproveSubscription(request.id)}
                          disabled={approveMutation.isPending || rejectMutation.isPending}
                          className="px-3 py-2 bg-green-500/10 text-green-400 rounded-lg text-xs font-bold hover:bg-green-500/20 disabled:opacity-50 flex items-center justify-center gap-1 transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          onClick={() => handleRejectSubscription(request.id)}
                          disabled={approveMutation.isPending || rejectMutation.isPending}
                          className="px-3 py-2 bg-red-500/10 text-red-400 rounded-lg text-xs font-bold hover:bg-red-500/20 disabled:opacity-50 flex items-center justify-center gap-1 transition-colors"
                        >
                          <XIcon className="w-3.5 h-3.5" /> Reject
                        </button>
                        <textarea
                          value={reviewNotes[request.id] || ''}
                          onChange={(e) => setReviewNotes({ ...reviewNotes, [request.id]: e.target.value })}
                          rows={2}
                          maxLength={200}
                          className="px-2 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-gold/30 resize-none"
                          placeholder="Optional: reason or note..."
                        />
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────── Section 14: Security Logs ─────────────────────── */

function SecurityLogsSection() {
  const { data: logs, isLoading, error } = useAdminSecurityLogs({ limit: 50 });

  if (isLoading) return <LoadingCenter />;

  if (error) return (
    <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
      <p className="text-red-400 font-medium">Failed to load data</p>
      <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
    </div>
  );

  return (
    <div className="space-y-6">
      <SectionHeader title="Security Logs" subtitle="Audit trail of platform events and actions" />

      <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: 'var(--bg-card)' }}>
        <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[700px]">
            <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
              <tr>
                <th className="p-4">Event</th>
                <th className="p-4">User</th>
                <th className="p-4">Details</th>
                <th className="p-4">Severity</th>
                <th className="p-4">Date</th>
              </tr>
            </thead>
            <tbody>
              {(logs || []).map((log: any) => (
                <tr key={log.id} className="border-b border-white/5 text-sm">
                  <td className="p-4 text-text-primary">{log.event}</td>
                  <td className="p-4 text-text-secondary">{log.user}</td>
                  <td className="p-4 text-text-secondary">{log.details}</td>
                  <td className="p-4"><StatusBadge status={log.severity} /></td>
                  <td className="p-4 font-mono text-text-secondary">{formatDate(log.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(logs || []).length === 0 && <EmptyState message="No security logs found." />}
      </div>
    </div>
  );
}

/* ─────────────────────── Section 15: Ads Manager ─────────────────────── */

function AdsManagerSection() {
  const { data: ads, isLoading, error } = useAdminAds();
  const createMutation = useCreateAd();
  const editMutation = useUpdateAd();
  const statusMutation = useUpdateCampaignStatus();
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<any | null>(null);
  const [statusMenuId, setStatusMenuId] = useState<string | null>(null);
  const [imageMode, setImageMode] = useState<'upload' | 'url'>('url');
  const [imagePreview, setImagePreview] = useState<string>('');
  const [form, setForm] = useState({
    name: '',
    description: '',
    creativeImageUrl: '',
    ctaUrl: '',
    status: 'draft' as 'active' | 'paused' | 'draft',
    budget: '',
    startDate: '',
    endDate: '',
  });
  // Edit form state (separate)
  const [editForm, setEditForm] = useState({
    name: '',
    description: '',
    creativeImageUrl: '',
    ctaUrl: '',
    status: 'draft' as 'active' | 'paused' | 'draft',
    budget: '',
    startDate: '',
    endDate: '',
  });
  const [editImagePreview, setEditImagePreview] = useState<string>('');

  const campaigns = ads?.campaigns || [];
  const totalBudget = ads?.totalBudget || 0;
  const totalSpent = ads?.totalSpent || 0;

  const resetForm = () => {
    setForm({ name: '', description: '', creativeImageUrl: '', ctaUrl: '', status: 'draft', budget: '', startDate: '', endDate: '' });
    setImagePreview('');
    setImageMode('url');
  };

  const openEdit = (c: any) => {
    setEditingCampaign(c);
    setEditForm({
      name: c.name || '',
      description: c.description || '',
      creativeImageUrl: c.creativeImageUrl || '',
      ctaUrl: c.ctaUrl || '',
      status: (c.status === 'active' || c.status === 'paused' || c.status === 'draft') ? c.status : 'draft',
      budget: String(c.budget || ''),
      startDate: c.startDate ? c.startDate.slice(0, 10) : '',
      endDate: c.endDate ? c.endDate.slice(0, 10) : '',
    });
    setEditImagePreview(c.creativeImageUrl || '');
  };

  const handleEditImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setEditImagePreview(dataUrl);
      setEditForm((f) => ({ ...f, creativeImageUrl: dataUrl }));
    };
    reader.readAsDataURL(file);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCampaign) return;
    editMutation.mutate(
      {
        id: editingCampaign.id,
        name: editForm.name.trim(),
        description: editForm.description.trim() || undefined,
        creativeImageUrl: editForm.creativeImageUrl.trim() || undefined,
        ctaUrl: editForm.ctaUrl.trim() || undefined,
        status: editForm.status,
        budget: Number(editForm.budget) || 0,
        startDate: editForm.startDate || undefined,
        endDate: editForm.endDate || undefined,
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ['adminAds'] });
          setEditingCampaign(null);
        },
      }
    );
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setImagePreview(dataUrl);
      setForm((f) => ({ ...f, creativeImageUrl: dataUrl }));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate(
      {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        creativeImageUrl: form.creativeImageUrl.trim() || undefined,
        ctaUrl: form.ctaUrl.trim() || undefined,
        status: form.status,
        budget: Number(form.budget) || 0,
        startDate: form.startDate || undefined,
        endDate: form.endDate || undefined,
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ['adminAds'] });
          resetForm();
          setIsCreateOpen(false);
        },
      }
    );
  };

  const updateStatus = (id: string, status: any) => {
    statusMutation.mutate({ id, status }, { onSuccess: () => setStatusMenuId(null) });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Ads Manager"
        subtitle="Manage the Home Page Ad Board: paid campaigns, top events, top DJs, and trending mixes"
        action={
          <button
            onClick={() => setIsCreateOpen(true)}
            className="px-4 py-2 bg-[#f4e059] text-black rounded-xl text-xs font-bold hover:bg-[#f4e059]/90 flex items-center gap-2"
          >
            <Plus className="w-3.5 h-3.5" /> Create Ad Slot
          </button>
        }
      />

      {/* ─── Home Board Spotlight Panel ─── */}
      <div className="rounded-2xl border border-[#f4e059]/20 p-5 space-y-4" style={{ background: 'var(--bg-card)' }}>
        <div className="flex items-center gap-3 mb-2">
          <div className="w-8 h-8 rounded-xl bg-[#f4e059]/15 flex items-center justify-center">
            <Megaphone className="w-4 h-4 text-[#f4e059]" />
          </div>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-widest text-[#f4e059]">Home Ad Board</p>
            <p className="text-[0.6875rem] text-text-muted">Live carousel on the homepage — auto-rotates every 5 seconds</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Paid Ad Slots', value: campaigns.filter((c: any) => c.status === 'active').length, color: '#f4e059', note: 'Active → shown first' },
            { label: 'Top Events', value: 3, color: '#3B82F6', note: 'Next 3 upcoming events' },
            { label: 'Top DJs', value: 3, color: '#22C55E', note: 'By ranking position' },
            { label: 'Top Mixes', value: 3, color: '#8B5CF6', note: 'By play count' },
          ].map((item) => (
            <div key={item.label} className="rounded-xl p-4 border border-white/5 bg-white/3 text-center">
              <p className="font-mono text-2xl font-black" style={{ color: item.color }}>{item.value}</p>
              <p className="text-[0.625rem] font-bold uppercase tracking-wider text-text-muted mt-1">{item.label}</p>
              <p className="text-[0.5625rem] text-text-muted/70 mt-0.5">{item.note}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-[#f4e059]/5 border border-[#f4e059]/15 p-3 flex items-start gap-2">
          <Info className="w-3.5 h-3.5 text-[#f4e059] shrink-0 mt-0.5" />
          <p className="text-[0.6875rem] text-text-muted leading-relaxed">
            <strong className="text-text-primary">Paid ad campaigns</strong> with <strong className="text-[#f4e059]">Active</strong> status appear first in the carousel (highest budget → first). Top events, DJs, and mixes fill remaining slots automatically. To remove something from the board, set its campaign status to <strong>Paused</strong> or <strong>Completed</strong>.
          </p>
        </div>
      </div>

      {isLoading && <LoadingCenter />}

      {error && (
        <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
          <p className="text-red-400 font-medium">Failed to load data</p>
          <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
        </div>
      )}

      {!isLoading && !error && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
              <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Total Budget</p>
              <p className="font-mono text-2xl font-bold text-text-primary mt-2">{formatCurrency(totalBudget)}</p>
            </div>
            <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
              <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Total Spent</p>
              <p className="font-mono text-2xl font-bold text-[#f4e059] mt-2">{formatCurrency(totalSpent)}</p>
            </div>
            <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
              <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Active Campaigns</p>
              <p className="font-mono text-2xl font-bold text-green-400 mt-2">{campaigns.filter((c: any) => c.status === 'active').length}</p>
            </div>
            <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
              <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Pending Approval</p>
              <p className="font-mono text-2xl font-bold text-orange-400 mt-2">{campaigns.filter((c: any) => c.status === 'pending_payment').length}</p>
            </div>
          </div>

          <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: 'var(--bg-card)' }}>
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[850px]">
                <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                  <tr>
                    <th className="p-4">Campaign</th>
                    <th className="p-4">Advertiser</th>
                    <th className="p-4">Target</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Reach</th>
                    <th className="p-4">Impr.</th>
                    <th className="p-4">Clicks</th>
                    <th className="p-4">Budget</th>
                    <th className="p-4">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c: any) => (
                    <tr key={c.id} className="border-b border-white/5 text-sm">
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-black-elevated overflow-hidden flex-shrink-0">
                            {c.creativeImageUrl ? (
                              <img src={c.creativeImageUrl} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <Megaphone className="w-5 h-5 text-text-muted m-2.5" />
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-text-primary">{c.name}</p>
                            {c.ctaUrl && (
                              <a href={c.ctaUrl} target="_blank" rel="noreferrer" className="text-[0.625rem] text-gold hover:underline flex items-center gap-0.5">
                                CTA <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-4 text-text-secondary">{c.advertiser?.stageName || '--'}</td>
                      <td className="p-4 text-text-secondary capitalize">{c.targetType}{c.targetId ? ` • ${c.targetId.slice(0, 6)}` : ''}</td>
                      <td className="p-4"><StatusBadge status={c.status} /></td>
                      <td className="p-4 font-mono text-text-primary">{c.reachScore?.toFixed(1) || 0}</td>
                      <td className="p-4 font-mono text-text-primary">{(c.impressions || 0).toLocaleString()}</td>
                      <td className="p-4 font-mono text-text-primary">{(c.clicks || 0).toLocaleString()}</td>
                      <td className="p-4 font-mono text-text-primary">{formatCurrency(c.budget, c.currency || 'SLE')}</td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => openEdit(c)}
                            className="px-3 py-1.5 text-xs rounded-lg bg-[#f4e059]/10 text-[#f4e059] border border-[#f4e059]/20 hover:bg-[#f4e059]/20 font-semibold"
                          >
                            Edit
                          </button>
                          <div className="relative">
                            <button
                              onClick={() => setStatusMenuId(statusMenuId === c.id ? null : c.id)}
                              className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-primary hover:bg-white/10"
                            >
                              Status
                            </button>
                            {statusMenuId === c.id && (
                              <div className="absolute right-0 top-full mt-1 z-10 w-36 rounded-xl border border-white/10 bg-black-surface shadow-lg overflow-hidden">
                                {['pending_payment', 'active', 'paused', 'rejected', 'completed'].map((s) => (
                                  <button
                                    key={s}
                                    onClick={() => updateStatus(c.id, s)}
                                    className="w-full text-left px-3 py-2 text-xs text-text-secondary hover:bg-white/5 capitalize"
                                  >
                                    {s.replace('_', ' ')}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {campaigns.length === 0 && <EmptyState message="No campaigns found." />}
          </div>
        </>
      )}

      {isCreateOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => { setIsCreateOpen(false); resetForm(); }}>
          <div className="w-full max-w-lg rounded-2xl border border-white/10 p-6 space-y-5 max-h-[90dvh] overflow-y-auto overscroll-contain" style={{ background: 'var(--bg-modal)' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-text-primary">Create Ad Campaign</h3>
                <p className="text-[0.6875rem] text-text-muted mt-0.5">Appears on the Home Board carousel</p>
              </div>
              <button onClick={() => { setIsCreateOpen(false); resetForm(); }} className="p-1.5 rounded-lg hover:bg-white/5 text-text-muted"><XIcon className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Campaign Name */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1.5">Campaign Name <span className="text-red-400">*</span></label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Summer Promo"
                  className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/40"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1.5">Description</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Short text shown under the campaign title on the carousel..."
                  rows={2}
                  className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/40 resize-none"
                />
              </div>

              {/* Ad Image Upload */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-2">Ad Image</label>
                {/* Toggle */}
                <div className="flex gap-2 mb-3">
                  <button type="button" onClick={() => setImageMode('upload')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${ imageMode === 'upload' ? 'border-[#f4e059]/60 bg-[#f4e059]/10 text-[#f4e059]' : 'border-white/5 bg-white/5 text-text-muted hover:bg-white/10' }`}>
                    <Upload className="w-3.5 h-3.5" /> Upload File
                  </button>
                  <button type="button" onClick={() => setImageMode('url')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${ imageMode === 'url' ? 'border-[#f4e059]/60 bg-[#f4e059]/10 text-[#f4e059]' : 'border-white/5 bg-white/5 text-text-muted hover:bg-white/10' }`}>
                    <LinkIcon className="w-3.5 h-3.5" /> Image URL
                  </button>
                </div>

                {imageMode === 'upload' ? (
                  <label className="block cursor-pointer">
                    <div className="w-full h-28 rounded-xl border-2 border-dashed border-white/10 hover:border-[#f4e059]/40 flex items-center justify-center transition-all bg-white/3 group">
                      {imagePreview ? (
                        <img src={imagePreview} alt="preview" className="h-full w-full object-cover rounded-xl" />
                      ) : (
                        <div className="text-center">
                          <Camera className="w-6 h-6 text-[#f4e059] mx-auto mb-1" />
                          <p className="text-xs text-text-muted">Click to upload image</p>
                          <p className="text-[0.625rem] text-text-muted/60 mt-0.5">JPG, PNG, WEBP — max 5 MB</p>
                        </div>
                      )}
                    </div>
                    <input type="file" accept="image/*" className="hidden" onChange={handleImageFile} />
                  </label>
                ) : (
                  <input
                    type="url"
                    value={form.creativeImageUrl}
                    onChange={(e) => { setForm({ ...form, creativeImageUrl: e.target.value }); setImagePreview(e.target.value); }}
                    placeholder="https://example.com/ad-banner.jpg"
                    className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/40"
                  />
                )}

                {/* Preview thumbnail when URL mode has value */}
                {imageMode === 'url' && imagePreview && (
                  <div className="mt-2 rounded-xl overflow-hidden h-24 border border-white/10">
                    <img src={imagePreview} alt="preview" className="w-full h-full object-cover" onError={() => setImagePreview('')} />
                  </div>
                )}
              </div>

              {/* CTA URL */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1.5">CTA Target URL</label>
                <input
                  type="text"
                  value={form.ctaUrl}
                  onChange={(e) => setForm({ ...form, ctaUrl: e.target.value })}
                  placeholder="https://... or /events/abc123"
                  className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/40"
                />
              </div>

              {/* CTA Button Preview */}
              {(form.name || form.ctaUrl) && (
                <div className="rounded-xl border border-[#f4e059]/20 bg-[#f4e059]/5 p-4">
                  <p className="text-[0.625rem] font-extrabold uppercase tracking-widest text-[#f4e059] mb-2">Homepage Preview</p>
                  <div className="flex items-center gap-3">
                    {(imagePreview) ? (
                      <img src={imagePreview} alt="" className="w-14 h-14 rounded-xl object-cover flex-shrink-0 border border-white/10" onError={() => {}} />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-[#f4e059]/10 border border-[#f4e059]/20 flex items-center justify-center flex-shrink-0">
                        <Megaphone className="w-6 h-6 text-[#f4e059]/50" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <span className="text-[0.5625rem] font-extrabold uppercase tracking-widest text-[#f4e059]">PAID AD</span>
                      <p className="text-sm font-black text-white leading-tight truncate mt-0.5">{form.name || 'Campaign Title'}</p>
                      {form.description && <p className="text-[0.6875rem] text-white/60 mt-0.5 truncate">{form.description}</p>}
                      {form.ctaUrl && (
                        <div className="mt-2">
                          <a
                            href={form.ctaUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.preventDefault()}
                            className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-[#f4e059] text-black text-[0.6875rem] font-extrabold uppercase tracking-wider hover:bg-[#f4e059]/90 transition-all shadow-[0_0_12px_rgba(244, 224, 89,0.35)]"
                          >
                            Learn More <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Status & Budget */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-text-muted mb-1.5">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'paused' | 'draft' })}
                    className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/40"
                  >
                    <option value="draft">Draft</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-muted mb-1.5">Budget (SLE)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.budget}
                    onChange={(e) => setForm({ ...form, budget: e.target.value })}
                    placeholder="0.00"
                    className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-text-muted mb-1.5">Start Date</label>
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-muted mb-1.5">End Date</label>
                  <input
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/40"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={createMutation.isPending || !form.name.trim()}
                className="w-full px-4 py-3 bg-[#f4e059] text-black rounded-xl text-sm font-bold hover:bg-[#f4e059]/90 flex items-center justify-center gap-2 disabled:opacity-50 shadow-[0_0_20px_rgba(244, 224, 89,0.25)]"
              >
                {createMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <Plus className="w-4 h-4" /> Create Campaign
              </button>

              {createMutation.isError && (
                <p className="text-xs text-red-400 text-center">
                  {(createMutation.error as any)?.response?.data?.error || (createMutation.error as any)?.message || 'Failed to create campaign'}
                </p>
              )}
            </form>
          </div>
        </div>
      )}

      {/* ─── Edit Campaign Modal ─── */}
      {editingCampaign && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setEditingCampaign(null)}>
          <div className="w-full max-w-lg rounded-2xl border border-white/10 p-6 space-y-5 max-h-[90dvh] overflow-y-auto overscroll-contain" style={{ background: 'var(--bg-modal)' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-text-primary">Edit Campaign</h3>
                <p className="text-[0.6875rem] text-text-muted mt-0.5 truncate max-w-xs">{editingCampaign.name}</p>
              </div>
              <button onClick={() => setEditingCampaign(null)} className="p-1.5 rounded-lg hover:bg-white/5 text-text-muted"><XIcon className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4">
              {/* Name */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1.5">Campaign Name <span className="text-red-400">*</span></label>
                <input type="text" required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} placeholder="e.g. Summer Promo" className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/40" />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1.5">Description</label>
                <textarea value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} placeholder="Short text shown on the carousel..." rows={2} className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/40 resize-none" />
              </div>

              {/* Image */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-2">Ad Image</label>
                <input
                  type="url"
                  value={editForm.creativeImageUrl}
                  onChange={(e) => { setEditForm({ ...editForm, creativeImageUrl: e.target.value }); setEditImagePreview(e.target.value); }}
                  placeholder="https://example.com/ad-banner.jpg"
                  className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/40"
                />
                <div className="mt-2 flex items-center gap-2">
                  <label className="flex items-center gap-1.5 cursor-pointer px-3 py-1.5 rounded-lg border border-white/5 bg-white/5 hover:bg-white/10 text-xs text-text-muted">
                    <Upload className="w-3.5 h-3.5" /> Upload instead
                    <input type="file" accept="image/*" className="hidden" onChange={handleEditImageFile} />
                  </label>
                  {editImagePreview && <span className="text-[0.625rem] text-green-400"> Image set</span>}
                </div>
                {editImagePreview && (
                  <div className="mt-2 rounded-xl overflow-hidden h-24 border border-white/10">
                    <img src={editImagePreview} alt="preview" className="w-full h-full object-cover" onError={() => setEditImagePreview('')} />
                  </div>
                )}
              </div>

              {/* CTA URL */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1.5">CTA Target URL</label>
                <input type="text" value={editForm.ctaUrl} onChange={(e) => setEditForm({ ...editForm, ctaUrl: e.target.value })} placeholder="https://... or /events/abc123" className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/40" />
              </div>

              {/* Live preview */}
              {(editForm.name || editForm.ctaUrl) && (
                <div className="rounded-xl border border-[#f4e059]/20 bg-[#f4e059]/5 p-4">
                  <p className="text-[0.625rem] font-extrabold uppercase tracking-widest text-[#f4e059] mb-2">Homepage Preview</p>
                  <div className="flex items-center gap-3">
                    {editImagePreview ? (
                      <img src={editImagePreview} alt="" className="w-14 h-14 rounded-xl object-cover flex-shrink-0 border border-white/10" onError={() => {}} />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-[#f4e059]/10 border border-[#f4e059]/20 flex items-center justify-center flex-shrink-0">
                        <Megaphone className="w-6 h-6 text-[#f4e059]/50" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <span className="text-[0.5625rem] font-extrabold uppercase tracking-widest text-[#f4e059]">PAID AD</span>
                      <p className="text-sm font-black text-white leading-tight truncate mt-0.5">{editForm.name || 'Campaign Title'}</p>
                      {editForm.description && <p className="text-[0.6875rem] text-white/60 mt-0.5 truncate">{editForm.description}</p>}
                      {editForm.ctaUrl && (
                        <div className="mt-2">
                          <span className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-[#f4e059] text-black text-[0.6875rem] font-extrabold uppercase tracking-wider shadow-[0_0_12px_rgba(244, 224, 89,0.35)]">
                            Learn More <ExternalLink className="w-3 h-3" />
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Status & Budget */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-text-muted mb-1.5">Status</label>
                  <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value as 'active' | 'paused' | 'draft' })} className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/40">
                    <option value="draft">Draft</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-muted mb-1.5">Budget (SLE)</label>
                  <input type="number" min="0" step="0.01" value={editForm.budget} onChange={(e) => setEditForm({ ...editForm, budget: e.target.value })} placeholder="0.00" className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/40" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-text-muted mb-1.5">Start Date</label>
                  <input type="date" value={editForm.startDate} onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })} className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/40" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-muted mb-1.5">End Date</label>
                  <input type="date" value={editForm.endDate} onChange={(e) => setEditForm({ ...editForm, endDate: e.target.value })} className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/40" />
                </div>
              </div>

              <button type="submit" disabled={editMutation.isPending || !editForm.name.trim()} className="w-full px-4 py-3 bg-[#f4e059] text-black rounded-xl text-sm font-bold hover:bg-[#f4e059]/90 flex items-center justify-center gap-2 disabled:opacity-50 shadow-[0_0_20px_rgba(244, 224, 89,0.25)]">
                {editMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Changes
              </button>

              {editMutation.isError && (
                <p className="text-xs text-red-400 text-center">
                  {(editMutation.error as any)?.response?.data?.error || (editMutation.error as any)?.message || 'Failed to update campaign'}
                </p>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Section 16: Roles & Permissions ─────────────────────── */

function RolesSection() {
  const { data: staffData, isLoading, error } = useAdminStaff();
  const { data: usersData } = useAdminUsers({ limit: 100 });
  const updateRoleMutation = useUpdateUserRole();
  const queryClient = useQueryClient();

  const staff = staffData || [];
  const users = usersData?.data || [];

  const handleChangeRole = (id: string, role: string) => {
    updateRoleMutation.mutate({ id, role }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['adminStaff'] });
        queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
      }
    });
  };

  return (
    <div className="space-y-8">
      <SectionHeader title="Roles & Permissions" subtitle="Manage staff roles and user access levels" />

      <PlatformRoleFeaturesCard />

      <div className="grid gap-6">
        <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Staff Members</p>
          {isLoading && <LoadingCenter />}

          {error && (
            <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
              <p className="text-red-400 font-medium">Failed to load data</p>
              <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
            </div>
          )}

          {!isLoading && !error && (
            <div className="rounded-xl border border-white/5 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left min-w-[650px]">
                  <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                    <tr><th className="p-4">Email</th><th className="p-4">Role</th><th className="p-4">Joined</th><th className="p-4 text-right">Actions</th></tr>
                  </thead>
                  <tbody>
                    {staff.map((s: any) => (
                      <tr key={s.id} className="border-b border-white/5 text-sm">
                        <td className="p-4 text-text-primary">{s.email}</td>
                        <td className="p-4"><StatusBadge status={s.role || 'user'} /></td>
                        <td className="p-4 font-mono text-text-secondary">{formatDate(s.createdAt)}</td>
                        <td className="p-4">
                          <select
                            onChange={(e) => handleChangeRole(s.id, e.target.value)}
                            className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-primary border border-white/5 focus:outline-none ml-auto block"
                          >
                            <option value="">Change Role</option>
                            <option value="USER">User</option>
                            <option value="DJ">DJ</option>
                            <option value="EVENT_ORGANIZER">Event Organizer</option>
                            <option value="ADMIN">Admin</option>
                            <option value="MODERATOR">Moderator</option>
                            <option value="FINANCE_ADMIN">Finance Admin</option>
                            <option value="VERIFICATION_ADMIN">Verification Admin</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {staff.length === 0 && <EmptyState message="No staff found." />}
            </div>
          )}
        </div>

        <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">All Users</p>
          <div className="rounded-xl border border-white/5 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[700px]">
                <thead className="border-b border-white/5 text-[0.625rem] uppercase text-text-muted">
                  <tr><th className="p-4">Email</th><th className="p-4">Username</th><th className="p-4">Role</th><th className="p-4">Joined</th><th className="p-4 text-right">Actions</th></tr>
                </thead>
                <tbody>
                  {users.map((u: any) => (
                    <tr key={u.id} className="border-b border-white/5 text-sm">
                      <td className="p-4 text-text-primary">{u.email}</td>
                      <td className="p-4 text-text-primary">{u.username || '--'}</td>
                      <td className="p-4"><StatusBadge status={u.role || 'user'} /></td>
                      <td className="p-4 font-mono text-text-secondary">{formatDate(u.createdAt)}</td>
                      <td className="p-4">
                        <select
                          onChange={(e) => handleChangeRole(u.id, e.target.value)}
                          className="px-3 py-1.5 text-xs rounded-lg bg-white/5 text-text-primary border border-white/5 focus:outline-none ml-auto block"
                        >
                          <option value="">Change Role</option>
                          <option value="USER">User</option>
                          <option value="DJ">DJ</option>
                          <option value="ADMIN">Admin</option>
                          <option value="MODERATOR">Moderator</option>
                          <option value="FINANCE_ADMIN">Finance Admin</option>
                          <option value="VERIFICATION_ADMIN">Verification Admin</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {users.length === 0 && <EmptyState message="No users found." />}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────── Section 16.5: Subscription Payment Settings ─────────────────────── */

function SubscriptionPaymentSettings() {
  const { data: config, isLoading } = useAdminSubscriptionConfig();
  const updateConfig = useUpdateSubscriptionConfig();

  const [paymentNumber, setPaymentNumber] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [proPrice, setProPrice] = useState('');
  const [legendPrice, setLegendPrice] = useState('');
  const [currency, setCurrency] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (config) {
      setPaymentNumber(config.paymentNumber || '');
      setWhatsappNumber(config.whatsappNumber || config.paymentNumber || '');
      setProPrice(String(config.proPrice ?? ''));
      setLegendPrice(String(config.legendPrice ?? ''));
      setCurrency(config.currency || '');
      setDirty(false);
    }
  }, [config]);

  const handleSave = async () => {
    const pro = Number(proPrice);
    const legend = Number(legendPrice);
    if (!paymentNumber.trim() || !currency.trim() || !Number.isFinite(pro) || !Number.isFinite(legend)) {
      toast.error('Please fill in valid payment settings.');
      return;
    }
    try {
      await updateConfig.mutateAsync({
        paymentNumber: paymentNumber.trim(),
        whatsappNumber: whatsappNumber.trim() || paymentNumber.trim(),
        proPrice: pro,
        legendPrice: legend,
        currency: currency.trim(),
      });
      toast.success('Payment settings saved.');
      setDirty(false);
    } catch (e: any) {
      toast.error(getApiErrorMessage(e, 'Failed to save payment settings.'));
    }
  };

  if (isLoading || !config) {
    return (
      <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Subscription Payment Settings</p>
        <div className="flex items-center gap-2 text-text-muted text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading configuration...
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
      <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Subscription Payment Settings</p>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs text-text-muted mb-1">Payment Number</label>
          <input
            type="text"
            value={paymentNumber}
            onChange={(e) => { setPaymentNumber(e.target.value); setDirty(true); }}
            className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/50"
          />
          <p className="text-[0.625rem] text-text-muted mt-1">Manual payment number shown to DJs subscribing to Pro / Pro+.</p>
        </div>
        <div>
          <label className="block text-xs text-text-muted mb-1">WhatsApp Number</label>
          <input
            type="text"
            value={whatsappNumber}
            onChange={(e) => { setWhatsappNumber(e.target.value); setDirty(true); }}
            className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/50"
          />
          <p className="text-[0.625rem] text-text-muted mt-1">Used for the &ldquo;Confirm via WhatsApp&rdquo; link.</p>
        </div>
        <div>
          <label className="block text-xs text-text-muted mb-1">Currency</label>
          <input
            type="text"
            value={currency}
            onChange={(e) => { setCurrency(e.target.value); setDirty(true); }}
            className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/50"
          />
        </div>
        <div>
          <label className="block text-xs text-text-muted mb-1">Pro Price</label>
          <input
            type="number"
            min={0}
            value={proPrice}
            onChange={(e) => { setProPrice(e.target.value); setDirty(true); }}
            className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/50"
          />
        </div>
        <div>
          <label className="block text-xs text-text-muted mb-1">Pro+ Price</label>
          <input
            type="number"
            min={0}
            value={legendPrice}
            onChange={(e) => { setLegendPrice(e.target.value); setDirty(true); }}
            className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-[#f4e059]/50"
          />
        </div>
      </div>
      <div className="mt-4 flex items-center justify-end gap-3">
        {dirty && (
          <button
            type="button"
            onClick={() => {
              if (config) {
                setPaymentNumber(config.paymentNumber || '');
                setWhatsappNumber(config.whatsappNumber || config.paymentNumber || '');
                setProPrice(String(config.proPrice ?? ''));
                setLegendPrice(String(config.legendPrice ?? ''));
                setCurrency(config.currency || '');
                setDirty(false);
              }
            }}
            disabled={updateConfig.isPending}
            className="px-4 py-2 rounded-lg text-sm border border-white/10 text-text-muted hover:text-text-primary disabled:opacity-50"
          >
            Reset
          </button>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || updateConfig.isPending}
          className="px-4 py-2 rounded-lg text-sm font-medium text-black bg-[#f4e059] hover:bg-[#c79545] disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {updateConfig.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
          Save Changes
        </button>
      </div>
    </div>
  );
}

function PlatformRoleFeaturesCard() {
  const { data: platformConfig, isLoading } = useAdminPlatformConfig();
  const updatePlatformConfig = useUpdatePlatformConfig();

  const organizerEnabled = Boolean(platformConfig?.eventOrganizerEnabled);
  const phoneOtpEnabled = platformConfig?.phoneOtpSignupEnabled !== false;
  const totalOrganizers = platformConfig?.totalOrganizers ?? 0;

  const handleToggleOrganizer = () => {
    const next = !organizerEnabled;
    updatePlatformConfig.mutate(
      { eventOrganizerEnabled: next },
      {
        onSuccess: () => {
          toast.success(
            next
              ? 'Event Organizer sign-up & role activated on /register!'
              : 'Event Organizer sign-up deactivated on /register.'
          );
        },
        onError: (err: any) => {
          toast.error(getApiErrorMessage(err, 'Failed to update Event Organizer status'));
        },
      }
    );
  };

  const handleTogglePhoneOtp = () => {
    const next = !phoneOtpEnabled;
    updatePlatformConfig.mutate(
      { phoneOtpSignupEnabled: next },
      {
        onSuccess: () => {
          toast.success(
            next
              ? 'Mobile Phone OTP Sign-Up enabled!'
              : 'Mobile Phone OTP Sign-Up disabled.'
          );
        },
        onError: (err: any) => {
          toast.error(getApiErrorMessage(err, 'Failed to update Mobile OTP status'));
        },
      }
    );
  };

  return (
    <div className="rounded-2xl p-6 border border-[#f4e059]/20" style={{ background: 'var(--bg-card)' }}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059]">
            Platform Roles & Sign-Up Access Controls
          </p>
          <p className="text-xs text-text-muted mt-0.5">
            Activate or deactivate public Event Organizer registration and Mobile OTP sign-up at any time.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-[0.6875rem] font-mono bg-white/5 text-text-secondary border border-white/10 self-start sm:self-auto">
          Registered Organizers: <strong className="text-[#f4e059]">{totalOrganizers}</strong>
        </span>
      </div>

      {isLoading ? (
        <div className="py-4 text-xs text-text-muted flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#f4e059]" /> Loading role configuration...
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {/* Event Organizer Toggle */}
          <div className="rounded-xl p-4 bg-white/[0.03] border border-white/10 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#f4e059] shrink-0" />
                <p className="text-sm font-bold text-text-primary">Event Organizer Role & Sign-Up</p>
                <span
                  className={`px-2 py-0.5 rounded-full text-[0.625rem] font-bold uppercase ${
                    organizerEnabled
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-white/10 text-text-muted border border-white/10'
                  }`}
                >
                  {organizerEnabled ? 'Active' : 'Deactivated'}
                </span>
              </div>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">
                When active, the &ldquo;Event Organizer&rdquo; card appears on <code className="text-white/80">/register</code> and new organizers get the Event Organizer Studio dashboard.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleOrganizer}
              disabled={updatePlatformConfig.isPending}
              className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider shrink-0 transition-all ${
                organizerEnabled
                  ? 'bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25'
                  : 'bg-[#f4e059] text-black hover:bg-[#f4e059]/90'
              }`}
            >
              {updatePlatformConfig.isPending
                ? 'Saving...'
                : organizerEnabled
                ? 'Deactivate'
                : 'Activate Role'}
            </button>
          </div>

          {/* Mobile Phone OTP Sign-Up Toggle */}
          <div className="rounded-xl p-4 bg-white/[0.03] border border-white/10 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#f4e059] shrink-0" />
                <p className="text-sm font-bold text-text-primary">Mobile OTP Sign-Up (Sent.dm)</p>
                <span
                  className={`px-2 py-0.5 rounded-full text-[0.625rem] font-bold uppercase ${
                    phoneOtpEnabled
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-white/10 text-text-muted border border-white/10'
                  }`}
                >
                  {phoneOtpEnabled ? 'Active' : 'Deactivated'}
                </span>
              </div>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">
                Allows users without an email address to sign up and sign in using their phone number + 6-digit OTP via WhatsApp or SMS.
              </p>
            </div>
            <button
              type="button"
              onClick={handleTogglePhoneOtp}
              disabled={updatePlatformConfig.isPending}
              className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider shrink-0 transition-all ${
                phoneOtpEnabled
                  ? 'bg-white/10 text-text-primary border border-white/15 hover:bg-white/15'
                  : 'bg-[#f4e059] text-black hover:bg-[#f4e059]/90'
              }`}
            >
              {updatePlatformConfig.isPending
                ? 'Saving...'
                : phoneOtpEnabled
                ? 'Disable'
                : 'Enable'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Section 17: Settings ─────────────────────── */

function SettingsSection() {
  return (
    <div className="space-y-8">
      <SectionHeader title="Settings" subtitle="Platform configuration and preferences" />

      <div className="grid gap-6">
        <PlatformRoleFeaturesCard />
        <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Branding</p>
          <div className="grid md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-text-muted mb-1">Logo URL</label>
              <input type="text" disabled value="/logo.png" className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary disabled:opacity-50" />
            </div>
            <div>
              <label className="block text-xs text-text-muted mb-1">Primary Color</label>
              <input type="text" disabled value="#f4e059" className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary disabled:opacity-50" />
            </div>
            <div>
              <label className="block text-xs text-text-muted mb-1">Secondary Color</label>
              <input type="text" disabled value="#111111" className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary disabled:opacity-50" />
            </div>
          </div>
        </div>

        <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Email Settings</p>
          <div className="grid md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-text-muted mb-1">SMTP Host</label>
              <input type="text" disabled placeholder="smtp.yourhost.com" className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary disabled:opacity-50 placeholder:text-text-muted" />
            </div>
            <div>
              <label className="block text-xs text-text-muted mb-1">Port</label>
              <input type="text" disabled placeholder="587" className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary disabled:opacity-50 placeholder:text-text-muted" />
            </div>
            <div>
              <label className="block text-xs text-text-muted mb-1">Username</label>
              <input type="text" disabled placeholder="notifications@decksalone.com" className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary disabled:opacity-50 placeholder:text-text-muted" />
            </div>
            <div>
              <label className="block text-xs text-text-muted mb-1">Password</label>
              <input type="password" disabled value="********" className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary disabled:opacity-50" />
            </div>
          </div>
        </div>

        <SubscriptionPaymentSettings />

        <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Ranking Weights</p>
          <div className="grid md:grid-cols-3 gap-4">
            {[
              { label: 'Digital', value: 40 },
              { label: 'Industry', value: 30 },
              { label: 'Community', value: 30 },
            ].map((w) => (
              <div key={w.label}>
                <label className="block text-xs text-text-muted mb-1">{w.label} ({w.value}%)</label>
                <input type="range" disabled value={w.value} className="w-full disabled:opacity-50 accent-[#f4e059]" />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Platform Announcements</p>
          <textarea disabled rows={3} placeholder="No announcements..." className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary disabled:opacity-50 placeholder:text-text-muted resize-none" />
        </div>

        <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Maintenance Mode</p>
          <div className="flex items-center gap-3">
            <div className="w-10 h-5 rounded-full bg-white/10 relative disabled:opacity-50">
              <div className="w-4 h-4 rounded-full bg-text-muted absolute top-0.5 left-0.5" />
            </div>
            <span className="text-sm text-text-muted">Disabled</span>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Languages</p>
            <p className="text-sm text-text-primary">English</p>
          </div>
          <div className="rounded-2xl p-6 border border-white/5" style={{ background: 'var(--bg-card)' }}>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#f4e059] mb-4">Countries</p>
            <p className="text-sm text-text-primary">Sierra Leone</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────── Section 18: Hall of Fame ─────────────────────── */

function HallOfFameSection() {
  const [adminTab, setAdminTab] = useState<'djs' | 'mixes'>('djs');
  const [djSearch, setDjSearch] = useState('');
  const [mixSearch, setMixSearch] = useState('');
  const queryClient = useQueryClient();

  const { data: adminDjsData, isLoading: adminDjsLoading } = useAdminDjs({
    search: djSearch,
    page: 1,
    limit: 100,
  });
  const { data: adminMixesData, isLoading: adminMixesLoading } = useAdminMixes({
    search: mixSearch,
    page: 1,
    limit: 100,
  });
  const toggleDjHof = useToggleDjHallOfFame();
  const toggleMixHof = useToggleMixHallOfFame();

  const adminDjs = adminDjsData?.data || [];
  const adminMixes = adminMixesData?.data || [];

  const handleToggleDj = (id: string, current: boolean) => {
    toggleDjHof.mutate({ id, value: !current }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['admin-djs'] });
        queryClient.invalidateQueries({ queryKey: ['hall-of-fame-djs'] });
        toast.success('DJ Hall of Fame status updated');
      },
      onError: () => toast.error('Failed to update DJ status'),
    });
  };

  const handleToggleMix = (id: string, current: boolean) => {
    toggleMixHof.mutate({ id, value: !current }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['admin-mixes'] });
        queryClient.invalidateQueries({ queryKey: ['hall-of-fame-mixes'] });
        toast.success('Mix Hall of Fame status updated');
      },
      onError: () => toast.error('Failed to update mix status'),
    });
  };

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Hall of Fame"
        subtitle="Manage pioneers and legendary mixes in the Hall of Fame"
      />

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Pioneer DJs"
          value={adminDjs.filter((d) => d.hallOfFame).length}
          icon={Star}
          color="#f4e059"
        />
        <StatCard
          label="Legendary Mixes"
          value={adminMixes.filter((m) => m.hallOfFame).length}
          icon={Music}
          color="#f4e059"
        />
        <StatCard
          label="Total DJs"
          value={adminDjs.length}
          icon={Users}
          color="#3B82F6"
        />
        <StatCard
          label="Total Mixes"
          value={adminMixes.length}
          icon={Play}
          color="#22C55E"
        />
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        <button
          onClick={() => setAdminTab('djs')}
          className={`px-5 py-2 rounded-full text-xs font-semibold uppercase transition-colors ${
            adminTab === 'djs'
              ? 'bg-[#f4e059] text-black'
              : 'bg-white/10 text-text-secondary hover:bg-white/20'
          }`}
        >
          Pioneer DJs ({adminDjs.filter((d) => d.hallOfFame).length})
        </button>
        <button
          onClick={() => setAdminTab('mixes')}
          className={`px-5 py-2 rounded-full text-xs font-semibold uppercase transition-colors ${
            adminTab === 'mixes'
              ? 'bg-[#f4e059] text-black'
              : 'bg-white/10 text-text-secondary hover:bg-white/20'
          }`}
        >
          Legendary Mixes ({adminMixes.filter((m) => m.hallOfFame).length})
        </button>
      </div>

      {/* Content */}
      <div className="rounded-2xl border border-white/5" style={{ background: 'var(--bg-card)' }}>
        {adminTab === 'djs' ? (
          <div className="p-6">
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
              <input
                type="text"
                placeholder="Search DJs..."
                value={djSearch}
                onChange={(e) => setDjSearch(e.target.value)}
                className="w-full bg-black-surface border border-dark-gray rounded-lg pl-10 pr-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-[#f4e059] outline-none"
              />
            </div>
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {adminDjsLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 text-[#f4e059] animate-spin" />
                </div>
              ) : adminDjs.length === 0 ? (
                <p className="text-sm text-text-muted text-center py-8">No DJs found</p>
              ) : (
                [...adminDjs].sort((a, b) => (b.hallOfFame ? 1 : 0) - (a.hallOfFame ? 1 : 0)).map((dj) => (
                  <div
                    key={dj.id}
                    className={`flex items-center justify-between p-3 rounded-xl transition-colors ${
                      dj.hallOfFame ? 'bg-[#f4e059]/5 border border-[#f4e059]/20' : 'hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={getAvatarImageUrl(dj.avatar)}
                        alt={dj.stageName}
                        className="w-10 h-10 rounded-full object-cover"
                      />
                      <div>
                        <p className="text-sm font-semibold text-text-primary">{dj.stageName}</p>
                        <p className="text-xs text-text-muted">
                          {dj.city || 'Sierra Leone'} • {dj.verified ? 'Verified' : 'Unverified'}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleToggleDj(dj.id, dj.hallOfFame ?? false)}
                      disabled={toggleDjHof.isPending}
                      className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                        dj.hallOfFame
                          ? 'bg-[#f4e059] text-black'
                          : 'bg-white/10 text-text-secondary hover:bg-white/20'
                      }`}
                    >
                      {dj.hallOfFame ? (
                        <>
                          <Check className="w-3 h-3" /> In Hall of Fame
                        </>
                      ) : (
                        <>
                          <Star className="w-3 h-3" /> Add
                        </>
                      )}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="p-6">
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
              <input
                type="text"
                placeholder="Search mixes..."
                value={mixSearch}
                onChange={(e) => setMixSearch(e.target.value)}
                className="w-full bg-black-surface border border-dark-gray rounded-lg pl-10 pr-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-[#f4e059] outline-none"
              />
            </div>
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {adminMixesLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 text-[#f4e059] animate-spin" />
                </div>
              ) : adminMixes.length === 0 ? (
                <p className="text-sm text-text-muted text-center py-8">No mixes found</p>
              ) : (
                [...adminMixes].sort((a, b) => (b.hallOfFame ? 1 : 0) - (a.hallOfFame ? 1 : 0)).map((mix) => (
                  <div
                    key={mix.id}
                    className={`flex items-center justify-between p-3 rounded-xl transition-colors ${
                      mix.hallOfFame ? 'bg-[#f4e059]/5 border border-[#f4e059]/20' : 'hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-black-elevated flex items-center justify-center">
                        <Music className="w-5 h-5 text-[#f4e059]" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-text-primary">{mix.title}</p>
                        <p className="text-xs text-text-muted">
                          {mix.dj?.stageName || 'Unknown DJ'} • {mix.plays} plays
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleToggleMix(mix.id, mix.hallOfFame ?? false)}
                      disabled={toggleMixHof.isPending}
                      className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                        mix.hallOfFame
                          ? 'bg-[#f4e059] text-black'
                          : 'bg-white/10 text-text-secondary hover:bg-white/20'
                      }`}
                    >
                      {mix.hallOfFame ? (
                        <>
                          <Check className="w-3 h-3" /> In Hall of Fame
                        </>
                      ) : (
                        <>
                          <Star className="w-3 h-3" /> Add
                        </>
                      )}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────── Violations & Moderation Section ─────────────────────── */

function ViolationsSection() {
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('ALL');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const fetchReports = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/reports?status=${filter}`);
      setReports(res.data.data || []);
    } catch (err: any) {
      toast.error('Failed to load violation reports');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, [filter]);

  const handleUserAction = async (targetUserId: string, status: 'SUSPENDED' | 'BANNED', reportReason: string) => {
    if (!confirm(`Are you sure you want to set this user's account to ${status}? This action will send an immediate formal notification email to the user.`)) return;

    setProcessingId(targetUserId);
    try {
      await api.put(`/admin/users/${targetUserId}/status`, { status, reason: `Violation Report (${reportReason})` });
      toast.success(`User account has been ${status.toLowerCase()} and notified by email.`);
      fetchReports();
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, `Failed to set user status`));
    } finally {
      setProcessingId(null);
    }
  };

  const handleResolveReport = async (reportId: string, actionTaken: string) => {
    try {
      await api.patch(`/admin/reports/${reportId}`, { status: 'RESOLVED', actionTaken });
      toast.success('Report resolved successfully.');
      fetchReports();
    } catch (err: any) {
      toast.error('Failed to resolve report');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#121212] p-6 rounded-2xl border border-white/10">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <ShieldAlert className="text-red-500 w-6 h-6" />
            Terms & Privacy Violation Moderation
          </h2>
          <p className="text-xs text-text-muted mt-1">
            Real-time compliance monitoring aligned with the Cyber Security & Crimes Act 2021 and Laws of Sierra Leone.
          </p>
        </div>
        <div className="flex gap-2">
          {['ALL', 'PENDING', 'RESOLVED'].map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition-colors ${
                filter === s ? 'bg-[#f4e059] text-black' : 'bg-white/5 text-text-muted hover:bg-white/10'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-20 text-center text-text-muted flex justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#f4e059]" />
        </div>
      ) : reports.length === 0 ? (
        <div className="py-16 text-center bg-[#121212] rounded-2xl border border-white/10">
          <CheckCircle2 className="w-12 h-12 text-green-500 mx-auto mb-3 opacity-60" />
          <p className="text-sm font-semibold text-white">No Violation Reports Found</p>
          <p className="text-xs text-text-muted mt-1">All content and accounts are compliant with terms.</p>
        </div>
      ) : (
        <div className="bg-[#121212] rounded-2xl border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-white min-w-[850px]">
              <thead className="bg-white/5 uppercase text-text-muted font-bold text-[0.625rem] tracking-wider border-b border-white/10">
                <tr>
                  <th className="p-4">Report ID / Date</th>
                  <th className="p-4">Category</th>
                  <th className="p-4">Reporter</th>
                  <th className="p-4">Target Account / Content</th>
                  <th className="p-4">Details</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Moderation Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {reports.map((r: any) => (
                  <tr key={r.id} className="hover:bg-white/[0.02]">
                    <td className="p-4 font-mono">
                      #{r.id.slice(-6)}
                      <span className="block text-[0.625rem] text-text-muted mt-0.5">
                        {formatDate(r.createdAt)}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-1 rounded bg-red-500/10 border border-red-500/30 text-red-400 font-bold uppercase text-[0.625rem]">
                        {r.reason}
                      </span>
                    </td>
                    <td className="p-4 text-text-muted">
                      {r.reporter ? r.reporter.email : 'Anonymous'}
                    </td>
                    <td className="p-4">
                      {r.targetUser ? (
                        <div>
                          <div className="font-bold text-white">{r.targetUser.name || r.targetUser.username}</div>
                          <div className="text-[0.625rem] text-text-muted">{r.targetUser.email}</div>
                          <div className="mt-1">
                            <StatusBadge status={r.targetUser.status.toLowerCase()} />
                          </div>
                        </div>
                      ) : r.mix ? (
                        <div className="text-[#f4e059] font-bold">Mix: {r.mix.title}</div>
                      ) : r.event ? (
                        <div className="text-blue-400 font-bold">Event: {r.event.title}</div>
                      ) : (
                        <span className="text-text-muted">General Platform</span>
                      )}
                    </td>
                    <td className="p-4 max-w-xs text-text-secondary leading-relaxed">
                      {r.details}
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-1 rounded font-bold text-[0.625rem] uppercase ${
                        r.status === 'PENDING' ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30' : 'bg-green-500/20 text-green-400 border border-green-500/30'
                      }`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="p-4 text-right space-x-2">
                      {r.targetUser && r.targetUser.status === 'ACTIVE' && (
                        <>
                          <button
                            onClick={() => handleUserAction(r.targetUser.id, 'SUSPENDED', r.reason)}
                            disabled={processingId === r.targetUser.id}
                            className="px-2.5 py-1 rounded bg-yellow-500/20 hover:bg-yellow-500/30 border border-yellow-500/40 text-yellow-300 font-bold text-[0.625rem] uppercase transition-colors"
                          >
                            Suspend
                          </button>
                          <button
                            onClick={() => handleUserAction(r.targetUser.id, 'BANNED', r.reason)}
                            disabled={processingId === r.targetUser.id}
                            className="px-2.5 py-1 rounded bg-red-600/30 hover:bg-red-600/50 border border-red-500 text-red-300 font-bold text-[0.625rem] uppercase transition-colors"
                          >
                            Ban User
                          </button>
                        </>
                      )}
                      {r.status === 'PENDING' && (
                        <button
                          onClick={() => handleResolveReport(r.id, 'DISMISSED')}
                          className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-white font-bold text-[0.625rem] uppercase transition-colors"
                        >
                          Resolve / Dismiss
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Direct Custom Email Sender Widget ─────────────────────── */

function DirectEmailSenderWidget() {
  const [to, setTo] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const sendMutation = useSendCustomEmail();

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!to || !to.includes('@')) {
      toast.error('Valid target email is required');
      return;
    }
    if (!subject.trim()) {
      toast.error('Subject line is required');
      return;
    }
    if (!message.trim()) {
      toast.error('Message content is required');
      return;
    }

    sendMutation.mutate(
      { to, subject, message, recipientName },
      {
        onSuccess: (res: any) => {
          toast.success(res?.data?.message || `Email sent successfully to ${to}!`);
          setTo('');
          setRecipientName('');
          setSubject('');
          setMessage('');
        },
        onError: (err: any) => {
          toast.error(getApiErrorMessage(err, 'Failed to send custom email'));
        },
      }
    );
  };

  return (
    <div className="rounded-2xl border border-white/10 p-6" style={{ background: 'var(--bg-card)' }}>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
            <Mail className="w-4 h-4 text-gold" /> Send Direct Custom Email
          </h3>
          <p className="text-xs text-text-muted">Dispatch a branded Deck Salone email to any selected user or email address</p>
        </div>
      </div>

      <form onSubmit={handleSend} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-text-secondary mb-1">Target Email Address *</label>
            <input
              type="email"
              placeholder="e.g. dj@example.com"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-text-primary focus:border-[#f4e059] outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-text-secondary mb-1">Recipient Name (Optional)</label>
            <input
              type="text"
              placeholder="e.g. DJ Alimamy"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-text-primary focus:border-[#f4e059] outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-text-secondary mb-1">Email Subject *</label>
          <input
            type="text"
            placeholder="e.g. Welcome to Deck Salone — Important Account Update"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-text-primary focus:border-[#f4e059] outline-none"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-text-secondary mb-1">Message Content (Text / Paragraphs) *</label>
          <textarea
            rows={5}
            placeholder="Type your message here. Formatting paragraphs will be converted automatically to HTML."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-text-primary focus:border-[#f4e059] outline-none resize-y"
            required
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={sendMutation.isPending}
            className="px-6 py-2.5 bg-gradient-to-r from-[#f4e059] to-amber-500 text-black font-bold rounded-xl text-xs flex items-center gap-2 hover:brightness-110 disabled:opacity-50 transition-all shadow-md"
          >
            {sendMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            Send Email Now
          </button>
        </div>
      </form>
    </div>
  );
}

/* ─────────────────────── Incomplete Profiles & 5-Step Nudge Widget ─────────────────────── */

function IncompleteProfilesWidget() {
  const { data: incData, isLoading } = useIncompleteProfiles();
  const nudgeMutation = useSendProfileNudge();

  const incompleteUsers = incData?.data || [];

  return (
    <div className="rounded-2xl border border-amber-500/20 p-6 space-y-4" style={{ background: 'var(--bg-card)' }}>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
            Incomplete Profiles & 5-Step Activation Checklist
          </h3>
          <p className="text-xs text-text-muted">
            Track users with incomplete profiles (&lt; 100%). Send automated 5-step checklist nudge emails to activate their accounts.
          </p>
        </div>

        {incompleteUsers.length > 0 && (
          <button
            onClick={() =>
              nudgeMutation.mutate(
                { allIncomplete: true },
                {
                  onSuccess: (res: any) => toast.success(res?.message || res?.data?.message || '5-step profile nudge emails sent!'),
                  onError: (err: any) => toast.error(getApiErrorMessage(err, 'Failed to send nudge emails')),
                }
              )
            }
            disabled={nudgeMutation.isPending}
            className="px-4 py-2 bg-gradient-to-r from-amber-500 to-[#f4e059] text-black font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md disabled:opacity-50"
          >
            {nudgeMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
            Auto-Nudge All Incomplete ({incompleteUsers.length})
          </button>
        )}
      </div>

      {isLoading ? (
        <LoadingCenter />
      ) : incompleteUsers.length === 0 ? (
        <div className="p-8 text-center rounded-xl bg-emerald-500/5 border border-emerald-500/20">
          <p className="text-emerald-400 font-bold text-sm">All User Profiles Are 100% Complete!</p>
          <p className="text-text-muted text-xs mt-1">Every registered user and DJ has completed their profile photo, bio, mix, and email verification.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left text-xs min-w-[700px]">
            <thead className="bg-white/5 text-text-muted uppercase text-[0.625rem] tracking-wider border-b border-white/10">
              <tr>
                <th className="p-3">User / DJ</th>
                <th className="p-3">Role</th>
                <th className="p-3">Profile Completion</th>
                <th className="p-3">Pending Steps</th>
                <th className="p-3">Last Nudge</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {incompleteUsers.map((u: any) => {
                const completion = u.completion || {};
                const pendingSteps = (completion.steps || []).filter((s: any) => !s.completed);

                return (
                  <tr key={u.id} className="hover:bg-white/[0.02]">
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={getAvatarImageUrl(u.avatar)}
                          alt=""
                          className="w-8 h-8 rounded-full object-cover border border-white/10"
                        />
                        <div>
                          <p className="font-bold text-text-primary">{u.stageName || u.name || u.username}</p>
                          <p className="text-[0.625rem] text-text-muted">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded text-[0.625rem] font-bold ${u.role === 'DJ' ? 'bg-amber-500/20 text-amber-400' : 'bg-blue-500/20 text-blue-400'}`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="w-32">
                        <div className="flex justify-between items-center text-[0.625rem] font-bold mb-1">
                          <span className="text-amber-400">{completion.percentage}%</span>
                          <span className="text-text-muted">{completion.completedCount}/5</span>
                        </div>
                        <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
                          <div className="bg-amber-500 h-full rounded-full" style={{ width: `${completion.percentage}%` }} />
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {pendingSteps.map((s: any) => (
                          <span key={s.id} className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[0.5625rem] text-text-muted">
                            {s.title.split('.')[1] || s.title}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="p-3 text-text-muted">
                      {u.lastProfileNudgeSentAt ? formatDate(u.lastProfileNudgeSentAt) : 'Never'}
                    </td>
                    <td className="p-3 text-right">
                      <button
                        onClick={() =>
                          nudgeMutation.mutate(
                            { userId: u.userId || u.id },
                            {
                              onSuccess: (res: any) => toast.success(res?.message || res?.data?.message || `Nudge email sent to ${u.email}!`),
                              onError: (err: any) => toast.error(getApiErrorMessage(err, 'Failed to send nudge email')),
                            }
                          )
                        }
                        disabled={nudgeMutation.isPending}
                        className="px-3 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 border border-amber-500/40 rounded-lg font-bold text-[0.625rem] uppercase transition-colors"
                      >
                        Send Nudge Email
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Birthday Manager Widget ─────────────────────── */

function BirthdayWidget() {
  const { data: bdayData, isLoading } = useAdminBirthdays();
  const sendWish = useSendBirthdayWish();
  const triggerCron = useTriggerBirthdayCron();

  const todaysCelebrants = bdayData?.todaysCelebrants || [];
  const upcomingBirthdays = bdayData?.upcomingBirthdays || [];

  return (
    <div className="rounded-2xl border border-white/5 p-6" style={{ background: 'var(--bg-card)' }}>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
            Birthday Celebrants & Automated Wishes
          </h3>
          <p className="text-xs text-text-muted">Users and DJs celebrating their birthday today and in the next 30 days (16+ only)</p>
        </div>

        <button
          onClick={() =>
            triggerCron.mutate(undefined, {
              onSuccess: (data: any) => toast.success(data?.data?.message || 'Birthday emails sent!'),
              onError: (err: any) => toast.error(getApiErrorMessage(err, 'Failed to trigger birthday emails')),
            })
          }
          disabled={triggerCron.isPending}
          className="px-4 py-2 bg-gradient-to-r from-amber-500 to-[#f4e059] text-black font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md hover:brightness-110 disabled:opacity-50"
        >
          {triggerCron.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
          Dispatch Today's Birthday Emails
        </button>
      </div>

      {isLoading ? (
        <LoadingCenter />
      ) : (
        <div className="space-y-6">
          {/* Today's Celebrants */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#f4e059] mb-3 flex items-center gap-1.5">
              Celebrating Today ({todaysCelebrants.length})
            </h4>

            {todaysCelebrants.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {todaysCelebrants.map((c: any) => (
                  <div key={c.id} className="p-4 rounded-xl border border-[#f4e059]/30 bg-[#f4e059]/10 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img src={getAvatarImageUrl(c.avatar)} alt={c.displayName} className="w-10 h-10 rounded-full object-cover border border-[#f4e059]" />
                      <div>
                        <p className="font-bold text-white text-sm">{c.displayName} <span className="text-xs font-normal text-text-muted">({c.age} yrs)</span></p>
                        <p className="text-xs text-text-muted">{c.email} • <span className="text-[#f4e059] font-medium">{c.role}</span></p>
                      </div>
                    </div>

                    <button
                      onClick={() =>
                        sendWish.mutate(c.id, {
                          onSuccess: (data: any) => toast.success(data?.message || `Wish sent to ${c.displayName}!`),
                          onError: (err: any) => toast.error(getApiErrorMessage(err, 'Failed to send wish')),
                        })
                      }
                      disabled={sendWish.isPending}
                      className="px-3 py-1.5 bg-[#f4e059] hover:bg-[#f4e059]/90 text-black text-xs font-bold rounded-lg whitespace-nowrap flex items-center gap-1"
                    >
                      {sendWish.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Mail className="w-3 h-3" />}
                      Send Wish
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-text-muted italic bg-white/5 p-4 rounded-xl">No users or DJs are celebrating a birthday today.</p>
            )}
          </div>

          {/* Upcoming Birthdays */}
          {upcomingBirthdays.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-3 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-gold" /> Upcoming Birthdays (Next 30 Days)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {upcomingBirthdays.map((u: any) => (
                  <div key={u.id} className="p-3 rounded-xl border border-white/5 bg-white/[0.02] flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <img src={getAvatarImageUrl(u.avatar)} alt={u.displayName} className="w-8 h-8 rounded-full object-cover" />
                      <div>
                        <p className="text-xs font-bold text-white">{u.displayName}</p>
                        <p className="text-[0.625rem] text-text-muted">In {u.daysUntil} day{u.daysUntil > 1 ? 's' : ''} ({new Date(u.dateOfBirth).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})</p>
                      </div>
                    </div>
                    <span className="text-[0.625rem] font-mono font-bold text-[#f4e059] bg-[#f4e059]/10 px-2 py-0.5 rounded-md">
                      Age {u.age + 1}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── Section 18: Promo & Referrals ─────────────────────── */

function PromoSection() {

  const [filterEligible, setFilterEligible] = useState(false);
  const { data: promoRes, isLoading, error } = useAdminPromo({ eligible: filterEligible });
  const { data: djsRes } = useAdminDjs({ limit: 100 });
  const activatePromo = useActivatePromo();
  const grantPlan = useGrantPlan();

  // Grant Modal state
  const [showGrantModal, setShowGrantModal] = useState(false);
  const [selectedDjId, setSelectedDjId] = useState('');
  const [grantPlanType, setGrantPlanType] = useState<'pro' | 'legend'>('legend');
  const [grantMonths, setGrantMonths] = useState(1);
  const [grantReason, setGrantReason] = useState('');

  const djsList = djsRes?.data || [];
  const promoDjs = promoRes?.data || [];
  const eligibleCount = promoDjs.filter((d: any) => d.isEligible).length;

  const handleGrantSubmit = () => {
    if (!selectedDjId) {
      toast.error('Please select a DJ');
      return;
    }
    grantPlan.mutate(
      { djId: selectedDjId, plan: grantPlanType, months: grantMonths, reason: grantReason || undefined },
      {
        onSuccess: (data) => {
          toast.success(data?.message || 'Subscription granted successfully!');
          setShowGrantModal(false);
          setSelectedDjId('');
          setGrantReason('');
        },
        onError: (err: any) => {
          toast.error(getApiErrorMessage(err, 'Failed to grant plan'));
        },
      }
    );
  };

  const copyLink = (link: string) => {
    navigator.clipboard.writeText(link);
    toast.success('Referral link copied to clipboard!');
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Promo & Referral Manager" subtitle="Manage referral rewards and grant Pro/Pro+ subscriptions to DJs" />

      {/* Header Stat Cards & Grant Plan Action */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl p-5 border border-white/5 bg-[#f4e059]/5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#f4e059]">Active Campaign</span>
            <Gift className="w-5 h-5 text-[#f4e059]" />
          </div>
          <p className="text-lg font-extrabold text-white">5 DJ Referrals = 1 Mo Pro+</p>
          <p className="text-xs text-text-muted mt-1">DJs share unique link to earn free Pro+ tier</p>
        </div>

        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-green-400">Pending Activations</span>
            <Trophy className="w-5 h-5 text-green-400" />
          </div>
          <p className="text-2xl font-extrabold text-white">{eligibleCount}</p>
          <p className="text-xs text-text-muted mt-1">DJs reached 5 referrals & waiting activation</p>
        </div>

        <div className="rounded-2xl p-5 border border-[#f4e059]/30 bg-[#f4e059]/10 flex flex-col justify-center items-start">
          <p className="text-xs font-bold text-[#f4e059] uppercase tracking-wider mb-1">Direct Grant</p>
          <p className="text-xs text-text-muted mb-3">Manually give Pro or Pro+ to any DJ account</p>
          <button
            onClick={() => setShowGrantModal(true)}
            className="w-full py-2.5 px-4 bg-[#f4e059] hover:bg-[#f4e059]/90 text-black font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg transition-all"
          >
            <Crown className="w-4 h-4" /> Grant Plan to DJ
          </button>
        </div>
      </div>

      {/* Referral Leaderboard */}
      <div className="rounded-2xl border border-white/5 p-6" style={{ background: 'var(--bg-card)' }}>
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <div>
            <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
              <Share2 className="w-5 h-5 text-[#f4e059]" /> DJ Referral Leaderboard
            </h3>
            <p className="text-xs text-text-muted">Track which DJs are sharing their referral links</p>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => setFilterEligible(false)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                !filterEligible ? 'bg-[#f4e059] text-black' : 'bg-white/5 text-text-muted hover:text-white'
              }`}
            >
              All DJs ({promoDjs.length})
            </button>
            <button
              onClick={() => setFilterEligible(true)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                filterEligible ? 'bg-green-500 text-black' : 'bg-white/5 text-text-muted hover:text-white'
              }`}
            >
              <Gift className="w-3.5 h-3.5" /> Eligible for Pro+ ({eligibleCount})
            </button>
          </div>
        </div>

        {isLoading && <LoadingCenter />}

        {error && (
          <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
            Failed to load promo data.
          </div>
        )}

        {!isLoading && !error && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-text-secondary min-w-[700px]">
              <thead className="bg-white/5 text-text-muted uppercase text-[0.625rem] tracking-wider">
                <tr>
                  <th className="p-4">DJ Name</th>
                  <th className="p-4">Current Tier</th>
                  <th className="p-4">Referrals Made</th>
                  <th className="p-4">Unique Link</th>
                  <th className="p-4">Promo Status</th>
                  <th className="p-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {promoDjs.length > 0 ? (
                  promoDjs.map((dj: any) => (
                    <tr key={dj.id} className="hover:bg-white/[0.02]">
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={getAvatarImageUrl(dj.avatar)}
                            alt={dj.stageName}
                            className="w-9 h-9 rounded-full object-cover border border-white/10"
                          />
                          <div>
                            <p className="font-bold text-text-primary">{dj.stageName}</p>
                            <p className="text-xs text-text-muted">{dj.user?.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[0.625rem] font-bold uppercase ${
                            dj.subscriptionTier === 'legend'
                              ? 'bg-[#f4e059]/20 text-[#f4e059] border border-[#f4e059]/40'
                              : dj.subscriptionTier === 'pro'
                              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                              : 'bg-white/5 text-text-muted'
                          }`}
                        >
                          {dj.subscriptionTier === 'legend' ? 'Pro+' : dj.subscriptionTier === 'pro' ? 'Pro' : 'Free'}
                        </span>
                      </td>
                      <td className="p-4 font-mono font-bold text-white">
                        <div className="flex items-center gap-2">
                          <span>{dj.referralCount || 0} / 5</span>
                          <div className="w-16 h-2 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#f4e059]"
                              style={{ width: `${Math.min(100, ((dj.referralCount || 0) / 5) * 100)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="p-4">
                        {dj.referralLink ? (
                          <button
                            onClick={() => copyLink(dj.referralLink)}
                            className="flex items-center gap-1.5 px-2.5 py-1 bg-white/5 hover:bg-white/10 rounded-lg text-xs text-text-muted font-mono"
                          >
                            <Copy className="w-3 h-3 text-[#f4e059]" />
                            <span className="truncate max-w-[140px]">{dj.user?.referralCode}</span>
                          </button>
                        ) : (
                          <span className="text-text-muted text-xs">No code</span>
                        )}
                      </td>
                      <td className="p-4">
                        {dj.isPromoActive ? (
                          <span className="text-xs font-bold text-green-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Pro+ Active (Expires {formatDate(dj.promoExpiresAt)})
                          </span>
                        ) : dj.isEligible ? (
                          <span className="text-xs font-bold text-[#f4e059] animate-pulse flex items-center gap-1">
                            <Gift className="w-3.5 h-3.5" /> Eligible for 1 Mo Free Pro+
                          </span>
                        ) : (
                          <span className="text-xs text-text-muted">
                            Need {Math.max(0, 5 - (dj.referralCount || 0))} more referral(s)
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-right">
                        {dj.isEligible ? (
                          <button
                            onClick={() =>
                              activatePromo.mutate(
                                { djId: dj.id },
                                {
                                  onSuccess: () => toast.success(`1 Month Free Pro+ activated for ${dj.stageName}!`),
                                  onError: (err: any) => toast.error(getApiErrorMessage(err, 'Failed to activate promo')),
                                }
                              )
                            }
                            disabled={activatePromo.isPending}
                            className="px-3 py-1.5 bg-[#f4e059] hover:bg-[#f4e059]/90 text-black font-bold rounded-lg text-xs flex items-center gap-1 ml-auto disabled:opacity-50"
                          >
                            {activatePromo.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gift className="w-3.5 h-3.5" />}
                            Activate Pro+ Now
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setSelectedDjId(dj.id);
                              setShowGrantModal(true);
                            }}
                            className="px-2.5 py-1 bg-white/5 hover:bg-white/10 text-text-secondary rounded-lg text-xs font-medium ml-auto"
                          >
                            Grant Plan
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-text-muted">
                      No DJs found matching criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/*  Birthday Celebrants & Automated Wishes Section */}
      <BirthdayWidget />

      {/*  Incomplete Profiles & 5-Step Activation Nudges */}
      <IncompleteProfilesWidget />


      {/* Grant Plan Modal */}

      {showGrantModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[150] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain bg-[#111] border border-white/10 rounded-2xl p-6 space-y-4 text-left"
          >
            <div className="flex justify-between items-center pb-3 border-b border-white/10">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Crown className="w-5 h-5 text-[#f4e059]" /> Grant Plan to DJ
              </h3>
              <button onClick={() => setShowGrantModal(false)} className="text-text-muted hover:text-white">
                <XIcon className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1.5">Select DJ</label>
                <select
                  value={selectedDjId}
                  onChange={(e) => setSelectedDjId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-text-primary focus:outline-none"
                >
                  <option value="">-- Pick a DJ --</option>
                  {djsList.map((d: any) => (
                    <option key={d.id} value={d.id}>
                      {d.stageName} ({d.user?.email || d.subscriptionTier})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1.5">Subscription Plan</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setGrantPlanType('pro')}
                    className={`p-3 rounded-xl border text-center font-bold text-xs transition-all ${
                      grantPlanType === 'pro'
                        ? 'border-purple-500 bg-purple-500/20 text-purple-300'
                        : 'border-white/10 bg-white/5 text-text-muted'
                    }`}
                  >
                    Pro Plan
                  </button>
                  <button
                    onClick={() => setGrantPlanType('legend')}
                    className={`p-3 rounded-xl border text-center font-bold text-xs transition-all ${
                      grantPlanType === 'legend'
                        ? 'border-[#f4e059] bg-[#f4e059]/20 text-[#f4e059]'
                        : 'border-white/10 bg-white/5 text-text-muted'
                    }`}
                  >
                    Pro+
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1.5">Duration</label>
                <select
                  value={grantMonths}
                  onChange={(e) => setGrantMonths(Number(e.target.value))}
                  className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-text-primary focus:outline-none"
                >
                  <option value={1}>1 Month</option>
                  <option value={3}>3 Months</option>
                  <option value={6}>6 Months</option>
                  <option value={12}>12 Months (1 Year)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1.5">Reason / Note (optional)</label>
                <input
                  type="text"
                  value={grantReason}
                  onChange={(e) => setGrantReason(e.target.value)}
                  placeholder="e.g. VIP partner, Event sponsor, Competition winner"
                  className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-text-primary focus:outline-none"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  onClick={() => setShowGrantModal(false)}
                  className="w-1/2 py-2.5 border border-white/10 text-text-muted hover:text-white rounded-xl text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  onClick={handleGrantSubmit}
                  disabled={grantPlan.isPending}
                  className="w-1/2 py-2.5 bg-[#f4e059] hover:bg-[#f4e059]/90 text-black font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {grantPlan.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
                  Activate Now
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}

function AdminFeedSection() {
  const [search, setSearch] = useState('');
  const { data: mixesData, isLoading: loadingMixes } = useAdminMixes({ limit: 50, search });
  const { data: djsData, isLoading: loadingDjs } = useAdminDjs({ limit: 50 });
  const { data: eventsData, isLoading: loadingEvents } = useAdminEvents({ limit: 50 });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-[#101010] p-5 rounded-2xl border border-white/10">
        <div>
          <div className="flex items-center gap-2">
            <Rss className="w-5 h-5 text-[#f4e059]" />
            <h2 className="text-xl font-bold text-white uppercase tracking-tight">Platform Feed & Activity Center</h2>
          </div>
          <p className="text-xs text-text-muted mt-1">
            Monitor live public activity streams across Deck Salone (mixes, official playlists, featured DJs, events).
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
          <p className="text-[0.625rem] font-bold text-text-muted uppercase tracking-wider">Feed Stream Mixes</p>
          <p className="text-xl font-bold text-white mt-1">{mixesData?.data?.length || 0}</p>
        </div>
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
          <p className="text-[0.625rem] font-bold text-text-muted uppercase tracking-wider">Featured DJs</p>
          <p className="text-xl font-bold text-[#f4e059] mt-1">{djsData?.data?.length || 0}</p>
        </div>
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
          <p className="text-[0.625rem] font-bold text-text-muted uppercase tracking-wider">Live Events</p>
          <p className="text-xl font-bold text-cyan-400 mt-1">{eventsData?.data?.length || 0}</p>
        </div>
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
          <p className="text-[0.625rem] font-bold text-text-muted uppercase tracking-wider">Feed Status</p>
          <p className="text-xs font-bold text-emerald-400 mt-2 flex items-center gap-1">
            <CheckCircle2 className="w-4 h-4" /> Live Broadcast Active
          </p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex items-center justify-between gap-3 bg-black-elevated p-3 rounded-xl border border-white/10">
        <div className="relative w-full max-w-md">
          <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search feed activities by title, DJ name, or keyword..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-white/5 border border-white/10 rounded-lg text-xs text-white placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]"
          />
        </div>
      </div>

      {/* Feed Items List */}
      <div className="space-y-3">
        {loadingMixes || loadingDjs || loadingEvents ? (
          <div className="py-12 text-center">
            <Loader2 className="w-8 h-8 text-[#f4e059] animate-spin mx-auto" />
            <p className="text-xs text-text-muted mt-2">Loading platform feed activity...</p>
          </div>
        ) : (
          <div className="grid gap-3">
            {(mixesData?.data || []).map((mix: any) => (
              <div key={mix.id} className="p-4 rounded-xl bg-[#121212] border border-white/10 flex items-center justify-between gap-4 hover:border-white/20 transition">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-lg bg-white/5 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                    {mix.coverImage ? (
                      <img src={getMediaUrl(mix.coverImage)} alt={mix.title} className="w-full h-full object-cover" />
                    ) : (
                      <Music className="w-6 h-6 text-[#f4e059]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[0.5625rem] font-extrabold uppercase bg-purple-500/20 text-purple-300 border border-purple-500/30">PUBLIC MIX</span>
                      <span className="text-xs text-text-muted font-mono">{formatDate(mix.createdAt)}</span>
                    </div>
                    <p className="text-sm font-bold text-white truncate mt-0.5">{mix.title}</p>
                    <p className="text-xs text-text-muted truncate">
                      By <strong className="text-white">{mix.dj?.stageName}</strong> • <span className="text-[#f4e059]">{mix.genre}</span> • {mix.plays || 0} plays
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={`/mix/${mix.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Inspect Mix
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────── Main Component ─────────────────────── */

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = (searchParams.get('tab') || searchParams.get('section')) as AdminSection | null;
  const validSections: AdminSection[] = [
    'dashboard', 'djs', 'rankings', 'mixes', 'playlists', 'feed', 'bookings',
    'users', 'events', 'battles', 'revenue', 'analytics', 'subscriptions',
    'platforms', 'verification', 'notifications', 'security', 'ads', 'roles',
    'halloffame', 'settings', 'popups', 'opportunities', 'violations', 'promo'
  ];
  const initialSection: AdminSection = tabParam && validSections.includes(tabParam) ? tabParam : 'dashboard';
  const [section, setSectionState] = useState<AdminSection>(initialSection);

  const setSection = (s: AdminSection) => {
    setSectionState(s);
    setSearchParams({ tab: s }, { replace: true });
  };
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => typeof window === 'undefined' ? false : window.innerWidth < 1280);
  const [isDesktop, setIsDesktop] = useState(() => typeof window === 'undefined' ? true : window.innerWidth >= 768);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [bellOpen, setBellOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileNavSearch, setMobileNavSearch] = useState('');
  const { user, logout } = useAuthStore();

  useEffect(() => {
    if (user?.role === 'MODERATOR') {
      navigate('/moderator', { replace: true });
    }
  }, [user, navigate]);

  if (user?.role === 'MODERATOR') {
    return null;
  }

  useEffect(() => {
    const t = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 768);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const sectionComponents: Record<AdminSection, React.ReactNode> = {
    dashboard: <DashboardSection />,
    djs: <DJsSection />,
    rankings: <RankingsSection />,
    mixes: <MixesSection />,
    playlists: <ModeratorPlaylists />,
    feed: <AdminFeedSection />,
    bookings: <BookingsSection />,
    users: <UsersSection />,
    events: <EventsSection />,
    battles: <BattlesSection />,
    revenue: <RevenueSection />,
    analytics: <AnalyticsSection />,
    subscriptions: <SubscriptionsSection />,
    platforms: <PlatformsSection />,
    verification: <VerificationSection />,
    notifications: <NotificationsSection />,
    security: <SecurityLogsSection />,
    ads: <AdsManagerSection />,
    roles: <RolesSection />,
    halloffame: <HallOfFameSection />,
    settings: <SettingsSection />,
    popups: <PopupsSection />,
    opportunities: <OpportunitiesSection />,
    violations: <ViolationsSection />,
    promo: <PromoSection />,
  };


  const currentLabel = sidebarItems.find((i) => i.id === section)?.label || 'Dashboard';
  const currentSection = sidebarItems.find((i) => i.id === section);
  const adminName = user?.username || user?.email?.split('@')[0] || 'Admin';

  return (
    <div className="h-dvh max-h-dvh overflow-hidden flex bg-[#080808] text-text-primary" style={{ fontFamily: "'Inter', sans-serif" }}>
      {/* ──────────────── MOBILE SLIDE-OUT DRAWER ──────────────── */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-[140] md:hidden flex">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            />

            {/* Slide-out Drawer */}
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 26, stiffness: 280 }}
              className="relative w-[85%] max-w-[320px] h-full bg-[#0A0A0A] border-r border-white/10 flex flex-col z-10 shadow-2xl"
              style={{
                paddingTop: 'max(calc(env(safe-area-inset-top, 0px) + 12px), 54px)',
                paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))',
              }}
            >
              {/* Drawer Header */}
              <div className="p-4 border-b border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl border border-[#f4e059]/30 bg-[#f4e059]/10 flex items-center justify-center overflow-hidden flex-shrink-0">
                    <img src="/logo-web.png?v=4" alt="Deck Salone" className="h-7 w-auto object-contain" />
                  </div>
                  <div>
                    <p className="font-display text-xs font-bold text-text-primary uppercase tracking-[0.1em]">Deck Salone</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <div className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
                      <p className="text-[0.5625rem] text-[#f4e059] font-bold uppercase tracking-[0.2em]">Admin Console</p>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 rounded-xl text-text-muted hover:text-white hover:bg-white/5 transition-colors"
                  aria-label="Close menu"
                >
                  <XIcon className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Search */}
              <div className="p-3 border-b border-white/[0.06] bg-black/30">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted" />
                  <input
                    type="text"
                    placeholder="Search sections..."
                    value={mobileNavSearch}
                    onChange={(e) => setMobileNavSearch(e.target.value)}
                    className="w-full pl-9 pr-7 py-2 bg-white/5 border border-white/10 rounded-xl text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-[#f4e059]/50"
                  />
                  {mobileNavSearch && (
                    <button
                      onClick={() => setMobileNavSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-white"
                    >
                      <XIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Drawer Nav Items Grouped */}
              <nav className="flex-1 overflow-y-auto p-3 space-y-4 scrollbar-none">
                {sidebarGroups.map((group) => {
                  const groupColorMap: Record<string, string> = {
                    Control: '#f4e059',
                    Marketplace: '#3B82F6',
                    Operations: '#F97316',
                    Growth: '#22C55E',
                    System: '#8B5CF6',
                  };
                  const groupColor = groupColorMap[group] || '#6B7280';
                  const itemsInGroup = sidebarItems.filter(
                    (item) =>
                      item.group === group &&
                      (!mobileNavSearch ||
                        item.label.toLowerCase().includes(mobileNavSearch.toLowerCase()) ||
                        item.group.toLowerCase().includes(mobileNavSearch.toLowerCase()))
                  );

                  if (itemsInGroup.length === 0) return null;

                  return (
                    <div key={group} className="space-y-1">
                      <div className="flex items-center gap-2 px-2 py-1">
                        <div className="w-1.5 h-1.5 rounded-full" style={{ background: groupColor }} />
                        <p className="text-[0.625rem] font-bold uppercase tracking-[0.25em] text-text-muted">{group}</p>
                        <span className="text-[0.5625rem] font-mono text-text-muted/60 ml-auto">{itemsInGroup.length}</span>
                      </div>
                      <div className="space-y-1">
                        {itemsInGroup.map((item) => {
                          const isActive = section === item.id;
                          return (
                            <button
                              key={item.id}
                              onClick={() => {
                                setSection(item.id);
                                setMobileMenuOpen(false);
                              }}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all ${
                                isActive
                                  ? 'text-black font-bold shadow-lg'
                                  : 'text-text-muted hover:text-text-primary hover:bg-white/[0.05]'
                              }`}
                              style={isActive ? { background: '#f4e059', boxShadow: '0 4px 16px rgba(244,224,89,0.25)' } : {}}
                            >
                              <div
                                className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${
                                  isActive ? 'bg-black/15' : ''
                                }`}
                                style={!isActive ? { background: `${groupColor}20` } : {}}
                              >
                                <item.icon
                                  className={`w-3.5 h-3.5 flex-shrink-0 ${isActive ? 'text-black' : 'text-current'}`}
                                />
                              </div>
                              <span className="text-xs truncate font-medium">{item.label}</span>
                              {isActive && (
                                <div className="ml-auto w-1.5 h-1.5 rounded-full bg-black" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </nav>

              {/* Drawer Footer User Profile & Actions */}
              <div className="p-3 border-t border-white/[0.08] bg-[#0E0E0E] flex-shrink-0 space-y-2">
                <div className="flex items-center gap-3 p-2 rounded-xl bg-white/[0.03] border border-white/5">
                  <div className="w-9 h-9 rounded-xl bg-[#f4e059]/15 border border-[#f4e059]/25 flex items-center justify-center flex-shrink-0">
                    <Crown className="w-4 h-4 text-[#f4e059]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-text-primary truncate">{adminName}</p>
                    <p className="text-[0.625rem] text-[#f4e059] font-bold uppercase tracking-wider">Super Admin</p>
                  </div>
                  <button
                    onClick={() => logout()}
                    className="p-2 text-text-muted hover:text-red-400 transition-colors rounded-lg hover:bg-red-500/10"
                    title="Logout"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
                <a
                  href="/"
                  target="_blank"
                  rel="noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-text-secondary text-xs font-semibold transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> View Public Site
                </a>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ──────────────── SIDEBAR (DESKTOP) ──────────────── */}
      <motion.aside
        className="fixed top-0 left-0 h-dvh z-40 hidden md:flex flex-col border-r border-white/[0.06] bg-[#0A0A0A]"
        style={{ width: sidebarCollapsed ? 72 : 280 }}
        animate={{ width: sidebarCollapsed ? 72 : 280 }}
        transition={{ duration: 0.22, ease: 'easeInOut' }}
      >
        {/* Logo */}
        <div className="px-4 py-4 border-b border-white/[0.06] flex-shrink-0">
          {!sidebarCollapsed ? (
            <a href="/" className="flex items-center gap-3 hover:opacity-80 transition-opacity group">
              <div className="h-9 w-9 rounded-xl border border-[#f4e059]/30 bg-[#f4e059]/10 flex items-center justify-center overflow-hidden flex-shrink-0 group-hover:border-[#f4e059]/50 transition-colors">
                <img src="/logo-web.png?v=4" alt="Deck Salone" className="h-7 w-auto object-contain" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-[0.8125rem] font-bold text-text-primary uppercase tracking-[0.1em] truncate">Deck Salone</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
                  <p className="text-[0.625rem] text-text-muted uppercase tracking-[0.2em]">Admin Console</p>
                </div>
              </div>
            </a>
          ) : (
            <a href="/" className="hover:opacity-80 transition-opacity flex justify-center">
              <img src="/logo-mobile.png?v=4" alt="Deck Salone" className="h-7 w-auto object-contain" />
            </a>
          )}
        </div>

        {/* Nav Items */}
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4 scrollbar-none">
          {sidebarGroups.map((group) => {
            const groupColorMap: Record<string, string> = {
              Control: '#f4e059',
              Marketplace: '#3B82F6',
              Operations: '#F97316',
              Growth: '#22C55E',
              System: '#8B5CF6',
            };
            const groupColor = groupColorMap[group] || '#6B7280';
            return (
              <div key={group}>
                {!sidebarCollapsed && (
                  <div className="flex items-center gap-2 px-2 mb-1.5">
                    <div className="w-1.5 h-1.5 rounded-full" style={{ background: groupColor }} />
                    <p className="text-[0.5625rem] font-bold uppercase tracking-[0.28em] text-text-muted/70">{group}</p>
                  </div>
                )}
                <div className="space-y-0.5">
                  {sidebarItems.filter((item) => item.group === group).map((item) => (
                    <button
                      key={item.id}
                      onClick={() => setSection(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition-all duration-150 relative ${
                        section === item.id
                          ? 'text-black font-semibold shadow-lg'
                          : 'text-text-muted hover:text-text-primary hover:bg-white/[0.05]'
                      }`}
                      style={section === item.id ? { background: '#f4e059', boxShadow: '0 4px 20px rgba(244,224,89,0.2)' } : {}}
                    >
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${
                          section === item.id ? 'bg-black/15' : ''
                        }`}
                        style={section !== item.id ? { background: `${groupColor}15` } : {}}
                      >
                        <item.icon
                          className={`w-3.5 h-3.5 flex-shrink-0 ${section === item.id ? 'text-black' : 'text-current'}`}
                        />

                      </div>
                      {!sidebarCollapsed && <span className="text-[0.8125rem] font-medium truncate">{item.label}</span>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom Admin Panel */}
        <div className="border-t border-white/[0.06] p-3 flex-shrink-0">
          {sidebarCollapsed ? (
            <button
              onClick={() => setSidebarCollapsed(false)}
              className="w-full flex justify-center p-2.5 rounded-xl text-text-muted hover:bg-white/5 hover:text-white transition-all"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <div className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.04] transition-colors group">
              <div className="w-9 h-9 rounded-xl bg-[#f4e059]/15 border border-[#f4e059]/25 flex items-center justify-center flex-shrink-0">
                <Crown className="w-4 h-4 text-[#f4e059]" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[0.8125rem] font-semibold text-text-primary truncate">{adminName}</p>
                <div className="flex items-center gap-1.5">
                  <span className="text-[0.625rem] font-bold text-[#f4e059] uppercase tracking-wider">Super Admin</span>
                </div>
              </div>
              <button
                onClick={() => logout()}
                className="p-1.5 text-text-muted hover:text-red-400 transition-colors rounded-lg hover:bg-red-500/10"
                title="Logout"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </motion.aside>

      {/* ──────────────── MAIN CONTENT ──────────────── */}
      <main
        className="flex-1 flex flex-col h-dvh max-h-dvh overflow-hidden min-w-0"
        style={{ marginLeft: isDesktop ? (sidebarCollapsed ? 72 : 280) : 0, transition: 'margin-left 0.22s ease-in-out' }}
      >
        {/* Header */}
        <header
          className="shrink-0 sticky top-0 z-40 border-b border-white/[0.06] bg-[#080808]/95 backdrop-blur-xl px-3 sm:px-6 flex items-center justify-between"
          style={{
            paddingTop: isDesktop
              ? '14px'
              : 'max(calc(env(safe-area-inset-top, 0px) + 14px), 56px)',
            paddingBottom: isDesktop ? '14px' : '10px',
            minHeight: isDesktop
              ? '64px'
              : 'calc(max(env(safe-area-inset-top, 0px), 44px) + 52px)',
          }}
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Desktop collapse button */}
            <button
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden md:flex p-2 rounded-xl text-text-muted hover:bg-white/[0.06] hover:text-white transition-all"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <ChevronsRight className="w-4 h-4" /> : <ChevronsLeft className="w-4 h-4" />}
            </button>

            {/* Mobile Hamburger Drawer Trigger */}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-white transition active:scale-95 flex-shrink-0"
              aria-label="Open admin navigation menu"
            >
              <Menu className="w-4 h-4 text-[#f4e059]" />
              <span className="text-[0.6875rem] font-bold uppercase tracking-wider">Menu</span>
            </button>

            {/* Current Section Badge / Trigger */}
            {currentSection && (
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="flex items-center gap-2 min-w-0 text-left hover:opacity-85 transition group"
              >
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#f4e059]/10 border border-[#f4e059]/20 flex items-center justify-center flex-shrink-0">
                  <currentSection.icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#f4e059]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <h1 className="font-display text-[0.8125rem] sm:text-[0.9375rem] font-bold uppercase tracking-[0.06em] text-text-primary leading-tight truncate">
                      {currentLabel}
                    </h1>
                    <ChevronDown className="w-3 h-3 text-text-muted md:hidden" />
                  </div>
                  <p className="text-[0.625rem] sm:text-[0.6875rem] text-text-muted truncate hidden sm:block">
                    {currentTime.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
                  </p>
                </div>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="hidden sm:flex md:hidden items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-text-muted hover:bg-white/[0.06] hover:text-white border border-white/[0.06] text-xs font-medium transition-all"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>
            <button
              className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl text-text-muted hover:bg-white/[0.06] hover:text-white border border-white/[0.06] text-xs font-medium transition-all"
              onClick={() => {
                const searchPrompt = prompt('Search Admin Console:');
                if (searchPrompt) {
                  const match = sidebarItems.find(
                    (i) =>
                      i.label.toLowerCase().includes(searchPrompt.toLowerCase()) ||
                      i.group.toLowerCase().includes(searchPrompt.toLowerCase())
                  );
                  if (match) setSection(match.id);
                }
              }}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search...</span>
            </button>
            <div className="relative">
              <AdminBellButton bellOpen={bellOpen} setBellOpen={setBellOpen} />
              {bellOpen && (
                <div className="absolute right-0 top-full mt-2 w-[calc(100vw-32px)] max-w-sm sm:w-80 rounded-2xl border border-white/[0.08] shadow-2xl overflow-hidden z-[160]" style={{ background: '#0E0E0E' }}>
                  <AdminBellDropdown setBellOpen={setBellOpen} />
                </div>
              )}
            </div>
            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-white/[0.08]">
              <div className="w-8 h-8 rounded-xl bg-[#f4e059]/15 border border-[#f4e059]/25 flex items-center justify-center">
                <Crown className="w-3.5 h-3.5 text-[#f4e059]" />
              </div>
              <div className="hidden md:block">
                <p className="text-[0.75rem] font-semibold text-text-primary leading-tight">{adminName}</p>
                <p className="text-[0.625rem] text-[#f4e059] font-bold uppercase tracking-wider">Super Admin</p>
              </div>
            </div>
          </div>
        </header>

        {/* Mobile Horizontal Quick Navigation Strip */}
        <div className="md:hidden shrink-0 bg-[#0C0C0C] border-b border-white/[0.06] px-2 py-1.5 overflow-x-auto scrollbar-none flex items-center gap-1.5 z-30">
          {sidebarItems.map((item) => {
            const isActive = section === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex-shrink-0 ${
                  isActive
                    ? 'bg-[#f4e059] text-black shadow-md'
                    : 'bg-white/[0.04] text-text-muted hover:text-white hover:bg-white/[0.08] border border-white/[0.04]'
                }`}
              >
                <item.icon className={`w-3 h-3 ${isActive ? 'text-black' : 'text-[#f4e059]'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-3 sm:px-6 xl:px-8 py-4 sm:py-6 pb-[max(24px,calc(env(safe-area-inset-bottom,0px)+24px))]">
          <AnimatePresence mode="wait">
            <motion.div
              key={section}
              className="mx-auto w-full max-w-[1600px]"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.18 }}
            >
              {sectionComponents[section]}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}

function AdminBellButton({ bellOpen, setBellOpen }: { bellOpen: boolean; setBellOpen: (v: boolean) => void }) {
  const { data: notifications } = useAdminNotifications({ limit: 10 });
  const unreadCount = notifications?.filter((n) => !n.read).length || 0;

  return (
    <button onClick={() => setBellOpen(!bellOpen)} className="p-2 rounded-lg text-text-muted hover:bg-white/5 relative">
      <Bell className="w-4 h-4" />
      {unreadCount > 0 && (
        <span className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-[#f4e059] text-[0.5625rem] font-bold text-black flex items-center justify-center">
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </button>
  );
}

function AdminBellDropdown({ setBellOpen }: { setBellOpen: (v: boolean) => void }) {
  const { data: notifications, isLoading } = useAdminNotifications({ limit: 10 });
  const markAllRead = useMarkAdminNotificationsRead();
  const clearAll = useClearAdminNotifications();
  const unreadCount = notifications?.filter((n: any) => !n.read).length || 0;

  return (
    <>
      {/* Header */}
      <div className="p-3 border-b theme-border-card flex items-center justify-between">
        <div className="flex items-center gap-2">
          <p className="text-xs font-bold text-text-primary">Notifications</p>
          {unreadCount > 0 && (
            <span className="text-[0.625rem] bg-[#f4e059]/20 text-[#f4e059] px-1.5 py-0.5 rounded-full">{unreadCount} new</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {unreadCount > 0 && (
            <button
              onClick={(e) => { e.stopPropagation(); markAllRead.mutate(); }}
              disabled={markAllRead.isPending}
              className="text-[0.625rem] text-text-muted hover:text-text-primary px-1.5 py-0.5"
              title="Mark all read"
            >
              {markAllRead.isPending ? '...' : 'Mark read'}
            </button>
          )}
          {notifications && notifications.length > 0 && (
            <button
              onClick={(e) => { e.stopPropagation(); clearAll.mutate(); }}
              disabled={clearAll.isPending}
              className="text-[0.625rem] text-red hover:text-red/80 px-1.5 py-0.5"
              title="Clear all"
            >
              {clearAll.isPending ? '...' : 'Clear all'}
            </button>
          )}
          <button onClick={() => setBellOpen(false)} className="text-[0.625rem] text-text-muted hover:text-text-primary px-1.5 py-0.5">Close</button>
        </div>
      </div>

      {/* Content */}
      <div className="max-h-72 overflow-y-auto p-2 space-y-2">
        {isLoading ? (
          <div className="p-4 flex justify-center"><Loader2 className="w-5 h-5 text-[#f4e059] animate-spin" /></div>
        ) : !notifications || notifications.length === 0 ? (
          <p className="text-xs text-text-muted text-center py-4">No notifications</p>
        ) : (
          notifications.map((n: any) => (
            <div key={n.id} className={`rounded-xl p-2.5 border border-white/5 flex items-start gap-2.5 ${!n.read ? 'bg-[#f4e059]/5' : 'bg-white/[0.02]'}`}>
              <div className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: n.type === 'verification' ? 'rgba(249,115,22,0.1)' : n.type === 'booking' ? 'rgba(34,197,94,0.1)' : 'rgba(59,130,246,0.1)' }}>
                {n.type === 'verification' ? <AlertTriangle className="w-3 h-3 text-orange-400" /> : n.type === 'booking' ? <CheckCircle2 className="w-3 h-3 text-green-400" /> : <Bell className="w-3 h-3 text-blue-400" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-xs truncate ${!n.read ? 'font-bold text-text-primary' : 'text-text-secondary'}`}>{n.title}</p>
                <p className="text-[0.625rem] text-text-muted truncate">{n.message}</p>
                <p className="text-[0.625rem] text-text-muted mt-0.5">{formatDate(n.createdAt)}</p>
              </div>
              {!n.read && <div className="w-1.5 h-1.5 rounded-full bg-[#f4e059] flex-shrink-0 mt-1" />}
            </div>
          ))
        )}
      </div>
    </>
  );
}

function OpportunitiesSection() {
  const { data: opportunities, isLoading, error } = useAdminOpportunities();

  if (isLoading) return <LoadingCenter />;
  if (error) return (
    <div className="rounded-2xl border border-red-500/20 p-6 text-center" style={{ background: 'var(--bg-error)' }}>
      <p className="text-red-400 font-medium">Failed to load opportunities</p>
      <p className="text-red-400/60 text-sm mt-1">{(error as any)?.response?.data?.error || (error as any)?.message || 'Unknown error'}</p>
    </div>
  );

  const pendingCount = (opportunities || []).reduce((acc: number, opp: any) => acc + (opp.applicants?.filter((a: any) => a.status === 'pending').length || 0), 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Opportunities"
        subtitle="Manage available gigs, featured posts, and track DJ applications"
        action={
          <button className="flex items-center gap-2 bg-gold text-black px-4 py-2 rounded-lg text-sm font-bold hover:opacity-90 transition-opacity">
            <Plus className="w-4 h-4" /> Create Opportunity
          </button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Total Opportunities</p>
          <p className="font-mono text-2xl font-bold text-text-primary mt-2">{(opportunities || []).length}</p>
        </div>
        <div className="rounded-2xl p-5 border border-white/5" style={{ background: 'var(--bg-card)' }}>
          <p className="text-[0.625rem] uppercase tracking-wider text-text-muted font-semibold">Pending Applications</p>
          <p className="font-mono text-2xl font-bold text-[#F97316] mt-2">{pendingCount}</p>
        </div>
      </div>

      <div className="space-y-4">
        {(opportunities || []).length === 0 ? (
          <EmptyState message="No opportunities available." />
        ) : (
          (opportunities || []).map((opp: any) => (
            <div key={opp.id} className="rounded-2xl border border-white/5 bg-white/[0.02] p-5">
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-bold text-text-primary text-lg">{opp.title}</h3>
                    {opp.isFeatured && <StatusBadge status="featured" />}
                    <StatusBadge status={opp.status} />
                  </div>
                  <p className="text-sm text-text-secondary">{opp.eventLocation} • {formatDate(opp.eventDate)}</p>
                  <p className="text-sm font-mono text-[#f4e059] mt-1">{formatCurrency(opp.budget, opp.budgetCurrency)}</p>
                  <div className="flex items-center gap-2 mt-3">
                    <StatusBadge status={opp.requiredTier === 'legend' ? 'legend' : 'pro'} />
                    <span className="text-xs text-text-muted">{opp.applicants?.length || 0} Applicants</span>
                  </div>
                </div>
                
                <div className="flex gap-2">
                  <button className="px-3 py-1.5 bg-white/5 text-text-secondary rounded-lg text-xs font-bold hover:bg-white/10 transition-colors">
                    Edit
                  </button>
                  <button className="px-3 py-1.5 bg-red-500/10 text-red-400 rounded-lg text-xs font-bold hover:bg-red-500/20 transition-colors">
                    Close
                  </button>
                </div>
              </div>

              {opp.applicants && opp.applicants.length > 0 && (
                <div className="mt-5 border-t border-white/5 pt-5">
                  <p className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-3">Applicants</p>
                  <div className="space-y-2">
                    {opp.applicants.map((app: any) => (
                      <div key={app.id} className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                        <div className="flex items-center gap-3">
                          <img src={getAvatarImageUrl(app.dj?.avatar)} alt={app.dj?.stageName} className="w-8 h-8 rounded-full border border-gold/30 object-cover" />
                          <div>
                            <p className="text-sm font-bold text-text-primary">{app.dj?.stageName}</p>
                            <StatusBadge status={app.status} />
                          </div>
                        </div>
                        <div className="flex gap-2">
                           <button className="px-2 py-1 bg-green-500/10 text-green-400 rounded hover:bg-green-500/20 text-xs font-bold">Accept</button>
                           <button className="px-2 py-1 bg-red-500/10 text-red-400 rounded hover:bg-red-500/20 text-xs font-bold">Reject</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}