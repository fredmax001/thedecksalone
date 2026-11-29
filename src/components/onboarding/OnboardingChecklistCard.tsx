import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Circle,
  ChevronRight,
  Headphones,
  Disc3,
  Calendar,
  Sparkles,
  Bell,
  Compass,
  Plus,
  X,
  ArrowRight,
  Share2,
  Heart,
  Download,
} from 'lucide-react';
import {
  useOnboardingStatus,
  useUpdateOnboardingState,
  type SupportedOnboardingRole,
} from '@/hooks/useOnboarding';

interface OnboardingChecklistCardProps {
  roleFilter?: SupportedOnboardingRole;
  compact?: boolean;
  className?: string;
}

const ROLE_META: Record<
  SupportedOnboardingRole,
  { label: string; shortLabel: string; icon: typeof Headphones; accent: string }
> = {
  USER: {
    label: 'Listener Journey',
    shortLabel: 'Listener',
    icon: Headphones,
    accent: '#FFF559',
  },
  DJ: {
    label: 'DJ Creator Journey',
    shortLabel: 'DJ',
    icon: Disc3,
    accent: '#FFF559',
  },
  EVENT_ORGANIZER: {
    label: 'Event Organiser Journey',
    shortLabel: 'Organiser',
    icon: Calendar,
    accent: '#FFF559',
  },
};

const TOUR_STEPS_BY_ROLE: Record<
  SupportedOnboardingRole,
  Array<{ title: string; description: string; highlightLabel: string; targetUrl: string }>
> = {
  USER: [
    {
      title: 'Personalised Discovery Feed',
      description: 'Browse recommended DJ mixes, trending sets, and genres tailored to your music taste.',
      highlightLabel: 'Explore Discover',
      targetUrl: '/discover',
    },
    {
      title: 'Instant Mix Player & Queue',
      description: 'Press play on any mix to stream immediately, build your queue, and save favourites.',
      highlightLabel: 'Browse Mix Hub',
      targetUrl: '/mixes',
    },
    {
      title: 'Follow DJs & Live Events',
      description: 'Follow your favourite DJs to get notified when new mixes and ticketed events go live.',
      highlightLabel: 'View Events',
      targetUrl: '/events',
    },
  ],
  DJ: [
    {
      title: 'DJ Command Overview',
      description: 'Track your streams, follower growth, ranking score, and incoming booking requests.',
      highlightLabel: 'View Overview',
      targetUrl: '/dashboard',
    },
    {
      title: 'Mix Studio & Publishing',
      description: 'Upload audio sets, add cover artwork, configure download gates, and publish to listeners.',
      highlightLabel: 'Open Mix Studio',
      targetUrl: '/dashboard/mixes',
    },
    {
      title: 'Public Artist Profile & Bookings',
      description: 'Customise your stage bio, genres, rates, and social links so clients can book you directly.',
      highlightLabel: 'Edit DJ Profile',
      targetUrl: '/dashboard/profile',
    },
  ],
  EVENT_ORGANIZER: [
    {
      title: 'Organiser Profile & Verification',
      description: 'Complete your mandatory organisation details, contact info, and logo to unlock event creation.',
      highlightLabel: 'Complete Setup',
      targetUrl: '/onboarding/setup?role=EVENT_ORGANIZER',
    },
    {
      title: 'Event & Ticketing Studio',
      description: 'Create events, configure Early Bird / VIP ticket tiers, and manage attendee check-ins.',
      highlightLabel: 'Open Events Studio',
      targetUrl: '/dashboard/events',
    },
    {
      title: 'Book Verified DJs',
      description: 'Discover and book verified DJs for your upcoming concerts, club nights, and festivals.',
      highlightLabel: 'Book a DJ',
      targetUrl: '/booking',
    },
  ],
};

export function OnboardingChecklistCard({
  roleFilter,
  compact = false,
  className = '',
}: OnboardingChecklistCardProps) {
  const navigate = useNavigate();
  const { data: status, isLoading } = useOnboardingStatus();
  const updateState = useUpdateOnboardingState();

  const [selectedRoleTab, setSelectedRoleTab] = useState<SupportedOnboardingRole | null>(null);
  const [showTourModal, setShowTourModal] = useState(false);
  const [tourStepIdx, setTourStepIdx] = useState(0);
  const [showPermissionPriming, setShowPermissionPriming] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [localDismissed, setLocalDismissed] = useState(false);

  if (isLoading || !status || localDismissed) return null;

  const activeRole: SupportedOnboardingRole =
    roleFilter || selectedRoleTab || status.primaryRole || 'USER';
  const checklist = status.checklistsByRole?.[activeRole] || status.activeChecklist;
  if (!checklist) return null;

  // Never show the onboarding checklist once the role's onboarding is complete/activated or dismissed
  const isRoleComplete =
    checklist.isActivated ||
    checklist.progressPercent >= 100 ||
    Boolean(status.completedRoles?.[activeRole]) ||
    Boolean(status.onboardingCompletedAt && activeRole === status.primaryRole) ||
    (checklist.totalRequiredCount > 0 &&
      checklist.completedRequiredCount >= checklist.totalRequiredCount);

  const isRoleDismissed = Boolean(status.state?.checklistDismissedByRole?.[activeRole]);

  if (isRoleComplete || isRoleDismissed) {
    return null;
  }

  const roles = status.roles?.length ? status.roles : [status.primaryRole];
  const RoleIcon = ROLE_META[activeRole]?.icon || Headphones;
  const tourSteps = TOUR_STEPS_BY_ROLE[activeRole] || TOUR_STEPS_BY_ROLE.USER;

  const nextIncompleteItem = checklist.items.find((item) => !item.completed && !item.optional) ||
    checklist.items.find((item) => !item.completed);

  const notificationPermissionGranted =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted';

  const handleRequestNotificationsAfterPriming = async () => {
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        await Notification.requestPermission();
      }
    } catch {
      // ignore
    } finally {
      updateState.mutate({ permissionPrimed: true });
      setShowPermissionPriming(false);
    }
  };

  const handleFinishTour = () => {
    updateState.mutate({ tourCompleted: true });
    setShowTourModal(false);
    setTourStepIdx(0);
  };

  if (minimized) {
    return (
      <div
        className={`rounded-2xl border border-[#FFF559]/25 bg-[#121212] px-4 py-3 flex items-center justify-between gap-3 ${className}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#FFF559]/15 border border-[#FFF559]/30 flex items-center justify-center flex-shrink-0">
            <RoleIcon className="w-4 h-4 text-[#FFF559]" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">
              {checklist.label} • {checklist.progressPercent}% Complete
            </p>
            <p className="text-[0.75rem] text-neutral-400 truncate">{checklist.primaryGoal}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="px-[0.9em] py-[0.45em] rounded-xl bg-[#FFF559] text-black text-xs font-bold hover:brightness-105 transition-all"
          >
            Expand
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-white/10 bg-[#111111] p-4 sm:p-6 shadow-xl relative overflow-hidden ${className}`}
    >
      {/* Subtle top accent bar */}
      <div className="absolute inset-x-0 top-0 h-1 bg-white/5">
        <div
          className="h-full bg-[#FFF559] transition-all duration-500"
          style={{ width: `${checklist.progressPercent}%` }}
        />
      </div>

      {/* Header & Role Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFF559]/15 border border-[#FFF559]/30 flex items-center justify-center flex-shrink-0 mt-0.5">
            <RoleIcon className="w-5 h-5 text-[#FFF559]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[0.6875rem] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#FFF559]/15 text-[#FFF559] border border-[#FFF559]/30">
                Onboarding Checklist
              </span>
              {checklist.isActivated && (
                <span className="text-[0.6875rem] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  Activated
                </span>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-bold text-white mt-1">{checklist.label}</h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Primary goal: <span className="text-neutral-200 font-medium">{checklist.primaryGoal}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={() => {
              setTourStepIdx(0);
              setShowTourModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-[0.85em] py-[0.45em] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-neutral-200 transition-colors"
          >
            <Compass className="w-3.5 h-3.5 text-[#FFF559]" />
            <span>Product Tour</span>
          </button>

          <Link
            to={`/onboarding/setup?role=${activeRole}`}
            className="inline-flex items-center gap-1.5 px-[0.9em] py-[0.45em] rounded-xl bg-[#FFF559]/15 border border-[#FFF559]/35 hover:bg-[#FFF559]/25 text-xs font-bold text-[#FFF559] transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Setup Wizard</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              setLocalDismissed(true);
              updateState.mutate({ checklistDismissedRole: activeRole });
            }}
            aria-label="Dismiss onboarding checklist"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Multi-role switcher tabs + Add Role option */}
      <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
        {roles.map((r) => {
          const meta = ROLE_META[r];
          if (!meta) return null;
          const Icon = meta.icon;
          const roleChecklist = status.checklistsByRole?.[r];
          const isSelected = r === activeRole;
          return (
            <button
              key={r}
              type="button"
              onClick={() => setSelectedRoleTab(r)}
              className={`inline-flex items-center gap-2 px-[0.9em] py-[0.45em] rounded-xl text-xs font-semibold border transition-all flex-shrink-0 ${
                isSelected
                  ? 'bg-[#FFF559] text-black border-[#FFF559]'
                  : 'bg-[#1A1A1A] text-neutral-300 border-white/10 hover:border-white/25'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{meta.shortLabel}</span>
              {roleChecklist && (
                <span
                  className={`text-[0.6875rem] px-1.5 py-0.2 rounded-full ${
                    isSelected ? 'bg-black/15 text-black font-bold' : 'bg-white/10 text-neutral-300'
                  }`}
                >
                  {roleChecklist.progressPercent}%
                </span>
              )}
            </button>
          );
        })}

        <Link
          to="/onboarding/setup?step=roles"
          className="inline-flex items-center gap-1 px-[0.8em] py-[0.45em] rounded-xl text-xs font-medium bg-[#1A1A1A] text-neutral-400 hover:text-white border border-dashed border-white/15 hover:border-[#FFF559]/40 transition-colors flex-shrink-0"
        >
          <Plus className="w-3.5 h-3.5 text-[#FFF559]" />
          <span>Add / Manage Roles</span>
        </Link>
      </div>

      {/* Dynamic Progress Bar */}
      <div className="mt-4 bg-[#181818] border border-white/5 rounded-xl p-3">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="text-neutral-300 font-medium">
            {checklist.completedRequiredCount} of {checklist.totalRequiredCount} required milestones completed
          </span>
          <span className="font-bold text-[#FFF559]">{checklist.progressPercent}%</span>
        </div>
        <div className="w-full h-2 rounded-full bg-black overflow-hidden">
          <div
            className="h-full bg-[#FFF559] rounded-full transition-all duration-500"
            style={{ width: `${checklist.progressPercent}%` }}
          />
        </div>
      </div>

      {/* Coach Mark Highlight for Next Meaningful Action */}
      {nextIncompleteItem && (
        <div className="mt-4 rounded-xl border border-[#FFF559]/35 bg-[#FFF559]/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#FFF559] text-black flex items-center justify-center flex-shrink-0 font-bold text-xs">
              Next
            </div>
            <div>
              <p className="text-xs font-bold text-[#FFF559] uppercase tracking-wider">
                Recommended Next Step
              </p>
              <p className="text-sm font-bold text-white mt-0.5">{nextIncompleteItem.title}</p>
              <p className="text-xs text-neutral-300 mt-0.5">{nextIncompleteItem.description}</p>
            </div>
          </div>
          <Link
            to={nextIncompleteItem.actionUrl}
            className="inline-flex items-center justify-center gap-1.5 px-[1.1em] py-[0.55em] rounded-xl bg-[#FFF559] text-black font-bold text-xs hover:brightness-105 transition-all flex-shrink-0"
          >
            <span>{nextIncompleteItem.actionLabel}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Checklist Items */}
      {!compact && (
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {checklist.items.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-3 flex items-start justify-between gap-3 transition-all ${
                item.completed
                  ? 'border-emerald-500/25 bg-emerald-500/5'
                  : 'border-white/10 bg-[#171717] hover:border-white/25'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {item.completed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-4 h-4 text-neutral-500 flex-shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p
                      className={`text-xs font-bold ${
                        item.completed ? 'text-neutral-300 line-through' : 'text-white'
                      }`}
                    >
                      {item.title}
                    </p>
                    {item.optional && (
                      <span className="text-[0.625rem] uppercase tracking-wider px-1.5 py-0.2 rounded bg-white/10 text-neutral-400">
                        Optional
                      </span>
                    )}
                  </div>
                  <p className="text-[0.75rem] text-neutral-400 mt-0.5 line-clamp-2">
                    {item.description}
                  </p>
                </div>
              </div>

              {!item.completed && (
                <Link
                  to={item.actionUrl}
                  className="inline-flex items-center gap-1 px-[0.75em] py-[0.4em] rounded-lg bg-white/10 hover:bg-[#FFF559] hover:text-black text-white text-[0.75rem] font-semibold transition-colors flex-shrink-0"
                >
                  <span>{item.actionLabel}</span>
                  <ChevronRight className="w-3 h-3" />
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Post-Activation Engagement Actions for Activated Listeners */}
      {activeRole === 'USER' && checklist.isActivated && (
        <div className="mt-4 pt-4 border-t border-white/10">
          <p className="text-xs font-bold text-neutral-300 mb-2.5">
            First-mix activation complete! Explore optional ways to engage:
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/discover"
              className="inline-flex items-center gap-1.5 px-[0.85em] py-[0.45em] rounded-xl bg-[#1A1A1A] hover:bg-white/10 border border-white/10 text-xs text-white transition-colors"
            >
              <Headphones className="w-3.5 h-3.5 text-[#FFF559]" />
              <span>Follow a DJ</span>
            </Link>
            <Link
              to="/mixes"
              className="inline-flex items-center gap-1.5 px-[0.85em] py-[0.45em] rounded-xl bg-[#1A1A1A] hover:bg-white/10 border border-white/10 text-xs text-white transition-colors"
            >
              <Heart className="w-3.5 h-3.5 text-[#FFF559]" />
              <span>Like & Save Mixes</span>
            </Link>
            <Link
              to="/mixes"
              className="inline-flex items-center gap-1.5 px-[0.85em] py-[0.45em] rounded-xl bg-[#1A1A1A] hover:bg-white/10 border border-white/10 text-xs text-white transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#FFF559]" />
              <span>Download Offline Mixes</span>
            </Link>
            <Link
              to="/feed"
              className="inline-flex items-center gap-1.5 px-[0.85em] py-[0.45em] rounded-xl bg-[#1A1A1A] hover:bg-white/10 border border-white/10 text-xs text-white transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-[#FFF559]" />
              <span>Share a Mix</span>
            </Link>
          </div>
        </div>
      )}

      {/* Pattern 05 — Contextual Permission Priming */}
      {!notificationPermissionGranted && !status.state?.permissionPrimed && (
        <div className="mt-4 pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="w-4 h-4 text-[#FFF559] flex-shrink-0" />
            <p className="text-xs text-neutral-300">
              {activeRole === 'DJ'
                ? 'Want instant alerts when a client sends a booking request or comments on your mix?'
                : activeRole === 'EVENT_ORGANIZER'
                ? 'Want instant alerts when attendees purchase tickets or DJs respond to bookings?'
                : 'Want to know the moment your followed DJs drop a new mix or announce an event?'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPermissionPriming(true)}
            className="px-[0.9em] py-[0.45em] rounded-xl bg-white/10 hover:bg-[#FFF559] hover:text-black text-white text-xs font-semibold transition-colors flex-shrink-0 self-start sm:self-center"
          >
            Enable Alerts
          </button>
        </div>
      )}

      {/* Permission Priming Modal (Pattern 05) */}
      {showPermissionPriming && (
        <div className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121212] p-6 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF559]/15 border border-[#FFF559]/30 flex items-center justify-center mb-4">
              <Bell className="w-6 h-6 text-[#FFF559]" />
            </div>
            <h4 className="text-lg font-bold text-white">Stay Connected on Deck Salone</h4>
            <p className="text-sm text-neutral-300 mt-2">
              {activeRole === 'DJ'
                ? 'Enable notifications so you never miss a live booking enquiry, payout update, or fan comment on your published mixes.'
                : activeRole === 'EVENT_ORGANIZER'
                ? 'Enable notifications to receive real-time ticket purchase alerts, attendee updates, and DJ booking confirmations.'
                : 'Enable notifications to hear new mixes from your favourite DJs first and get early event announcements.'}
            </p>
            <ul className="mt-4 space-y-2 text-xs text-neutral-400">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#FFF559]" />
                <span>Respects your local quiet hours and frequency preferences</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#FFF559]" />
                <span>Customise or pause any category anytime in Account Settings</span>
              </li>
            </ul>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  updateState.mutate({ permissionPrimed: true });
                  setShowPermissionPriming(false);
                }}
                className="px-[1em] py-[0.55em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300 hover:bg-white/5"
              >
                Maybe Later
              </button>
              <button
                type="button"
                onClick={handleRequestNotificationsAfterPriming}
                className="px-[1.15em] py-[0.55em] rounded-xl bg-[#FFF559] text-black text-xs font-bold hover:brightness-105"
              >
                Continue & Allow
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Product Tour Modal (Pattern 04) */}
      {showTourModal && (
        <div className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-[#FFF559]">
                Product Tour • Step {tourStepIdx + 1} of {tourSteps.length}
              </span>
              <button
                type="button"
                onClick={() => setShowTourModal(false)}
                className="p-1 text-neutral-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h4 className="text-lg font-bold text-white">{tourSteps[tourStepIdx].title}</h4>
            <p className="text-sm text-neutral-300 mt-2">{tourSteps[tourStepIdx].description}</p>

            <div className="mt-5 flex items-center gap-1.5">
              {tourSteps.map((_, idx) => (
                <div
                  key={idx}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === tourStepIdx ? 'w-8 bg-[#FFF559]' : 'w-2 bg-white/20'
                  }`}
                />
              ))}
            </div>

            <div className="mt-6 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = tourSteps[tourStepIdx].targetUrl;
                  handleFinishTour();
                  navigate(target);
                }}
                className="text-xs font-semibold text-[#FFF559] hover:underline"
              >
                {tourSteps[tourStepIdx].highlightLabel} →
              </button>

              <div className="flex items-center gap-2">
                {tourStepIdx > 0 && (
                  <button
                    type="button"
                    onClick={() => setTourStepIdx((i) => i - 1)}
                    className="px-[0.9em] py-[0.5em] rounded-xl border border-white/15 text-xs font-semibold text-neutral-300"
                  >
                    Back
                  </button>
                )}
                {tourStepIdx < tourSteps.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setTourStepIdx((i) => i + 1)}
                    className="px-[1.1em] py-[0.5em] rounded-xl bg-[#FFF559] text-black text-xs font-bold"
                  >
                    Next
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleFinishTour}
                    className="px-[1.1em] py-[0.5em] rounded-xl bg-[#FFF559] text-black text-xs font-bold"
                  >
                    Done
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
