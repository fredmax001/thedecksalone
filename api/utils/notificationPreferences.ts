/**
 * Single source of truth for Deck Salone's simplified notification preferences.
 *
 * Maps the 11 simplified user-facing category toggles (8 EVERYONE + 3 DJs ONLY)
 * onto existing User.notificationPreferences JSON keys and notification types
 * without introducing a duplicate preference store or DB schema.
 */

export const EVERYONE_NOTIFICATION_KEYS = [
  'newMixes',
  'commentsReplies',
  'likesReups',
  'newFollowers',
  'messages',
  'eventsBookings',
  'platformUpdates',
  'marketingPromotions',
] as const;

export const DJ_ONLY_NOTIFICATION_KEYS = [
  'mixMilestones',
  'weeklyDjReports',
  'verificationPlaylistUpdates',
] as const;

export type SimplifiedNotificationKey =
  | (typeof EVERYONE_NOTIFICATION_KEYS)[number]
  | (typeof DJ_ONLY_NOTIFICATION_KEYS)[number];

/** Legacy multi-channel keys kept in sync so existing checks honor the single toggle */
export const SIMPLIFIED_TO_LEGACY_KEYS: Record<SimplifiedNotificationKey, string[]> = {
  newMixes: ['inAppNewMixes', 'pushNewMixes', 'emailNewMixes'],
  commentsReplies: [
    'inAppComments',
    'pushComments',
    'emailComments',
    'inAppReviews',
    'pushReviews',
    'emailReviews',
  ],
  likesReups: ['inAppLikes', 'pushLikes', 'emailLikes', 'pushReups', 'emailReups'],
  newFollowers: ['inAppFollows', 'pushFollows', 'emailFollows'],
  messages: ['inAppMessages', 'pushMessages', 'emailMessages'],
  eventsBookings: [
    'inAppBookings',
    'pushBookings',
    'emailBookings',
    'inAppEvents',
    'pushEvents',
    'emailEvents',
    'pushTickets',
    'emailTickets',
  ],
  platformUpdates: [
    'inAppSystem',
    'pushSystem',
    'emailSystem',
    'pushSubscriptions',
    'emailSubscriptions',
  ],
  marketingPromotions: [
    'inAppPromotions',
    'pushPromotions',
    'emailPromotions',
    'promotions',
    'recommendations',
  ],
  mixMilestones: ['inAppDjActivity'],
  weeklyDjReports: ['emailWeeklyReport', 'pushWeeklyReport'],
  verificationPlaylistUpdates: ['emailVerifications', 'pushVerifications'],
};

/** Maps Prisma NotificationType (and intelligent rule categories) to a simplified key */
export const TYPE_TO_SIMPLIFIED_KEY: Record<string, SimplifiedNotificationKey> = {
  NEW_MIX: 'newMixes',
  MIX_UPLOAD_FAILED: 'newMixes',
  MIX_DOWNLOADED: 'newMixes',

  MIX_COMMENTED: 'commentsReplies',
  COMMENT_REPLIED: 'commentsReplies',
  COMMENT_LIKED: 'commentsReplies',
  REVIEW_RECEIVED: 'commentsReplies',

  MIX_LIKED: 'likesReups',
  MIX_LIKE: 'likesReups',
  MIX_REUPPED: 'likesReups',
  MIX_REUP: 'likesReups',

  NEW_FOLLOWER: 'newFollowers',

  NEW_MESSAGE: 'messages',

  BOOKING_CREATED: 'eventsBookings',
  BOOKING_STATUS_CHANGED: 'eventsBookings',
  COUNTER_OFFER: 'eventsBookings',
  PAYMENT_RECEIVED: 'eventsBookings',
  EVENT_REMINDER: 'eventsBookings',
  EVENT_CREATED: 'eventsBookings',
  EVENT_UPDATED: 'eventsBookings',
  EVENT_CANCELLED: 'eventsBookings',
  TICKET_PURCHASED: 'eventsBookings',
  TICKET_APPROVED: 'eventsBookings',
  TICKET_DECLINED: 'eventsBookings',

  SYSTEM: 'platformUpdates',
  SUBSCRIPTION_STATUS: 'platformUpdates',

  RECOMMENDATION: 'marketingPromotions',
  INACTIVITY_NUDGE: 'marketingPromotions',
  WEEKEND_WARMUP: 'marketingPromotions',

  DJ_MILESTONE: 'mixMilestones',
  MILESTONE: 'mixMilestones',
  VERIFICATION_STATUS: 'verificationPlaylistUpdates',
};

/**
 * Essential security & authentication notifications that can NEVER be disabled
 * by user notification preferences.
 */
export function isEssentialSecurityNotification(params: {
  type?: string;
  priority?: string;
  ruleCode?: string;
  metadata?: Record<string, any> | null;
}): boolean {
  const type = String(params.type || '').toUpperCase();
  const priority = String(params.priority || '').toUpperCase();
  const ruleCode = String(params.ruleCode || '').toUpperCase();
  const meta = params.metadata || {};

  if (type === 'SECURITY_ALERT' || type === 'PAYMENT_FAILED') return true;
  if (priority === 'CRITICAL') return true;
  if (meta.security === true || meta.essential === true) return true;
  if (
    ruleCode.startsWith('SECURITY_') ||
    ruleCode.startsWith('AUTH_') ||
    ruleCode.includes('PASSWORD') ||
    ruleCode.includes('VERIFICATION_REQUIRED')
  ) {
    return true;
  }
  return false;
}

/**
 * Resolve the simplified boolean map from stored User.notificationPreferences JSON.
 * Defaults every category to `true` unless explicitly set to `false` (either on
 * the simplified key or on all of its legacy keys).
 */
export function resolveSimplifiedPreferences(
  rawPrefs: Record<string, any> | null | undefined,
  includeDjCategories: boolean
): Record<string, boolean> {
  const prefs = rawPrefs && typeof rawPrefs === 'object' ? rawPrefs : {};
  const keys: readonly SimplifiedNotificationKey[] = includeDjCategories
    ? [...EVERYONE_NOTIFICATION_KEYS, ...DJ_ONLY_NOTIFICATION_KEYS]
    : [...EVERYONE_NOTIFICATION_KEYS];

  const resolved: Record<string, boolean> = {};
  for (const key of keys) {
    if (typeof prefs[key] === 'boolean') {
      resolved[key] = prefs[key];
      continue;
    }
    const legacyKeys = SIMPLIFIED_TO_LEGACY_KEYS[key] || [];
    const explicitlyFalse =
      legacyKeys.length > 0 &&
      legacyKeys.some((lk) => prefs[lk] === false) &&
      !legacyKeys.some((lk) => prefs[lk] === true);
    resolved[key] = !explicitlyFalse;
  }
  return resolved;
}

/**
 * Merge partial simplified preference updates into existing JSON while keeping
 * legacy channel keys synchronized. Non-DJ users cannot mutate DJ-only keys.
 */
export function mergeSimplifiedPreferences(
  currentPrefs: Record<string, any> | null | undefined,
  updates: Record<string, boolean>,
  isDj: boolean
): Record<string, any> {
  const next: Record<string, any> = {
    ...(currentPrefs && typeof currentPrefs === 'object' ? currentPrefs : {}),
  };

  const allowed = new Set<string>(
    isDj
      ? [...EVERYONE_NOTIFICATION_KEYS, ...DJ_ONLY_NOTIFICATION_KEYS]
      : [...EVERYONE_NOTIFICATION_KEYS]
  );

  for (const [key, value] of Object.entries(updates)) {
    if (typeof value !== 'boolean') continue;
    if (!allowed.has(key)) continue;

    next[key] = value;
    const legacyKeys = SIMPLIFIED_TO_LEGACY_KEYS[key as SimplifiedNotificationKey] || [];
    for (const lk of legacyKeys) {
      next[lk] = value;
    }
  }

  return next;
}

/**
 * Check whether a non-essential notification category is enabled for a user.
 */
export function isCategoryEnabledForUser(
  rawPrefs: Record<string, any> | null | undefined,
  params: {
    type?: string;
    category?: string;
    priority?: string;
    ruleCode?: string;
    metadata?: Record<string, any> | null;
  }
): boolean {
  if (isEssentialSecurityNotification(params)) {
    return true;
  }

  const prefs = rawPrefs && typeof rawPrefs === 'object' ? rawPrefs : {};
  const meta = params.metadata || {};

  // Explicit simplified category override in metadata (e.g. weeklyDjReports, marketingPromotions)
  let simplifiedKey: SimplifiedNotificationKey | undefined = meta.preferenceCategory;

  if (!simplifiedKey && params.ruleCode) {
    const rc = String(params.ruleCode).toUpperCase();
    if (rc.includes('WEEKLY_DJ') || rc.includes('WEEKLY_REPORT')) {
      simplifiedKey = 'weeklyDjReports';
    } else if (rc.includes('PLAYLIST') || rc.includes('VERIF')) {
      simplifiedKey = 'verificationPlaylistUpdates';
    } else if (rc.includes('MILESTONE')) {
      simplifiedKey = 'mixMilestones';
    } else if (rc.includes('PROMO') || rc.includes('TRIAL_CAMPAIGN') || rc.includes('MARKETING')) {
      simplifiedKey = 'marketingPromotions';
    }
  }

  if (!simplifiedKey && params.type) {
    simplifiedKey = TYPE_TO_SIMPLIFIED_KEY[String(params.type).toUpperCase()];
  }

  if (!simplifiedKey && params.category) {
    const cat = String(params.category).toUpperCase();
    if (cat === 'MARKETING' || cat === 'PROMOTION' || cat === 'RECOMMENDATION' || cat === 'RETENTION') {
      simplifiedKey = 'marketingPromotions';
    } else if (cat === 'MILESTONE') {
      simplifiedKey = 'mixMilestones';
    } else if (cat === 'BOOKING' || cat === 'EVENT') {
      simplifiedKey = 'eventsBookings';
    } else if (cat === 'MESSAGE') {
      simplifiedKey = 'messages';
    } else if (cat === 'SYSTEM') {
      simplifiedKey = 'platformUpdates';
    }
  }

  if (!simplifiedKey) return true;

  if (typeof prefs[simplifiedKey] === 'boolean') {
    return prefs[simplifiedKey];
  }

  return true;
}

module.exports = {
  EVERYONE_NOTIFICATION_KEYS,
  DJ_ONLY_NOTIFICATION_KEYS,
  SIMPLIFIED_TO_LEGACY_KEYS,
  TYPE_TO_SIMPLIFIED_KEY,
  isEssentialSecurityNotification,
  resolveSimplifiedPreferences,
  mergeSimplifiedPreferences,
  isCategoryEnabledForUser,
};
