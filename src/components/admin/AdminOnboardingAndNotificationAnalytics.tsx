import { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Headphones,
  Disc3,
  Calendar,
  Bell,
  CheckCircle2,
  TrendingUp,
  Smartphone,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import api from '@/lib/api';

export function AdminOnboardingAndNotificationAnalytics({
  mode = 'both',
}: {
  mode?: 'onboarding' | 'notifications' | 'both';
}) {
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [notifCategory, setNotifCategory] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [onboardingData, setOnboardingData] = useState<any>(null);
  const [notifData, setNotifData] = useState<any>(null);

  const fetchMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const [onbRes, notifRes] = await Promise.all([
        mode !== 'notifications'
          ? api
              .get(`/admin/notification-intelligence/onboarding-analytics?range=${range}`)
              .catch(() => ({ data: { data: null } }))
          : Promise.resolve({ data: { data: null } }),
        mode !== 'onboarding'
          ? api
              .get(
                `/admin/notification-intelligence/analytics?range=${range}&category=${notifCategory}`
              )
              .catch(() => ({ data: { data: null } }))
          : Promise.resolve({ data: { data: null } }),
      ]);
      if (onbRes.data?.data) setOnboardingData(onbRes.data.data);
      if (notifRes.data?.data) setNotifData(notifRes.data.data);
    } finally {
      setLoading(false);
    }
  }, [range, notifCategory, mode]);

  useEffect(() => {
    fetchMetrics();
  }, [fetchMetrics]);

  const onbSummary = onboardingData?.summary;
  const notifSummary = notifData?.summary;

  return (
    <div className="space-y-6">
      {/* Top Filter Bar */}
      <div className="rounded-2xl border border-white/10 bg-[#111111] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white">
            {mode === 'onboarding'
              ? 'Role-Based Onboarding & Activation Analytics'
              : mode === 'notifications'
              ? 'Intelligent Notification Performance & Delivery Analytics'
              : 'Onboarding Activation & Notification Intelligence'}
          </h3>
          <p className="text-xs text-neutral-400">
            Real-time conversion funnels, activation rates, and privacy-safe notification delivery metrics.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(['7d', '30d', '90d', 'all'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                range === r
                  ? 'bg-[#FFF559] text-black'
                  : 'bg-[#1A1A1A] text-neutral-300 border border-white/10 hover:text-white'
              }`}
            >
              {r === 'all' ? 'All Time' : `Last ${r}`}
            </button>
          ))}

          <button
            type="button"
            onClick={fetchMetrics}
            disabled={loading}
            className="p-2 rounded-xl border border-white/10 bg-[#1A1A1A] text-neutral-300 hover:text-white"
            aria-label="Refresh analytics"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#FFF559]" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          PART 1: ROLE-BASED ONBOARDING & ACTIVATION ANALYTICS
         ═══════════════════════════════════════════════════════════════════════ */}
      {mode !== 'notifications' && onbSummary && (
        <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <TrendingUp className="w-5 h-5 text-[#FFF559]" />
              <h4 className="text-sm sm:text-base font-bold text-white">
                Onboarding Conversion & Role Activation Funnel
              </h4>
            </div>
            <span className="text-xs text-neutral-400">
              Avg time to activation: <strong className="text-[#FFF559]">{onbSummary.avgTimeToActivationMinutes}m</strong>
            </span>
          </div>

          {/* 4 Primary KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-white/10 bg-[#171717] p-4">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>New Registrations</span>
                <Users className="w-4 h-4 text-[#FFF559]" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-white mt-1.5">
                {onbSummary.totalRegistrations}
              </p>
              <p className="text-[0.6875rem] text-neutral-400 mt-1">
                {onbSummary.incompleteOnboardingAccounts} incomplete ({onbSummary.abandonmentRate}% abandonment)
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171717] p-4">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>Listener First-Play</span>
                <Headphones className="w-4 h-4 text-[#FFF559]" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-white mt-1.5">
                {onbSummary.registrationToFirstPlayRate}%
              </p>
              <p className="text-[0.6875rem] text-neutral-400 mt-1">
                {onbSummary.listenerOnboardingCompleted} / {onbSummary.listenerTotal} listeners activated
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171717] p-4">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>DJ First-Mix Published</span>
                <Disc3 className="w-4 h-4 text-[#FFF559]" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-white mt-1.5">
                {onbSummary.registrationToFirstMixRate}%
              </p>
              <p className="text-[0.6875rem] text-neutral-400 mt-1">
                {onbSummary.publishedFirstMixes} first mixes / {onbSummary.djTotal} DJs
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171717] p-4">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>Organiser Completion</span>
                <Calendar className="w-4 h-4 text-[#FFF559]" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-white mt-1.5">
                {onbSummary.organiserCompletionRate}%
              </p>
              <p className="text-[0.6875rem] text-neutral-400 mt-1">
                {onbSummary.organiserProfileCompleted} / {onbSummary.organiserTotal} organisers unlocked
              </p>
            </div>
          </div>

          {/* Role Distribution & Abandonment Points */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/10 bg-[#161616] p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-300">
                Role Distribution
              </p>
              <div className="space-y-2">
                {(onboardingData?.roleDistribution || []).map((item: any) => (
                  <div key={item.role} className="flex items-center justify-between text-xs">
                    <span className="text-neutral-300">{item.role}</span>
                    <span className="font-bold text-white">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#161616] p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-300">
                Most Frequently Abandoned / Pending Steps
              </p>
              {(onboardingData?.abandonmentPoints || []).length === 0 ? (
                <p className="text-xs text-neutral-500">No abandoned onboarding steps recorded.</p>
              ) : (
                <div className="space-y-2">
                  {(onboardingData?.abandonmentPoints || []).map((pt: any) => (
                    <div key={pt.step} className="flex items-center justify-between text-xs">
                      <span className="text-neutral-300 font-mono text-[0.6875rem]">{pt.step}</span>
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold">
                        {pt.count} accounts
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          PART 2: INTELLIGENT NOTIFICATION ANALYTICS
         ═══════════════════════════════════════════════════════════════════════ */}
      {mode !== 'onboarding' && notifSummary && (
        <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Bell className="w-5 h-5 text-[#FFF559]" />
              <div>
                <h4 className="text-sm sm:text-base font-bold text-white">
                  Notification Delivery & Engagement Reporting
                </h4>
                <p className="text-xs text-neutral-400">
                  Aggregated metrics only — private message and notification bodies are never exposed.
                </p>
              </div>
            </div>

            {/* Category filter */}
            <select
              value={notifCategory}
              onChange={(e) => setNotifCategory(e.target.value)}
              className="h-9 px-3 rounded-xl bg-[#1A1A1A] border border-white/15 text-xs font-semibold text-white self-start sm:self-auto"
            >
              <option value="ALL">All Categories</option>
              <option value="BOOKING">Bookings</option>
              <option value="MIX">Mixes</option>
              <option value="SOCIAL">Social & Likes</option>
              <option value="EVENT">Events & Tickets</option>
              <option value="MESSAGE">Messages</option>
              <option value="ACCOUNT">Account & Security</option>
              <option value="PROMOTION">Promotional</option>
              <option value="SYSTEM">System</option>
            </select>
          </div>

          {/* 4 Notification KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-white/10 bg-[#171717] p-4">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>Total Generated</span>
                <Bell className="w-4 h-4 text-[#FFF559]" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-white mt-1.5">
                {notifSummary.totalGenerated}
              </p>
              <p className="text-[0.6875rem] text-neutral-400 mt-1">
                {notifSummary.deliveredNotifications} delivered • {notifSummary.failedDeliveries} failed
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171717] p-4">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>Read vs Unread</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-white mt-1.5">
                {notifSummary.readNotifications} / {notifSummary.unreadNotifications}
              </p>
              <p className="text-[0.6875rem] text-neutral-400 mt-1">
                Read / Unread notifications
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171717] p-4">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>Engagement Rate</span>
                <TrendingUp className="w-4 h-4 text-[#FFF559]" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-[#FFF559] mt-1.5">
                {notifSummary.engagementRate}%
              </p>
              <p className="text-[0.6875rem] text-neutral-400 mt-1">
                {notifSummary.suppressedQuietHours} quiet-hours held • {notifSummary.suppressedFrequency} cap held
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171717] p-4">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>Push Delivery</span>
                <Smartphone className="w-4 h-4 text-[#FFF559]" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-white mt-1.5">
                {notifData?.pushStats?.pushDeliveredCount ?? 0}
              </p>
              <p className="text-[0.6875rem] text-neutral-400 mt-1">
                {notifData?.pushStats?.registeredDevices ?? 0} registered push devices
              </p>
            </div>
          </div>

          {/* Category Performance Breakdown */}
          <div className="rounded-xl border border-white/10 bg-[#161616] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-300">
                Notification Category Performance
              </p>
              <span className="text-[0.6875rem] text-neutral-400">
                Sorted by volume
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-black/40 text-neutral-400 uppercase text-[0.6875rem]">
                  <tr>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Total Generated</th>
                    <th className="py-2.5 px-4">Read</th>
                    <th className="py-2.5 px-4">Unread</th>
                    <th className="py-2.5 px-4">Engagement Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {(notifData?.categoryPerformance || []).map((cat: any) => (
                    <tr key={cat.category} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 px-4 font-bold text-white">{cat.category}</td>
                      <td className="py-2.5 px-4 text-neutral-200">{cat.total}</td>
                      <td className="py-2.5 px-4 text-emerald-400">{cat.read}</td>
                      <td className="py-2.5 px-4 text-amber-300">{cat.unread}</td>
                      <td className="py-2.5 px-4 font-bold text-[#FFF559]">
                        {cat.engagementRate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
