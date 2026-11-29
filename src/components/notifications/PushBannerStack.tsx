import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Briefcase,
  MessageSquare,
  Heart,
  Disc3,
  Calendar,
  ShieldCheck,
  UserPlus,
  X,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import api from '@/lib/api';

export interface IncomingPushBannerItem {
  id: string;
  type: string;
  category?: string;
  priority?: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
  title: string;
  body: string;
  actionUrl?: string | null;
  groupKey?: string | null;
  createdAt: string;
  groupedCount?: number;
}

const PRIORITY_WEIGHT: Record<string, number> = {
  CRITICAL: 4,
  HIGH: 3,
  NORMAL: 2,
  LOW: 1,
};

function getBannerIcon(type: string, category?: string) {
  if (type.startsWith('BOOKING') || type === 'COUNTER_OFFER' || category === 'BOOKING') return Briefcase;
  if (type === 'NEW_MESSAGE' || category === 'MESSAGE') return MessageSquare;
  if (type === 'NEW_FOLLOWER') return UserPlus;
  if (type.includes('LIKE') || type.includes('COMMENT')) return Heart;
  if (type.includes('MIX') || category === 'MIX') return Disc3;
  if (type.includes('EVENT') || type.includes('TICKET') || category === 'EVENT') return Calendar;
  if (type === 'VERIFICATION_STATUS' || type === 'SECURITY_ALERT' || category === 'ACCOUNT') return ShieldCheck;
  return Bell;
}

// Global custom event dispatcher so SSE hook can push incoming banners
export function dispatchIncomingPushBanner(item: IncomingPushBannerItem) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('ds:incoming-notification', { detail: item }));
}

export function PushBannerStack() {
  const navigate = useNavigate();
  const [banners, setBanners] = useState<IncomingPushBannerItem[]>([]);
  const [expandedStack, setExpandedStack] = useState(false);

  const dismissBanner = useCallback((id: string) => {
    setBanners((prev) => prev.filter((b) => b.id !== id));
  }, []);

  useEffect(() => {
    const handleIncoming = (e: Event) => {
      const custom = e as CustomEvent<IncomingPushBannerItem>;
      const incoming = custom.detail;
      if (!incoming || !incoming.id) return;

      setBanners((prev) => {
        // Deduplicate by id
        if (prev.some((b) => b.id === incoming.id)) return prev;

        // Group similar notifications if groupKey matches an existing visible banner
        if (incoming.groupKey) {
          const matchIdx = prev.findIndex((b) => b.groupKey && b.groupKey === incoming.groupKey);
          if (matchIdx >= 0) {
            const copy = [...prev];
            const existing = copy[matchIdx];
            const nextCount = (existing.groupedCount || 1) + 1;
            copy[matchIdx] = {
              ...incoming,
              groupedCount: nextCount,
              title: `${incoming.title} (+${nextCount - 1} more)`,
            };
            return copy.sort(
              (a, b) =>
                (PRIORITY_WEIGHT[b.priority || 'NORMAL'] || 2) -
                (PRIORITY_WEIGHT[a.priority || 'NORMAL'] || 2)
            );
          }
        }

        const next = [{ ...incoming, groupedCount: 1 }, ...prev]
          .sort(
            (a, b) =>
              (PRIORITY_WEIGHT[b.priority || 'NORMAL'] || 2) -
              (PRIORITY_WEIGHT[a.priority || 'NORMAL'] || 2)
          )
          .slice(0, 5);
        return next;
      });
    };

    window.addEventListener('ds:incoming-notification', handleIncoming);
    return () => window.removeEventListener('ds:incoming-notification', handleIncoming);
  }, []);

  // Auto-dismiss normal/low priority banners after 7 seconds
  useEffect(() => {
    if (banners.length === 0) return;
    const timer = setTimeout(() => {
      setBanners((prev) => prev.slice(0, -1));
    }, 7000);
    return () => clearTimeout(timer);
  }, [banners]);

  if (banners.length === 0) return null;

  const visibleBanners = expandedStack ? banners : banners.slice(0, 2);
  const hiddenCount = Math.max(0, banners.length - visibleBanners.length);

  return (
    <div
      aria-live="assertive"
      className="fixed top-[calc(env(safe-area-inset-top,0px)+4.25rem)] right-3 sm:right-5 z-[148] flex flex-col gap-2 w-[min(380px,calc(100vw-1.5rem))] pointer-events-none"
    >
      {visibleBanners.map((banner) => {
        const Icon = getBannerIcon(banner.type, banner.category);
        const timeAgo = banner.createdAt
          ? formatDistanceToNow(new Date(banner.createdAt), { addSuffix: true })
          : 'just now';

        return (
          <div
            key={banner.id}
            className="pointer-events-auto rounded-2xl border border-[#FFF559]/35 bg-[#121212]/95 backdrop-blur-md p-3.5 shadow-2xl transition-all animate-in fade-in slide-in-from-top-2 duration-200"
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#FFF559]/15 border border-[#FFF559]/35 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Icon className="w-4 h-4 text-[#FFF559]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-bold text-white truncate">{banner.title}</p>
                    <span className="text-[0.6875rem] text-neutral-400">{timeAgo}</span>
                  </div>
                  <p className="text-xs text-neutral-300 mt-0.5 line-clamp-2">{banner.body}</p>

                  {banner.actionUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        api.post(`/notifications/${banner.id}/open`).catch(() => {});
                        dismissBanner(banner.id);
                        navigate(banner.actionUrl!);
                      }}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#FFF559] hover:underline"
                    >
                      <span>View details</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => dismissBanner(banner.id)}
                aria-label="Dismiss notification banner"
                className="p-1 text-neutral-400 hover:text-white rounded-lg flex-shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}

      {banners.length > 2 && (
        <div className="pointer-events-auto flex items-center justify-between rounded-xl border border-white/15 bg-[#161616]/95 px-3 py-1.5 text-[0.75rem] text-neutral-300 shadow-lg">
          <button
            type="button"
            onClick={() => setExpandedStack((v) => !v)}
            className="inline-flex items-center gap-1.5 font-semibold text-[#FFF559]"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              {expandedStack ? 'Collapse stacked alerts' : `+${hiddenCount} more stacked alerts`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setBanners([])}
            className="text-neutral-400 hover:text-white"
          >
            Dismiss all
          </button>
        </div>
      )}
    </div>
  );
}
