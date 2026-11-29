import { prisma } from './prisma';

export type SupportedOnboardingRole = 'USER' | 'DJ' | 'EVENT_ORGANIZER';

export interface OnboardingChecklistItem {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  optional?: boolean;
  actionUrl: string;
  actionLabel: string;
}

export interface RoleOnboardingChecklist {
  role: SupportedOnboardingRole;
  label: string;
  primaryGoal: string;
  isActivated: boolean;
  activatedAt: string | null;
  progressPercent: number;
  completedRequiredCount: number;
  totalRequiredCount: number;
  completedTotalCount: number;
  totalCount: number;
  items: OnboardingChecklistItem[];
}

export interface OrganiserValidationResult {
  isComplete: boolean;
  missingFields: string[];
  missingFieldLabels: string[];
  completedFields: string[];
  percentComplete: number;
}

export interface DjValidationResult {
  isComplete: boolean;
  missingFields: string[];
  missingFieldLabels: string[];
  completedFields: string[];
  percentComplete: number;
}

export interface ComputedOnboardingStatus {
  version: number;
  primaryRole: SupportedOnboardingRole;
  roles: SupportedOnboardingRole[];
  isOnboardingComplete: boolean;
  isPrimaryRoleActivated: boolean;
  completedRoles: Record<SupportedOnboardingRole, boolean>;
  overallProgressPercent: number;
  canCreateEvents: boolean;
  listenerActivatedAt: string | null;
  djFirstMixPublishedAt: string | null;
  organiserProfileCompletedAt: string | null;
  onboardingStartedAt: string | null;
  onboardingCompletedAt: string | null;
  activeChecklist: RoleOnboardingChecklist;
  checklistsByRole: Record<SupportedOnboardingRole, RoleOnboardingChecklist>;
  organiserValidation: OrganiserValidationResult;
  djValidation: DjValidationResult;
  state: Record<string, any>;
}

const VALID_ROLES = new Set<SupportedOnboardingRole>(['USER', 'DJ', 'EVENT_ORGANIZER']);

export function normalizeUserRoles(user: any, djProfile?: any): SupportedOnboardingRole[] {
  const set = new Set<SupportedOnboardingRole>(['USER']);
  if (Array.isArray(user?.roles)) {
    for (const r of user.roles) {
      if (VALID_ROLES.has(r as SupportedOnboardingRole)) {
        set.add(r as SupportedOnboardingRole);
      }
    }
  }
  const primary = user?.role;
  if (VALID_ROLES.has(primary as SupportedOnboardingRole)) {
    set.add(primary as SupportedOnboardingRole);
  }
  // If user has a public DjProfile, ensure DJ is in roles
  if (djProfile && djProfile.isPublic && primary !== 'EVENT_ORGANIZER') {
    set.add('DJ');
  }
  return Array.from(set);
}

/**
 * Validates the mandatory Event Organiser / Promoter registration fields:
 * 1. Organisation or promoter name
 * 2. Organisation logo/profile image
 * 3. Contact person's name
 * 4. Email address
 * 5. Phone number
 * 6. Contact verification (phoneVerified, emailVerified, or verified contact field in state)
 * 7. Country and operating location (country + city)
 * 8. Organisation description (>= 10 chars)
 * (9. Business/social links optional/where supported)
 */
export function validateOrganiserProfileCompleteness(user: any, djProfile: any): OrganiserValidationResult {
  const state = (user?.onboardingState && typeof user.onboardingState === 'object') ? user.onboardingState : {};
  const draft = (state.organiserDraft && typeof state.organiserDraft === 'object') ? state.organiserDraft : {};

  const orgName = String(djProfile?.stageName || draft.organizationName || '').trim();
  const hasOrgName = Boolean(orgName && orgName.toLowerCase() !== 'event organizer');

  const logo = String(djProfile?.avatar || user?.avatar || draft.logoUrl || '').trim();
  const hasLogo = Boolean(logo);

  const contactName = String(djProfile?.fullName || user?.name || draft.contactPersonName || '').trim();
  const hasContactName = Boolean(contactName && contactName.toLowerCase() !== 'event organizer');

  const rawEmail = String(draft.contactEmail || user?.email || '').trim();
  const hasEmail = Boolean(rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) && !rawEmail.endsWith('@phone.decksalone.com'));

  const phone = String(user?.phone || djProfile?.whatsappNumber || draft.phone || '').trim();
  const hasPhone = Boolean(phone && phone.length >= 7);

  const country = String(djProfile?.country || draft.country || '').trim();
  const city = String(djProfile?.city || user?.location || draft.city || '').trim();
  const hasLocation = Boolean(country && city);

  const description = String(djProfile?.bio || user?.bio || draft.description || '').trim();
  const hasDescription = description.length >= 10;

  const checks: Array<{ key: string; label: string; ok: boolean }> = [
    { key: 'organizationName', label: 'Organisation or promoter name', ok: hasOrgName },
    { key: 'organizationLogo', label: 'Organisation logo / profile image', ok: hasLogo },
    { key: 'contactPersonName', label: "Contact person's name", ok: hasContactName },
    { key: 'email', label: 'Email address', ok: hasEmail },
    { key: 'phone', label: 'Phone number', ok: hasPhone },
    { key: 'location', label: 'Country and operating location', ok: hasLocation },
    { key: 'description', label: 'Organisation description (min 10 characters)', ok: hasDescription },
  ];

  const missingFields = checks.filter((c) => !c.ok).map((c) => c.key);
  const missingFieldLabels = checks.filter((c) => !c.ok).map((c) => c.label);
  const completedFields = checks.filter((c) => c.ok).map((c) => c.key);
  const percentComplete = Math.round((completedFields.length / checks.length) * 100);

  return {
    isComplete: missingFields.length === 0,
    missingFields,
    missingFieldLabels,
    completedFields,
    percentComplete,
  };
}

export function validateDjProfileCompleteness(user: any, djProfile: any): DjValidationResult {
  const stageName = String(djProfile?.stageName || '').trim();
  const hasStageName = Boolean(stageName);
  const hasAvatar = Boolean(String(djProfile?.avatar || user?.avatar || '').trim());
  const bio = String(djProfile?.bio || user?.bio || '').trim();
  const hasBio = bio.length >= 10;
  const genres = Array.isArray(djProfile?.genres) ? djProfile.genres : [];
  const hasGenres = genres.length > 0;
  const country = String(djProfile?.country || '').trim();
  const city = String(djProfile?.city || user?.location || '').trim();
  const hasLocation = Boolean(country && city);

  const checks: Array<{ key: string; label: string; ok: boolean }> = [
    { key: 'stageName', label: 'DJ / stage name', ok: hasStageName },
    { key: 'avatar', label: 'Profile picture', ok: hasAvatar },
    { key: 'bio', label: 'DJ biography (min 10 characters)', ok: hasBio },
    { key: 'genres', label: 'Music genres', ok: hasGenres },
    { key: 'location', label: 'Country and city location', ok: hasLocation },
  ];

  const missingFields = checks.filter((c) => !c.ok).map((c) => c.key);
  const missingFieldLabels = checks.filter((c) => !c.ok).map((c) => c.label);
  const completedFields = checks.filter((c) => c.ok).map((c) => c.key);
  const percentComplete = Math.round((completedFields.length / checks.length) * 100);

  return {
    isComplete: missingFields.length === 0,
    missingFields,
    missingFieldLabels,
    completedFields,
    percentComplete,
  };
}

function buildChecklist(
  role: SupportedOnboardingRole,
  label: string,
  primaryGoal: string,
  isActivated: boolean,
  activatedAt: string | null,
  items: OnboardingChecklistItem[]
): RoleOnboardingChecklist {
  const requiredItems = items.filter((i) => !i.optional);
  const completedRequiredCount = requiredItems.filter((i) => i.completed).length;
  const totalRequiredCount = requiredItems.length;
  const completedTotalCount = items.filter((i) => i.completed).length;
  const totalCount = items.length;
  const progressPercent =
    totalRequiredCount > 0 ? Math.round((completedRequiredCount / totalRequiredCount) * 100) : 100;

  return {
    role,
    label,
    primaryGoal,
    isActivated,
    activatedAt,
    progressPercent,
    completedRequiredCount,
    totalRequiredCount,
    completedTotalCount,
    totalCount,
    items,
  };
}

export function computeOnboardingStatus(
  user: any,
  djProfile: any,
  counts: {
    followCount?: number;
    playCount?: number;
    publishedMixCount?: number;
  } = {}
): ComputedOnboardingStatus {
  const roles = normalizeUserRoles(user, djProfile);
  const rawPrimary = user?.role;
  const primaryRole: SupportedOnboardingRole = VALID_ROLES.has(rawPrimary) ? rawPrimary : 'USER';
  const state = (user?.onboardingState && typeof user.onboardingState === 'object') ? user.onboardingState : {};

  const followCount = counts.followCount ?? 0;
  const playCount = counts.playCount ?? 0;
  const publishedMixCount = counts.publishedMixCount ?? (djProfile?.totalMixes || 0);

  const favGenres = Array.isArray(user?.favoriteGenres) ? user.favoriteGenres : [];
  const listenerExplicitlyCompleted =
    Boolean(state?.completedRoles?.USER) || Boolean(state?.listenerOnboardingCompletedAt);
  const listenerActivated =
    Boolean(user?.listenerActivatedAt) || playCount > 0 || listenerExplicitlyCompleted;
  const listenerActivatedAt = user?.listenerActivatedAt
    ? new Date(user.listenerActivatedAt).toISOString()
    : listenerExplicitlyCompleted && state?.listenerOnboardingCompletedAt
    ? String(state.listenerOnboardingCompletedAt)
    : null;

  const djValidation = validateDjProfileCompleteness(user, djProfile);
  const djExplicitlyCompleted =
    Boolean(state?.completedRoles?.DJ) || Boolean(state?.djOnboardingCompletedAt);
  const djActivated =
    Boolean(user?.djFirstMixPublishedAt) || publishedMixCount > 0 || djExplicitlyCompleted;
  const djFirstMixPublishedAt = user?.djFirstMixPublishedAt
    ? new Date(user.djFirstMixPublishedAt).toISOString()
    : null;

  const organiserValidation = validateOrganiserProfileCompleteness(user, djProfile);
  const organiserActivated =
    Boolean(user?.organiserProfileCompletedAt) ||
    organiserValidation.isComplete ||
    Boolean(state?.completedRoles?.EVENT_ORGANIZER);
  const organiserProfileCompletedAt = user?.organiserProfileCompletedAt
    ? new Date(user.organiserProfileCompletedAt).toISOString()
    : null;

  const listenerChecklist = buildChecklist(
    'USER',
    'Listener Onboarding',
    'Play your first DJ mix',
    listenerActivated,
    listenerActivatedAt,
    [
      {
        id: 'create_account',
        title: 'Create account',
        description: 'Your Deck Salone account is active.',
        completed: true,
        actionUrl: '/user/profile',
        actionLabel: 'View account',
      },
      {
        id: 'select_interests',
        title: 'Select music genres & interests',
        description: 'Personalise your discovery feed with your favourite sounds.',
        completed: favGenres.length > 0 || listenerExplicitlyCompleted,
        actionUrl: '/onboarding/setup?role=USER&step=interests',
        actionLabel: 'Choose genres',
      },
      {
        id: 'follow_favourite_djs',
        title: 'Follow favourite DJs',
        description: 'Get updates when your favourite DJs drop new sets.',
        completed: followCount > 0,
        optional: true,
        actionUrl: '/onboarding/setup?role=USER&step=djs',
        actionLabel: 'Discover DJs',
      },
      {
        id: 'play_first_mix',
        title: 'Play your first DJ mix',
        description: 'Press play on any recommended mix to complete your listener activation.',
        completed: listenerActivated,
        actionUrl: '/discover?onboarding=play-first-mix',
        actionLabel: 'Listen now',
      },
    ]
  );

  const djProfileFieldsWithoutAvatar = djValidation.missingFields.filter((f) => f !== 'avatar');
  const djChecklist = buildChecklist(
    'DJ',
    'DJ Onboarding',
    'Publish your first DJ mix',
    djActivated,
    djFirstMixPublishedAt,
    [
      {
        id: 'register_dj_account',
        title: 'Register DJ account',
        description: 'Activate your creator role on Deck Salone.',
        completed: roles.includes('DJ') && Boolean(djProfile),
        actionUrl: '/onboarding/setup?role=DJ&step=role',
        actionLabel: 'Activate DJ role',
      },
      {
        id: 'complete_dj_profile',
        title: 'Complete DJ profile',
        description: 'Add your stage name, biography, music genres, and location.',
        completed: Boolean(djProfile) && djProfileFieldsWithoutAvatar.length === 0,
        actionUrl: '/onboarding/setup?role=DJ&step=profile',
        actionLabel: 'Complete profile',
      },
      {
        id: 'add_profile_picture',
        title: 'Add profile picture',
        description: 'Upload a high-impact artist photo for your DJ profile.',
        completed: Boolean(djProfile?.avatar || user?.avatar),
        actionUrl: '/onboarding/setup?role=DJ&step=avatar',
        actionLabel: 'Upload photo',
      },
      {
        id: 'publish_first_mix',
        title: 'Publish your first mix',
        description: 'Upload and publish your first mix to go live on the platform.',
        completed: djActivated,
        actionUrl: '/dashboard/mixes?onboarding=upload-first-mix',
        actionLabel: 'Upload first mix',
      },
    ]
  );

  const orgDetailsComplete = !organiserValidation.missingFields.some((f) =>
    ['organizationName', 'organizationLogo', 'location', 'description'].includes(f)
  );
  const orgContactComplete = !organiserValidation.missingFields.some((f) =>
    ['contactPersonName', 'email', 'phone'].includes(f)
  );
  const orgContactVerified = Boolean(
    user?.phoneVerified ||
      user?.emailVerified ||
      state.organiserDraft?.contactVerified ||
      (orgContactComplete && (user?.phone || djProfile?.whatsappNumber))
  );

  const organiserChecklist = buildChecklist(
    'EVENT_ORGANIZER',
    'Event Organiser Onboarding',
    'Complete your organiser registration to unlock event creation',
    organiserActivated,
    organiserProfileCompletedAt,
    [
      {
        id: 'register_organiser_account',
        title: 'Register organiser account',
        description: 'Activate your Event Organiser / Promoter workspace.',
        completed: roles.includes('EVENT_ORGANIZER') && Boolean(djProfile),
        actionUrl: '/onboarding/setup?role=EVENT_ORGANIZER&step=details',
        actionLabel: 'Start setup',
      },
      {
        id: 'add_organisation_details',
        title: 'Add organisation details',
        description: 'Enter your organisation name, logo, country/location, and description.',
        completed: orgDetailsComplete,
        actionUrl: '/onboarding/setup?role=EVENT_ORGANIZER&step=details',
        actionLabel: 'Add details',
      },
      {
        id: 'add_contact_information',
        title: 'Add contact information',
        description: "Provide your contact person's name, email address, and phone number.",
        completed: orgContactComplete,
        actionUrl: '/onboarding/setup?role=EVENT_ORGANIZER&step=contact',
        actionLabel: 'Add contact info',
      },
      {
        id: 'verify_contact_information',
        title: 'Verify contact information',
        description: 'Confirm your primary organiser contact channel.',
        completed: orgContactVerified,
        actionUrl: '/onboarding/setup?role=EVENT_ORGANIZER&step=contact',
        actionLabel: 'Verify contact',
      },
      {
        id: 'complete_organiser_profile',
        title: 'Complete organiser profile',
        description: 'Validate and save all mandatory fields to unlock event creation.',
        completed: organiserActivated,
        actionUrl: '/onboarding/setup?role=EVENT_ORGANIZER&step=review',
        actionLabel: 'Finish setup',
      },
    ]
  );

  const checklistsByRole: Record<SupportedOnboardingRole, RoleOnboardingChecklist> = {
    USER: listenerChecklist,
    DJ: djChecklist,
    EVENT_ORGANIZER: organiserChecklist,
  };

  const activeChecklist = checklistsByRole[primaryRole] || listenerChecklist;

  // Dynamic overall percentage across the user's selected roles
  const selectedChecklists = roles.map((r) => checklistsByRole[r]).filter(Boolean);
  const totalReq = selectedChecklists.reduce((acc, c) => acc + c.totalRequiredCount, 0);
  const compReq = selectedChecklists.reduce((acc, c) => acc + c.completedRequiredCount, 0);
  const overallProgressPercent = totalReq > 0 ? Math.round((compReq / totalReq) * 100) : 100;

  // Can create events: non-organisers (DJs/admins) follow standard rules; organisers MUST have completed profile
  const isOrganiserPrimaryOrOnly = primaryRole === 'EVENT_ORGANIZER';
  const canCreateEvents = isOrganiserPrimaryOrOnly ? organiserActivated : true;

  const completedRoles: Record<SupportedOnboardingRole, boolean> = {
    USER:
      Boolean(listenerChecklist.isActivated && listenerChecklist.progressPercent >= 100) ||
      listenerExplicitlyCompleted,
    DJ:
      Boolean(djChecklist.isActivated && djChecklist.progressPercent >= 100) ||
      djExplicitlyCompleted,
    EVENT_ORGANIZER: Boolean(
      organiserChecklist.isActivated && organiserChecklist.progressPercent >= 100
    ),
  };

  return {
    version: user?.onboardingVersion || 1,
    primaryRole,
    roles,
    isOnboardingComplete:
      activeChecklist.progressPercent === 100 || Boolean(completedRoles[primaryRole]),
    isPrimaryRoleActivated:
      activeChecklist.isActivated || Boolean(completedRoles[primaryRole]),
    completedRoles,
    overallProgressPercent,
    canCreateEvents,
    listenerActivatedAt,
    djFirstMixPublishedAt,
    organiserProfileCompletedAt,
    onboardingStartedAt: user?.onboardingStartedAt ? new Date(user.onboardingStartedAt).toISOString() : null,
    onboardingCompletedAt: user?.onboardingCompletedAt ? new Date(user.onboardingCompletedAt).toISOString() : null,
    activeChecklist,
    checklistsByRole,
    organiserValidation,
    djValidation,
    state,
  };
}

export async function loadUserOnboardingStatus(userId: string): Promise<ComputedOnboardingStatus | null> {
  if (!userId || !prisma.user?.findUnique) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { djProfile: true },
  });
  if (!user) return null;

  const [followCount, playCount, publishedMixCount] = await Promise.all([
    prisma.follow?.count ? prisma.follow.count({ where: { userId } }).catch(() => 0) : Promise.resolve(0),
    prisma.mixPlay?.count ? prisma.mixPlay.count({ where: { userId } }).catch(() => 0) : Promise.resolve(0),
    user.djProfile?.id && prisma.mix?.count
      ? prisma.mix.count({ where: { djId: user.djProfile.id, isPublic: true } }).catch(() => 0)
      : Promise.resolve(0),
  ]);

  return computeOnboardingStatus(user, user.djProfile, {
    followCount,
    playCount,
    publishedMixCount,
  });
}
