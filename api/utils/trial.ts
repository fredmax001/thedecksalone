const { prisma } = require('./prisma');
const { createNotification } = require('./notifications');
const { logger } = require('./logger');
const {
  getSubscriptionState,
  daysUntilExpiry,
  daysUntilGraceEnd,
  addMonths,
} = require('./subscription');

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const DJ_TRIAL_DAYS = 14;
const ADMIN_STAFF_ROLES = [
  'ADMIN',
  'SUPER_ADMIN',
  'MODERATOR',
  'FINANCE_ADMIN',
  'VERIFICATION_ADMIN',
  'SUPPORT_ADMIN',
];

export type UserCategory = 'DJ' | 'LISTENER' | 'EVENT_ORGANIZER' | 'ADMIN';

/**
 * Determine canonical user category for trial policy enforcement.
 * Preserves DJ priority so DJ accounts always follow the 14-day DJ policy.
 */
function resolveUserCategory(user: any, djProfile?: any): UserCategory {
  if (user && ADMIN_STAFF_ROLES.includes(user.role)) return 'ADMIN';
  const roles: string[] = Array.isArray(user?.roles) ? user.roles : [];
  // Explicit DJ role always follows the existing 14-day DJ trial policy
  if (user?.role === 'DJ' || roles.includes('DJ')) {
    return 'DJ';
  }
  // Event Organizers may have an internal djProfile (isPublic: false) for event ownership
  if (user?.role === 'EVENT_ORGANIZER' || roles.includes('EVENT_ORGANIZER')) {
    return 'EVENT_ORGANIZER';
  }
  if (djProfile?.id || user?.djProfile?.id) {
    return 'DJ';
  }
  return 'LISTENER';
}

/**
 * Calculates role-specific trial status.
 *
 * CRITICAL POLICY:
 * - DJs: Preserves the existing 14-day free trial unchanged (from djProfile.createdAt || user.createdAt),
 *   or an explicit promo trial if activated via campaign (`trialExpiresAt`).
 * - Listeners & Event Organizers: Uses explicit 1-calendar-month trial window (`trialActivatedAt` -> `trialExpiresAt`).
 * - Active paid subscriptions (Pro / Legend) always take precedence.
 * - Admin/Staff users automatically bypass trial restrictions.
 */
function calculateTrialStatus(user: any, djProfile?: any, now: Date = new Date()) {
  const category = resolveUserCategory(user, djProfile);

  if (category === 'ADMIN') {
    return {
      category,
      isSubscribed: true,
      isTrialActive: false,
      hasFeatureAccess: true,
      daysLeft: 999,
      trialStart: null,
      trialEnd: null,
      trialDurationLabel: 'Unlimited',
      status: 'admin_bypass',
    };
  }

  const profile = djProfile || user?.djProfile;
  const djSubState = getSubscriptionState(profile, now);
  const userSubState = getSubscriptionState(user, now);

  // Also honor any non-free, non-trial paid plan tier on Listener / Organizer accounts
  // (e.g., 'premium', 'vip', 'organizer_pro', 'paid') so active paid users are never
  // misclassified as free or overridden by a free trial.
  const NON_PAID_TIERS = new Set(['', 'free', 'trial']);
  const userTierNormalized = String(user?.subscriptionTier || '').toLowerCase();
  const hasExplicitPaidUserTier =
    !NON_PAID_TIERS.has(userTierNormalized) &&
    (!user?.subscriptionExpiresAt || new Date(user.subscriptionExpiresAt).getTime() > now.getTime());

  const effectiveSubState =
    djSubState === 'active' || djSubState === 'grace'
      ? djSubState
      : userSubState === 'active' || userSubState === 'grace'
        ? userSubState
        : hasExplicitPaidUserTier
          ? 'active'
          : userSubState;

  if (effectiveSubState === 'active' || effectiveSubState === 'grace') {
    const rawExpiry = profile?.subscriptionExpiresAt || user?.subscriptionExpiresAt;
    const expiresAt = rawExpiry ? new Date(rawExpiry) : null;
    const inGrace = effectiveSubState === 'grace';
    return {
      category,
      isSubscribed: true,
      isTrialActive: false,
      hasFeatureAccess: true,
      daysLeft: expiresAt
        ? inGrace
          ? daysUntilGraceEnd(expiresAt, now)
          : daysUntilExpiry(expiresAt, now)
        : 0,
      trialStart: null,
      trialEnd: expiresAt,
      subscriptionEnd: expiresAt,
      trialDurationLabel: 'Paid Plan',
      status: inGrace ? 'subscription_grace' : 'active_subscription',
    };
  }

  if (effectiveSubState === 'expired') {
    return {
      category,
      isSubscribed: false,
      isTrialActive: false,
      hasFeatureAccess: false,
      daysLeft: 0,
      trialStart: null,
      trialEnd: null,
      trialDurationLabel: category === 'DJ' ? '14 days' : '1 month',
      status: 'subscription_expired',
    };
  }

  const nowMs = now.getTime();

  // ── DJs: PRESERVE EXISTING 14-DAY FREE TRIAL UNCHANGED ─────────────────
  if (category === 'DJ') {
    // If an eligible expired DJ later claimed the existing-user campaign offer, respect that window
    if (user?.trialExpiresAt) {
      const explicitEndMs = new Date(user.trialExpiresAt).getTime();
      const explicitStart = user.trialActivatedAt ? new Date(user.trialActivatedAt) : null;
      const diffMs = explicitEndMs - nowMs;
      if (diffMs > 0) {
        return {
          category,
          isSubscribed: false,
          isTrialActive: true,
          hasFeatureAccess: true,
          daysLeft: Math.max(0, Math.ceil(diffMs / MS_PER_DAY)),
          trialStart: explicitStart,
          trialEnd: new Date(explicitEndMs),
          trialDurationLabel: '14 days',
          status: 'trial_active',
        };
      }
    }

    const trialStartDate = profile?.createdAt || user?.createdAt;
    const createdAt = trialStartDate ? new Date(trialStartDate).getTime() : nowMs;
    const trialDurationMs = DJ_TRIAL_DAYS * MS_PER_DAY;
    const trialEndMs = createdAt + trialDurationMs;
    const diffMs = trialEndMs - nowMs;
    const daysLeft = Math.max(0, Math.ceil(diffMs / MS_PER_DAY));
    const isTrialActive = diffMs > 0;

    return {
      category,
      isSubscribed: false,
      isTrialActive,
      hasFeatureAccess: isTrialActive,
      daysLeft,
      trialStart: new Date(createdAt),
      trialEnd: new Date(trialEndMs),
      trialDurationLabel: '14 days',
      status: isTrialActive ? 'trial_active' : 'trial_expired',
    };
  }

  // ── LISTENERS & EVENT ORGANIZERS: 1-CALENDAR-MONTH TRIAL ───────────────
  if (user?.trialExpiresAt) {
    const trialStart = user.trialActivatedAt ? new Date(user.trialActivatedAt) : null;
    const trialEnd = new Date(user.trialExpiresAt);
    const diffMs = trialEnd.getTime() - nowMs;
    const daysLeft = Math.max(0, Math.ceil(diffMs / MS_PER_DAY));
    const isTrialActive = diffMs > 0;

    return {
      category,
      isSubscribed: false,
      isTrialActive,
      hasFeatureAccess: isTrialActive,
      daysLeft,
      trialStart,
      trialEnd,
      trialDurationLabel: '1 month',
      status: isTrialActive ? 'trial_active' : 'trial_expired',
    };
  }

  return {
    category,
    isSubscribed: false,
    isTrialActive: false,
    hasFeatureAccess: false,
    daysLeft: 0,
    trialStart: null,
    trialEnd: null,
    trialDurationLabel: '1 month',
    status: user?.trialConsumed ? 'trial_expired' : 'no_trial',
  };
}

/**
 * Automatically grants a 1-calendar-month free trial to newly registered
 * eligible Listeners and Event Organizers.
 *
 * IMPORTANT: Explicitly skips DJ accounts so the existing 14-day DJ trial
 * remains completely unchanged.
 */
async function grantSignupTrialIfEligible(userId: string, role?: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { djProfile: true },
    });
    if (!user) return { granted: false, reason: 'USER_NOT_FOUND' };

    const category = resolveUserCategory(
      role ? { ...user, role } : user,
      user.djProfile
    );

    // Strictly preserve existing 14-day DJ trial — never grant 1-month trial to DJs
    if (category === 'DJ' || category === 'ADMIN') {
      return { granted: false, reason: 'DJ_USES_EXISTING_14D_POLICY' };
    }

    if (user.trialConsumed || user.trialActivatedAt) {
      return { granted: false, reason: 'ALREADY_CONSUMED' };
    }

    const paidState = getSubscriptionState(user);
    if (paidState === 'active' || paidState === 'grace') {
      return { granted: false, reason: 'ACTIVE_SUBSCRIPTION' };
    }

    const now = new Date();
    const expiresAt = addMonths(now, 1);

    const updated = await prisma.user.updateMany({
      where: { id: userId, trialConsumed: false },
      data: {
        trialActivatedAt: now,
        trialExpiresAt: expiresAt,
        trialSource: 'AUTO_SIGNUP_1M',
        trialConsumed: true,
        subscriptionTier: 'trial',
        subscriptionActivatedAt: now,
      },
    });

    if (updated.count === 0) {
      return { granted: false, reason: 'ALREADY_CONSUMED' };
    }

    const roleLabel = category === 'EVENT_ORGANIZER' ? 'Event Organizer' : 'Listener';
    const expiryStr = expiresAt.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

    await createNotification({
      userId,
      type: 'SUBSCRIPTION_STATUS',
      category: 'ACCOUNT',
      title: 'Welcome to Your 1-Month Free Access',
      body: `Your 1-month free ${roleLabel} access is now active through ${expiryStr}. Explore premium Deck Salone features with no automatic charges.`,
      actionUrl: '/pricing',
      idempotencyKey: `signup-trial-welcome:${userId}`,
      metadata: {
        trialSource: 'AUTO_SIGNUP_1M',
        trialExpiresAt: expiresAt.toISOString(),
        category,
        preferenceCategory: 'platformUpdates',
      },
    }).catch(() => {});

    logger.info(`[TrialPolicy] Granted 1-month signup trial to ${category} user ${userId} until ${expiresAt.toISOString()}`);
    return {
      granted: true,
      category,
      trialActivatedAt: now,
      trialExpiresAt: expiresAt,
      durationLabel: '1 month',
    };
  } catch (error: any) {
    logger.error('[TrialPolicy] Failed to grant signup trial:', { userId, error: error?.message });
    return { granted: false, reason: 'ERROR' };
  }
}

/**
 * Checks whether the existing-user promotional trial campaign is enabled in SystemConfig.
 */
async function isTrialCampaignEnabled(): Promise<boolean> {
  try {
    const cfg = await prisma.systemConfig.findUnique({
      where: { key: 'trial_campaign_enabled' },
    });
    if (!cfg) return true; // Enabled by default unless admin pauses/disables it
    return String(cfg.value).toLowerCase() !== 'false';
  } catch {
    return true;
  }
}

/**
 * Evaluates a user's eligibility for the existing-user Free Trial Activation Campaign.
 * Never overrides active paid subscriptions or active trials; prevents duplicates.
 */
async function getUserTrialEligibility(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { djProfile: true },
  });
  if (!user) return null;

  const category = resolveUserCategory(user, user.djProfile);
  const trialStatus = calculateTrialStatus(user, user.djProfile);
  const campaignEnabled = await isTrialCampaignEnabled();

  let eligible = false;
  let ineligibleReason: string | null = null;

  if (category === 'ADMIN') {
    ineligibleReason = 'Admin accounts already have full access.';
  } else if (trialStatus.isSubscribed) {
    ineligibleReason = 'You already have an active paid subscription.';
  } else if (trialStatus.isTrialActive) {
    ineligibleReason = 'You already have an active free trial.';
  } else if (user.trialConsumed) {
    ineligibleReason = 'Your account has already used its free trial offer.';
  } else if (!campaignEnabled) {
    ineligibleReason = 'This free access campaign is currently paused.';
  } else {
    eligible = true;
  }

  // DJs retain 14-day policy; Listeners & Event Organizers get 1 calendar month
  const offerDurationLabel = category === 'DJ' ? '14 days' : '1 month';
  const offerDurationDays = category === 'DJ' ? DJ_TRIAL_DAYS : 30;

  return {
    userId: user.id,
    category,
    campaignEnabled,
    eligible,
    ineligibleReason,
    offerDurationLabel,
    offerDurationDays,
    trialConsumed: Boolean(user.trialConsumed),
    trialActivatedAt: user.trialActivatedAt,
    trialExpiresAt: user.trialExpiresAt,
    trialSource: user.trialSource,
    trialStatus,
  };
}

/**
 * Atomically activates the existing-user campaign trial for an eligible account.
 * Enforces backend verification and prevents duplicate activations.
 */
async function activateCampaignTrial(userId: string) {
  const eligibility = await getUserTrialEligibility(userId);
  if (!eligibility) {
    return { success: false, statusCode: 404, error: 'User not found' };
  }
  if (!eligibility.eligible) {
    return {
      success: false,
      statusCode: 409,
      error: eligibility.ineligibleReason || 'Account is not eligible for this free access offer',
      eligibility,
    };
  }

  const now = new Date();
  const expiresAt =
    eligibility.category === 'DJ'
      ? new Date(now.getTime() + DJ_TRIAL_DAYS * MS_PER_DAY)
      : addMonths(now, 1);
  const trialSource =
    eligibility.category === 'DJ' ? 'PROMO_CAMPAIGN_14D' : 'PROMO_CAMPAIGN_1M';

  // Atomic conditional update guarantees zero race-condition duplicate activations
  const updated = await prisma.user.updateMany({
    where: {
      id: userId,
      trialConsumed: false,
      subscriptionTier: { notIn: ['pro', 'legend', 'premium', 'vip', 'organizer_pro', 'paid'] },
    },
    data: {
      trialActivatedAt: now,
      trialExpiresAt: expiresAt,
      trialSource,
      trialConsumed: true,
      subscriptionTier: 'trial',
      subscriptionActivatedAt: now,
      trialReminder7dSentAt: null,
      trialReminder24hSentAt: null,
      trialExpiredNotifiedAt: null,
    },
  });

  if (updated.count === 0) {
    return {
      success: false,
      statusCode: 409,
      error: 'Free access has already been activated on this account.',
    };
  }

  const expiryStr = expiresAt.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  await createNotification({
    userId,
    type: 'SUBSCRIPTION_STATUS',
    category: 'ACCOUNT',
    title: 'Your Free Access Is Active',
    body: `Your ${eligibility.offerDurationLabel} of Deck Salone free access is now active until ${expiryStr}. You will not be charged automatically when it ends.`,
    actionUrl: eligibility.category === 'DJ' ? '/dashboard/subscription' : '/pricing',
    idempotencyKey: `campaign-trial-activated:${userId}`,
    metadata: {
      trialSource,
      trialExpiresAt: expiresAt.toISOString(),
      category: eligibility.category,
      preferenceCategory: 'platformUpdates',
    },
  }).catch(() => {});

  logger.info(
    `[TrialCampaign] Activated ${eligibility.offerDurationLabel} trial for ${eligibility.category} user ${userId} until ${expiresAt.toISOString()}`
  );

  return {
    success: true,
    statusCode: 200,
    data: {
      activated: true,
      category: eligibility.category,
      durationLabel: eligibility.offerDurationLabel,
      trialActivatedAt: now.toISOString(),
      trialExpiresAt: expiresAt.toISOString(),
      trialSource,
    },
  };
}

/**
 * Middleware to enforce trial or active subscription on major features.
 * Preserves existing 14-day DJ trial checks while also honoring 1-month
 * Listener & Event Organizer trials.
 */
async function requireTrialOrSubscription(req: any, res: any, next: any) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    if (ADMIN_STAFF_ROLES.includes(req.user.role)) {
      req.trialStatus = {
        category: 'ADMIN',
        isSubscribed: true,
        isTrialActive: false,
        hasFeatureAccess: true,
        daysLeft: 999,
        status: 'admin_bypass',
      };
      return next();
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { djProfile: true },
    });

    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const trial = calculateTrialStatus(user, user.djProfile);

    if (!trial.hasFeatureAccess) {
      const expiredSubscription = trial.status === 'subscription_expired';
      const durationText = trial.category === 'DJ' ? '14-day' : '1-month';
      return res.status(403).json({
        success: false,
        error: expiredSubscription
          ? 'Your subscription has expired. Renew your plan to access this feature.'
          : `Your ${durationText} free access has expired. Choose a subscription plan to continue.`,
        requiresSubscription: true,
        subscriptionExpired: expiredSubscription,
        trialStatus: trial,
      });
    }

    req.trialStatus = trial;
    next();
  } catch (error: any) {
    logger.error('Error in requireTrialOrSubscription middleware:', { error: error.message });
    return res.status(500).json({ success: false, error: error.message || 'Internal server error' });
  }
}

/**
 * Automated idempotent trial reminders (7-day & 24-hour) and trial expiration sweep
 * across ALL user categories (Listeners, Event Organizers, and DJs).
 *
 * - Never deletes user accounts or uploaded mixes/content.
 * - Never auto-charges on expiry.
 * - Protected against duplicate notifications via DB timestamp flags.
 */
async function processRoleTrialRemindersAndExpirations(now: Date = new Date()) {
  const stats = { reminded7d: 0, reminded24h: 0, expired: 0 };

  try {
    // 1. Process explicit role trials (Listeners, Event Organizers, and campaign-activated DJs)
    const trialUsers = await prisma.user.findMany({
      where: {
        role: { notIn: ADMIN_STAFF_ROLES },
        status: 'ACTIVE',
        trialExpiresAt: { not: null },
        subscriptionTier: { notIn: ['pro', 'legend'] },
      },
      include: { djProfile: true },
    });

    const nowMs = now.getTime();

    for (const user of trialUsers) {
      const category = resolveUserCategory(user, user.djProfile);
      const djSubState = getSubscriptionState(user.djProfile, now);
      if (djSubState === 'active' || djSubState === 'grace') continue;

      const expiresAt = new Date(user.trialExpiresAt);
      const diffMs = expiresAt.getTime() - nowMs;
      const plansUrl = category === 'DJ' ? '/dashboard/subscription' : '/pricing';
      const exactExpiryDate = expiresAt.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });

      // A. Trial Expired -> revoke trial entitlement, keep account & all content intact
      if (diffMs <= 0) {
        if (user.subscriptionTier === 'trial' || !user.trialExpiredNotifiedAt) {
          await prisma.user.update({
            where: { id: user.id },
            data: {
              ...(user.subscriptionTier === 'trial' ? { subscriptionTier: 'free' } : {}),
              trialExpiredNotifiedAt: user.trialExpiredNotifiedAt || now,
            },
          });

          if (!user.trialExpiredNotifiedAt) {
            await createNotification({
              userId: user.id,
              type: 'SUBSCRIPTION_STATUS',
              category: 'ACCOUNT',
              title: 'Your Free Access Has Ended',
              body: `Your Deck Salone free access ended on ${exactExpiryDate}. Your account and all uploaded content remain safe. Choose a subscription plan to continue enjoying premium features.`,
              actionUrl: plansUrl,
              idempotencyKey: `trial-expired:${user.id}:${expiresAt.toISOString().slice(0, 10)}`,
              sendEmail: true,
              emailSubject: 'Your Deck Salone Free Access Has Ended',
              metadata: {
                ctaLabel: 'View Subscription Plans',
                trialExpiresAt: expiresAt.toISOString(),
                preferenceCategory: 'platformUpdates',
              },
            }).catch(() => {});
            stats.expired++;
          }
        }
        continue;
      }

      // B. 24-hour reminder (<= 24 hours remaining, > 0)
      if (diffMs <= 24 * MS_PER_HOUR && !user.trialReminder24hSentAt) {
        await prisma.user.update({
          where: { id: user.id },
          data: { trialReminder24hSentAt: now },
        });
        await createNotification({
          userId: user.id,
          type: 'SUBSCRIPTION_STATUS',
          category: 'ACCOUNT',
          title: 'Your Free Access Ends in 24 Hours',
          body: `Your Deck Salone free access expires on ${exactExpiryDate}. Choose your subscription plan now to keep uninterrupted access to premium features.`,
          actionUrl: plansUrl,
          idempotencyKey: `trial-24h:${user.id}:${expiresAt.toISOString().slice(0, 10)}`,
          sendEmail: true,
          emailSubject: 'Your Deck Salone Free Access Ends in 24 Hours',
          metadata: {
            ctaLabel: 'View Subscription Plans',
            trialExpiresAt: expiresAt.toISOString(),
            preferenceCategory: 'platformUpdates',
          },
        }).catch(() => {});
        stats.reminded24h++;
        continue;
      }

      // C. 7-day reminder (<= 7 days remaining and > 24 hours)
      if (diffMs <= 7 * MS_PER_DAY && diffMs > 24 * MS_PER_HOUR && !user.trialReminder7dSentAt) {
        await prisma.user.update({
          where: { id: user.id },
          data: { trialReminder7dSentAt: now },
        });
        await createNotification({
          userId: user.id,
          type: 'SUBSCRIPTION_STATUS',
          category: 'ACCOUNT',
          title: 'Your Free Access Ends in 7 Days!',
          body: "Your Deck Salone free access is coming to an end in 7 days. We hope you've enjoyed exploring the platform. Choose your subscription plan to continue enjoying your premium features without interruption.",
          actionUrl: plansUrl,
          idempotencyKey: `trial-7d:${user.id}:${expiresAt.toISOString().slice(0, 10)}`,
          sendEmail: true,
          emailSubject: 'Your Free Access Ends in 7 Days!',
          metadata: {
            ctaLabel: 'View Subscription Plans',
            trialExpiresAt: expiresAt.toISOString(),
            preferenceCategory: 'platformUpdates',
          },
        }).catch(() => {});
        stats.reminded7d++;
      }
    }

    // 2. Existing 14-day DJ trial notifications (preserved intact, idempotent)
    await checkAndSendTrialNotifications(now, stats);
  } catch (err: any) {
    logger.error('[TrialNotifier] Error in role trial reminder/expiration sweep:', {
      error: err?.message,
    });
  }

  return stats;
}

/**
 * Checks all free DJ accounts on the existing 14-day DJ trial and sends
 * 7-day, 24-hour, and expiry notifications cleanly without emojis or duplicates.
 */
async function checkAndSendTrialNotifications(
  now: Date = new Date(),
  stats?: { reminded7d: number; reminded24h: number; expired: number }
) {
  try {
    const freeDjs = await prisma.user.findMany({
      where: {
        role: 'DJ',
        status: 'ACTIVE',
        trialExpiresAt: null, // Handled above if explicit campaign trial is set
        OR: [
          { djProfile: { is: null } },
          {
            djProfile: {
              isPro: false,
              subscriptionTier: { notIn: ['pro', 'legend'] },
            },
          },
        ],
      },
      include: { djProfile: true },
    });

    const nowMs = now.getTime();

    for (const user of freeDjs) {
      const trial = calculateTrialStatus(user, user.djProfile, now);
      if (!trial.trialEnd) continue;
      const expiresAt = new Date(trial.trialEnd);
      const diffMs = expiresAt.getTime() - nowMs;
      const exactExpiryDate = expiresAt.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });

      // 7-day reminder for 14-day DJ trial
      if (trial.isTrialActive && diffMs <= 7 * MS_PER_DAY && diffMs > 24 * MS_PER_HOUR && !user.trialReminder7dSentAt) {
        await prisma.user.update({
          where: { id: user.id },
          data: { trialReminder7dSentAt: now },
        });
        await createNotification({
          userId: user.id,
          type: 'SUBSCRIPTION_STATUS',
          category: 'ACCOUNT',
          title: 'Your Free Access Ends in 7 Days!',
          body: "Your Deck Salone free access is coming to an end in 7 days. We hope you've enjoyed exploring the platform. Choose your subscription plan to continue enjoying your premium features without interruption.",
          actionUrl: '/dashboard/subscription',
          idempotencyKey: `dj-trial-7d:${user.id}`,
          sendEmail: true,
          emailSubject: 'Your Free Access Ends in 7 Days!',
          metadata: { ctaLabel: 'View Subscription Plans', trialExpiresAt: expiresAt.toISOString() },
        }).catch(() => {});
        if (stats) stats.reminded7d++;
      }

      // 24-hour reminder for 14-day DJ trial
      if (trial.isTrialActive && diffMs <= 24 * MS_PER_HOUR && diffMs > 0 && !user.trialReminder24hSentAt) {
        await prisma.user.update({
          where: { id: user.id },
          data: { trialReminder24hSentAt: now },
        });
        await createNotification({
          userId: user.id,
          type: 'SUBSCRIPTION_STATUS',
          category: 'ACCOUNT',
          title: 'Your Free Access Ends in 24 Hours',
          body: `Your 14-day DJ free access ends on ${exactExpiryDate}. Choose your subscription plan to continue uploading mixes and using Pro DJ tools without interruption.`,
          actionUrl: '/dashboard/subscription',
          idempotencyKey: `dj-trial-24h:${user.id}`,
          sendEmail: true,
          emailSubject: 'Your Deck Salone Free Access Ends in 24 Hours',
          metadata: { ctaLabel: 'View Subscription Plans', trialExpiresAt: expiresAt.toISOString() },
        }).catch(() => {});
        if (stats) stats.reminded24h++;
      }

      // Expired 14-day DJ trial notification (retains account & all uploaded mixes)
      if (!trial.isTrialActive && diffMs <= 0 && !user.trialExpiredNotifiedAt) {
        const legacyExpiry = await prisma.notification.findFirst({
          where: {
            userId: user.id,
            title: { contains: 'Free Trial Expired' },
          },
        });
        await prisma.user.update({
          where: { id: user.id },
          data: { trialExpiredNotifiedAt: now },
        });
        if (!legacyExpiry) {
          await createNotification({
            userId: user.id,
            type: 'SUBSCRIPTION_STATUS',
            category: 'ACCOUNT',
            title: 'Your Free Access Has Ended',
            body: 'Your 14-day DJ free access has ended. Your account and uploaded mixes remain safe. Choose a subscription plan to continue using Pro features.',
            actionUrl: '/dashboard/subscription',
            idempotencyKey: `dj-trial-expired:${user.id}`,
            sendEmail: true,
            emailSubject: 'Your Deck Salone 14-Day Free Access Has Ended',
            metadata: { ctaLabel: 'View Subscription Plans', trialExpiresAt: expiresAt.toISOString() },
          }).catch(() => {});
          if (stats) stats.expired++;
        }
      }
    }
  } catch (err: any) {
    logger.error('[TrialNotifier] Error checking DJ trials:', { error: err.message });
  }
}

module.exports = {
  DJ_TRIAL_DAYS,
  resolveUserCategory,
  calculateTrialStatus,
  grantSignupTrialIfEligible,
  isTrialCampaignEnabled,
  getUserTrialEligibility,
  activateCampaignTrial,
  requireTrialOrSubscription,
  processRoleTrialRemindersAndExpirations,
  checkAndSendTrialNotifications,
};
