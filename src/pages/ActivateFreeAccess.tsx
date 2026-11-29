import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import SEOHead from '@/components/SEOHead';
import { toast } from 'sonner';

interface TrialEligibilityResponse {
  userId: string;
  category: 'DJ' | 'LISTENER' | 'EVENT_ORGANIZER' | 'ADMIN';
  campaignEnabled: boolean;
  eligible: boolean;
  ineligibleReason: string | null;
  offerDurationLabel: string;
  offerDurationDays: number;
  trialConsumed: boolean;
  trialActivatedAt: string | null;
  trialExpiresAt: string | null;
  trialSource: string | null;
  trialStatus?: {
    isSubscribed: boolean;
    isTrialActive: boolean;
    hasFeatureAccess: boolean;
    daysLeft: number;
    trialEnd: string | null;
    status: string;
  };
}

export default function ActivateFreeAccess() {
  const navigate = useNavigate();
  const { isAuthenticated, isLoading: authLoading, fetchMe } = useAuthStore();
  const [eligibility, setEligibility] = useState<TrialEligibilityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState(false);
  const [activatedResult, setActivatedResult] = useState<{
    durationLabel: string;
    trialExpiresAt: string;
  } | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      navigate('/login?redirect=/activate-free-access', { replace: true });
      return;
    }

    let mounted = true;
    setLoading(true);
    api
      .get('/trials/status')
      .then((res) => {
        if (mounted) setEligibility(res.data?.data || null);
      })
      .catch(() => {
        if (mounted) toast.error('Could not check your free access eligibility.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [isAuthenticated, authLoading, navigate]);

  const handleConfirmActivate = async () => {
    if (activating) return;
    setActivating(true);
    try {
      const res = await api.post('/trials/activate');
      const data = res.data?.data;
      setActivatedResult({
        durationLabel: data?.durationLabel || eligibility?.offerDurationLabel || '1 month',
        trialExpiresAt: data?.trialExpiresAt || '',
      });
      toast.success('Your free access is now active.');
      fetchMe?.().catch(() => {});
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Unable to activate free access right now.';
      toast.error(msg);
      // Re-fetch status in case already claimed
      api.get('/trials/status').then((r) => setEligibility(r.data?.data || null)).catch(() => {});
    } finally {
      setActivating(false);
    }
  };

  const categoryLabel =
    eligibility?.category === 'DJ'
      ? 'DJ / Creator'
      : eligibility?.category === 'EVENT_ORGANIZER'
      ? 'Event Organizer'
      : 'Listener';

  const formatExpiry = (iso?: string | null) => {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  };

  return (
    <div className="min-h-dvh bg-black text-white pb-24">
      <SEOHead title="Activate Free Access" description="Activate your eligible Deck Salone free trial access." />

      <div className="max-w-lg mx-auto px-4 pt-6">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 text-sm text-[#999999] hover:text-white mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        {loading ? (
          <div className="space-y-4 py-8">
            <div className="h-7 w-56 rounded skeleton-shimmer" />
            <div className="h-4 w-full rounded skeleton-shimmer" />
            <div className="h-4 w-4/5 rounded skeleton-shimmer" />
            <div className="h-12 w-full rounded-full skeleton-shimmer mt-6" />
          </div>
        ) : activatedResult ? (
          <div className="space-y-6 py-4">
            <div className="flex items-center gap-3 text-[#FFF559]">
              <CheckCircle2 className="w-7 h-7 shrink-0" />
              <h1 className="text-2xl font-bold text-white">Your Free Access Is Active</h1>
            </div>
            <p className="text-sm text-[#CCCCCC] leading-relaxed">
              You now have <span className="text-[#FFF559] font-semibold">{activatedResult.durationLabel}</span> of
              free Deck Salone access through{' '}
              <span className="text-white font-medium">{formatExpiry(activatedResult.trialExpiresAt)}</span>. You will
              never be charged automatically when your trial ends.
            </p>
            <div className="flex flex-col gap-3 pt-2">
              <Link
                to={eligibility?.category === 'DJ' ? '/dashboard' : '/discover'}
                className="w-full py-3.5 rounded-full bg-[#FFF559] text-black font-bold text-sm text-center hover:brightness-105 transition"
              >
                Explore Deck Salone
              </Link>
              <Link
                to={eligibility?.category === 'DJ' ? '/dashboard/subscription' : '/pricing'}
                className="w-full py-3 rounded-full border border-white/15 text-white font-medium text-sm text-center hover:border-white/30 transition"
              >
                View Subscription Plans
              </Link>
            </div>
          </div>
        ) : eligibility?.eligible ? (
          <div className="space-y-6 py-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FFF559]">
                {categoryLabel} Offer
              </p>
              <h1 className="text-2xl font-bold text-white">Your Free Access Is Here!</h1>
              <p className="text-sm text-[#CCCCCC] leading-relaxed">
                Activate <span className="text-[#FFF559] font-semibold">{eligibility.offerDurationLabel}</span> of
                complimentary access to the premium features available for your {categoryLabel} account.
              </p>
            </div>

            <div className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08] text-sm">
              <div className="flex items-center justify-between py-3">
                <span className="text-[#999999]">Account Category</span>
                <span className="text-white font-medium">{categoryLabel}</span>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="text-[#999999]">Free Access Duration</span>
                <span className="text-[#FFF559] font-semibold">{eligibility.offerDurationLabel}</span>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="text-[#999999]">Automatic Charges</span>
                <span className="text-white font-medium">None — No card required</span>
              </div>
            </div>

            <button
              type="button"
              disabled={activating}
              onClick={handleConfirmActivate}
              className="w-full py-3.5 rounded-full bg-[#FFF559] text-black font-bold text-sm hover:brightness-105 disabled:opacity-60 transition cursor-pointer"
            >
              {activating ? 'Activating...' : 'Activate My Free Access'}
            </button>
          </div>
        ) : (
          <div className="space-y-5 py-4">
            <div className="flex items-center gap-2.5 text-[#FFF559]">
              {eligibility?.trialStatus?.isTrialActive || eligibility?.trialStatus?.isSubscribed ? (
                <Sparkles className="w-6 h-6" />
              ) : (
                <Clock className="w-6 h-6" />
              )}
              <h1 className="text-xl font-bold text-white">
                {eligibility?.trialStatus?.isSubscribed
                  ? 'Active Subscription'
                  : eligibility?.trialStatus?.isTrialActive
                  ? 'Free Access Already Active'
                  : 'Offer Unavailable'}
              </h1>
            </div>
            <p className="text-sm text-[#CCCCCC] leading-relaxed">
              {eligibility?.ineligibleReason ||
                'Your account is not eligible to activate a new free trial offer at this time.'}
            </p>
            {eligibility?.trialStatus?.trialEnd && (
              <p className="text-xs text-[#999999]">
                Current access valid until: {formatExpiry(eligibility.trialStatus.trialEnd)} (
                {eligibility.trialStatus.daysLeft} day{eligibility.trialStatus.daysLeft === 1 ? '' : 's'} remaining)
              </p>
            )}
            <div className="flex flex-col gap-3 pt-2">
              <Link
                to={eligibility?.category === 'DJ' ? '/dashboard/subscription' : '/pricing'}
                className="w-full py-3.5 rounded-full bg-[#FFF559] text-black font-bold text-sm text-center"
              >
                View Subscription Plans
              </Link>
              <Link
                to="/discover"
                className="w-full py-3 rounded-full border border-white/15 text-white font-medium text-sm text-center"
              >
                Return to Deck Salone
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
