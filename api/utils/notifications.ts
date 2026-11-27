const { prisma } = require('../utils/prisma');
const { sendSentDmSms } = require('./sms');
const { emitRealtimeNotificationEvent } = require('../services/realtimeNotificationService');
const {
  isEssentialSecurityNotification,
  isCategoryEnabledForUser,
} = require('./notificationPreferences');

/**
 * Detect whether a string looks like HTML markup.
 */
function looksLikeHtml(content: string): boolean {
  if (typeof content !== 'string') return false;
  return /<\s*(div|p|h[1-6]|table|ul|ol|li|br|strong|span|a|body|html|img|hr|blockquote)[\s>]/i.test(content);
}

/**
 * Crude HTML → plain-text fallback for the `text` part of a multipart email.
 */
function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|table|ul|ol)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const TYPE_TO_CATEGORY: Record<string, string> = {
  BOOKING_CREATED: 'BOOKING',
  BOOKING_STATUS_CHANGED: 'BOOKING',
  COUNTER_OFFER: 'BOOKING',
  PAYMENT_RECEIVED: 'BOOKING',
  PAYMENT_FAILED: 'ACCOUNT',
  NEW_MESSAGE: 'MESSAGE',
  NEW_FOLLOWER: 'SOCIAL',
  MIX_LIKED: 'SOCIAL',
  MIX_REUPPED: 'MIX',
  MIX_COMMENTED: 'SOCIAL',
  COMMENT_REPLIED: 'SOCIAL',
  COMMENT_LIKED: 'SOCIAL',
  MIX_DOWNLOADED: 'MIX',
  MIX_UPLOAD_FAILED: 'MIX',
  NEW_MIX: 'MIX',
  EVENT_REMINDER: 'EVENT',
  EVENT_CREATED: 'EVENT',
  EVENT_UPDATED: 'EVENT',
  EVENT_CANCELLED: 'EVENT',
  TICKET_PURCHASED: 'EVENT',
  TICKET_APPROVED: 'EVENT',
  TICKET_DECLINED: 'EVENT',
  REVIEW_RECEIVED: 'SOCIAL',
  VERIFICATION_STATUS: 'ACCOUNT',
  SUBSCRIPTION_STATUS: 'ACCOUNT',
  SECURITY_ALERT: 'ACCOUNT',
  RECOMMENDATION: 'PROMOTION',
  INACTIVITY_NUDGE: 'PROMOTION',
  DJ_MILESTONE: 'MIX',
  WEEKEND_WARMUP: 'PROMOTION',
  SYSTEM: 'SYSTEM',
};

export const TYPE_TO_PRIORITY: Record<string, 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW'> = {
  SECURITY_ALERT: 'CRITICAL',
  PAYMENT_FAILED: 'CRITICAL',
  PAYMENT_RECEIVED: 'HIGH',
  BOOKING_CREATED: 'HIGH',
  BOOKING_STATUS_CHANGED: 'HIGH',
  COUNTER_OFFER: 'HIGH',
  TICKET_PURCHASED: 'HIGH',
  TICKET_APPROVED: 'HIGH',
  TICKET_DECLINED: 'HIGH',
  EVENT_CANCELLED: 'HIGH',
  VERIFICATION_STATUS: 'HIGH',
  SUBSCRIPTION_STATUS: 'HIGH',
  MIX_UPLOAD_FAILED: 'HIGH',
  NEW_MESSAGE: 'HIGH',
  RECOMMENDATION: 'LOW',
  INACTIVITY_NUDGE: 'LOW',
  WEEKEND_WARMUP: 'LOW',
};

const ESSENTIAL_TYPES = new Set<string>([
  'SECURITY_ALERT',
  'VERIFICATION_STATUS',
  'SUBSCRIPTION_STATUS',
  'PAYMENT_FAILED',
]);

// Map notification types to preference keys (In-App, Push, Email, SMS)
const IN_APP_PREF_MAP: Record<string, string> = {
  BOOKING_CREATED: 'inAppBookings',
  BOOKING_STATUS_CHANGED: 'inAppBookings',
  COUNTER_OFFER: 'inAppBookings',
  PAYMENT_RECEIVED: 'inAppBookings',
  NEW_MESSAGE: 'inAppMessages',
  MIX_LIKED: 'inAppLikes',
  MIX_REUPPED: 'inAppDjActivity',
  MIX_COMMENTED: 'inAppComments',
  COMMENT_REPLIED: 'inAppComments',
  COMMENT_LIKED: 'inAppComments',
  MIX_DOWNLOADED: 'inAppDjActivity',
  MIX_UPLOAD_FAILED: 'inAppNewMixes',
  NEW_MIX: 'inAppNewMixes',
  EVENT_REMINDER: 'inAppEvents',
  EVENT_CREATED: 'inAppEvents',
  EVENT_UPDATED: 'inAppEvents',
  EVENT_CANCELLED: 'inAppEvents',
  TICKET_PURCHASED: 'inAppEvents',
  TICKET_APPROVED: 'inAppEvents',
  TICKET_DECLINED: 'inAppEvents',
  REVIEW_RECEIVED: 'inAppReviews',
  NEW_FOLLOWER: 'inAppFollows',
  RECOMMENDATION: 'inAppPromotions',
  INACTIVITY_NUDGE: 'inAppPromotions',
  WEEKEND_WARMUP: 'inAppPromotions',
  DJ_MILESTONE: 'inAppDjActivity',
  SYSTEM: 'inAppSystem',
};

const EMAIL_PREF_MAP: Record<string, string> = {
  BOOKING_CREATED: 'emailBookings',
  BOOKING_STATUS_CHANGED: 'emailBookings',
  COUNTER_OFFER: 'emailBookings',
  PAYMENT_RECEIVED: 'emailBookings',
  PAYMENT_FAILED: 'emailBookings',
  NEW_MESSAGE: 'emailMessages',
  MIX_LIKED: 'emailLikes',
  MIX_REUPPED: 'emailReups',
  MIX_COMMENTED: 'emailComments',
  COMMENT_REPLIED: 'emailComments',
  COMMENT_LIKED: 'emailComments',
  MIX_DOWNLOADED: 'emailNewMixes',
  MIX_UPLOAD_FAILED: 'emailNewMixes',
  NEW_FOLLOWER: 'emailFollows',
  NEW_MIX: 'emailNewMixes',
  EVENT_REMINDER: 'emailEvents',
  EVENT_CREATED: 'emailEvents',
  EVENT_UPDATED: 'emailEvents',
  EVENT_CANCELLED: 'emailEvents',
  TICKET_PURCHASED: 'emailTickets',
  TICKET_APPROVED: 'emailTickets',
  TICKET_DECLINED: 'emailTickets',
  VERIFICATION_STATUS: 'emailVerifications',
  SUBSCRIPTION_STATUS: 'emailSubscriptions',
  REVIEW_RECEIVED: 'emailReviews',
  RECOMMENDATION: 'emailPromotions',
  INACTIVITY_NUDGE: 'emailPromotions',
  WEEKEND_WARMUP: 'emailPromotions',
  SYSTEM: 'emailSystem',
};

const PUSH_PREF_MAP: Record<string, string> = {
  BOOKING_CREATED: 'pushBookings',
  BOOKING_STATUS_CHANGED: 'pushBookings',
  COUNTER_OFFER: 'pushBookings',
  PAYMENT_RECEIVED: 'pushBookings',
  PAYMENT_FAILED: 'pushBookings',
  NEW_MESSAGE: 'pushMessages',
  MIX_LIKED: 'pushLikes',
  MIX_REUPPED: 'pushReups',
  MIX_COMMENTED: 'pushComments',
  COMMENT_REPLIED: 'pushComments',
  COMMENT_LIKED: 'pushComments',
  MIX_DOWNLOADED: 'pushNewMixes',
  MIX_UPLOAD_FAILED: 'pushNewMixes',
  NEW_FOLLOWER: 'pushFollows',
  NEW_MIX: 'pushNewMixes',
  EVENT_REMINDER: 'pushEvents',
  EVENT_CREATED: 'pushEvents',
  EVENT_UPDATED: 'pushEvents',
  EVENT_CANCELLED: 'pushEvents',
  TICKET_PURCHASED: 'pushTickets',
  TICKET_APPROVED: 'pushTickets',
  TICKET_DECLINED: 'pushTickets',
  VERIFICATION_STATUS: 'pushVerifications',
  SUBSCRIPTION_STATUS: 'pushSubscriptions',
  REVIEW_RECEIVED: 'pushReviews',
  RECOMMENDATION: 'pushPromotions',
  INACTIVITY_NUDGE: 'pushPromotions',
  WEEKEND_WARMUP: 'pushPromotions',
  SYSTEM: 'pushSystem',
};

const SMS_PREF_MAP: Record<string, string> = {
  BOOKING_CREATED: 'smsBookings',
  BOOKING_STATUS_CHANGED: 'smsBookings',
  COUNTER_OFFER: 'smsBookings',
  PAYMENT_RECEIVED: 'smsPayments',
  TICKET_PURCHASED: 'smsTickets',
  TICKET_APPROVED: 'smsTickets',
};

// Short-lived in-memory idempotency cache (prevents double-fire within 15s window)
const recentIdempotencySet = new Map<string, number>();

function isDuplicateWithinWindow(key: string, windowMs = 15_000): boolean {
  const now = Date.now();
  // Prune stale keys occasionally
  if (recentIdempotencySet.size > 1000) {
    for (const [k, exp] of recentIdempotencySet.entries()) {
      if (exp < now) recentIdempotencySet.delete(k);
    }
  }
  const existingExpiry = recentIdempotencySet.get(key);
  if (existingExpiry && existingExpiry > now) {
    return true;
  }
  recentIdempotencySet.set(key, now + windowMs);
  return false;
}

/**
 * Compute unread/pending badge counters for a user across notifications, messages, and bookings.
 */
async function getNotificationBadges(userId: string) {
  try {
    const [notifications, messages, djProfile] = await Promise.all([
      prisma.notification?.count
        ? prisma.notification.count({ where: { userId, read: false } }).catch(() => 0)
        : Promise.resolve(0),
      prisma.message?.count
        ? prisma.message
            .count({
              where: {
                receiverId: userId,
                readAt: null,
                deletedByReceiver: false,
              },
            })
            .catch(() => 0)
        : Promise.resolve(0),
      prisma.djProfile?.findUnique
        ? prisma.djProfile.findUnique({ where: { userId }, select: { id: true } }).catch(() => null)
        : Promise.resolve(null),
    ]);

    let bookings = 0;
    if (prisma.booking?.count) {
      if (djProfile?.id) {
        bookings = await prisma.booking
          .count({
            where: {
              djId: djProfile.id,
              status: { in: ['PENDING', 'NEGOTIATING'] },
            },
          })
          .catch(() => 0);
      } else {
        bookings = await prisma.booking
          .count({
            where: {
              clientId: userId,
              status: 'NEGOTIATING',
            },
          })
          .catch(() => 0);
      }
    }

    return {
      notifications,
      messages,
      bookings,
      total: notifications + messages + bookings,
    };
  } catch {
    return { notifications: 0, messages: 0, bookings: 0, total: 0 };
  }
}

async function emitBadgesUpdate(userId: string) {
  try {
    const badges = await getNotificationBadges(userId);
    emitRealtimeNotificationEvent({
      userId,
      event: 'notification:badges',
      payload: badges,
    });
    return badges;
  } catch {
    return null;
  }
}

/**
 * Create a notification for a user.
 * Supports separate In-App, Push, Email, and SMS preferences, idempotency deduplication,
 * NotificationLog analytics logging, and real-time SSE emission.
 */
async function createNotification({
  userId,
  type,
  title,
  body,
  actionUrl,
  entityId,
  entityType,
  actorId,
  groupKey,
  category,
  priority,
  idempotencyKey,
  metadata,
  sendEmail = false,
  emailSubject,
  emailBody,
  sendSms = true,
  smsBody,
}: {
  userId: string;
  type: string;
  title: string;
  body: string;
  actionUrl?: string;
  entityId?: string;
  entityType?: string;
  actorId?: string;
  groupKey?: string;
  category?: string;
  priority?: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
  idempotencyKey?: string;
  metadata?: Record<string, any>;
  sendEmail?: boolean;
  emailSubject?: string;
  emailBody?: string;
  sendSms?: boolean;
  smsBody?: string;
}) {
  try {
    if (!userId || !type || !title) return null;

    // 1. Short-window idempotency guard against duplicate rapid triggers
    const dedupeKey =
      idempotencyKey || `${userId}:${type}:${entityId || ''}:${actorId || ''}:${title.slice(0, 60)}`;
    if (idempotencyKey && isDuplicateWithinWindow(dedupeKey, 60_000)) {
      return null;
    }

    // 2. Check user's notification preferences
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phone: true,
        phoneVerified: true,
        notificationPreferences: true,
      },
    });

    if (!user) {
      console.warn(`[Notification] User ${userId} not found`);
      return null;
    }

    const prefs: Record<string, any> = (user.notificationPreferences as any) || {};
    const isEssential =
      ESSENTIAL_TYPES.has(type) ||
      isEssentialSecurityNotification({ type, priority, metadata });

    const resolvedCategory = category || TYPE_TO_CATEGORY[type] || 'SYSTEM';
    const resolvedPriority = priority || TYPE_TO_PRIORITY[type] || 'NORMAL';
    const categoryAllowed =
      isEssential ||
      isCategoryEnabledForUser(prefs, {
        type,
        category: resolvedCategory,
        priority: resolvedPriority,
        metadata,
      });

    if (!categoryAllowed) {
      return null;
    }

    const resolvedGroupKey =
      groupKey ||
      (['MIX_LIKED', 'MIX_COMMENTED', 'COMMENT_LIKED', 'MIX_REUPPED'].includes(type) && entityId
        ? `${type}:${entityId}`
        : type === 'NEW_FOLLOWER'
        ? `NEW_FOLLOWER:${userId}`
        : undefined);

    const inAppPrefKey = IN_APP_PREF_MAP[type] || null;
    const emailPrefKey = EMAIL_PREF_MAP[type] || null;
    const pushPrefKey = PUSH_PREF_MAP[type] || null;
    const smsPrefKey = SMS_PREF_MAP[type] || null;

    // In-App notifications are independent of Push notifications (essential alerts cannot be disabled)
    const inAppEnabled = isEssential || (inAppPrefKey ? prefs[inAppPrefKey] !== false : true);
    const pushEnabled = isEssential || (pushPrefKey ? prefs[pushPrefKey] !== false : true);
    const emailEnabled =
      isEssential ||
      (prefs.emailUnsubscribedAll !== true && (emailPrefKey ? prefs[emailPrefKey] !== false : true));

    let notification: any = null;

    // 3. Create In-App Notification in database
    if (inAppEnabled && prisma.notification?.create) {
      notification = await prisma.notification.create({
        data: {
          userId,
          type,
          title,
          body,
          actionUrl,
          entityId,
          entityType,
          metadata: {
            ...(metadata || {}),
            category: resolvedCategory,
            priority: resolvedPriority,
            ...(actorId ? { actorId } : {}),
            ...(resolvedGroupKey ? { groupKey: resolvedGroupKey } : {}),
          },
        },
      });
    }

    // 4. Emit Real-Time SSE Event + Badge Refresh
    if (notification) {
      try {
        emitRealtimeNotificationEvent({
          userId,
          event: 'notification:new',
          payload: {
            notification: {
              ...notification,
              category: resolvedCategory,
              priority: resolvedPriority,
              groupKey: resolvedGroupKey || null,
            },
          },
        });
        emitBadgesUpdate(userId).catch(() => {});
      } catch {
        // Real-time is non-blocking
      }
    }

    // 5. Log to NotificationLog for Admin Analytics (non-blocking, safe if not mocked in tests)
    if (prisma.notificationLog?.create) {
      const logKey = `${dedupeKey}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
      prisma.notificationLog
        .create({
          data: {
            userId,
            idempotencyKey: logKey,
            category: resolvedCategory,
            priority: resolvedPriority,
            channel: pushEnabled ? 'PUSH' : 'IN_APP',
            title,
            body: body || '',
            actionUrl: actionUrl || null,
            status: inAppEnabled || pushEnabled ? 'DELIVERED' : 'SUPPRESSED_PREFERENCE',
            sentAt: new Date(),
            metadata: {
              type,
              entityId: entityId || null,
              entityType: entityType || null,
              notificationId: notification?.id || null,
            },
          },
        })
        .catch(() => {});
    }

    // 6. Server push (FCM) — best-effort, respects push* prefs
    if (pushEnabled) {
      try {
        const { sendPushToUser } = require('./push');
        sendPushToUser(userId, title, body || '', {
          ...(actionUrl ? { actionUrl } : {}),
          type,
          category: resolvedCategory,
          ...(entityId ? { entityId } : {}),
          ...(entityType ? { entityType } : {}),
        }).catch(() => {});
      } catch {
        // Push is optional — never break notification creation
      }
    }

    // 7. Send email if requested and enabled
    if (sendEmail && emailEnabled && user.email && !user.email.endsWith('@phone.decksalone.com')) {
      try {
        const { sendEmail: sendEmailFn } = require('./email');
        // SOC-8: user-controlled content must NEVER be sent as raw HTML.
        // Send plain text only — no html pass-through.
        const content = emailBody || body || '';
        const isHtml = looksLikeHtml(content);
        await sendEmailFn({
          to: user.email,
          subject: emailSubject || title,
          text: isHtml ? htmlToText(content) : content,
          userId,
          transactional: isEssential,
          category: 'notifications',
        });
      } catch (emailErr: any) {
        console.warn('[Notification] Failed to send email:', emailErr?.message);
      }
    }

    // 8. Send SMS if requested, user has a verified phone, and the sms pref is enabled.
    const smsEnabled = smsPrefKey ? prefs[smsPrefKey] === true : false;
    const sentDmConfigured = Boolean(
      process.env.SENTDM_API_KEY || process.env.SENT_DM_API_KEY || process.env.SENT_API_KEY
    );
    if (sendSms && smsEnabled && user.phoneVerified && user.phone && sentDmConfigured) {
      try {
        const rawBody = smsBody || body || title || '';
        const textBody = smsBody
          ? rawBody
          : `${String(rawBody).substring(0, 140)} — Deck Salone`;
        sendSentDmSms({
          to: user.phone,
          parameters: {
            var_1: textBody,
          },
        }).catch((smsErr: any) => {
          console.warn('[Notification] Failed to send SMS:', smsErr?.message || smsErr);
        });
      } catch (smsErr: any) {
        console.warn('[Notification] Failed to send SMS:', smsErr?.message);
      }
    }

    return notification;
  } catch (error: any) {
    console.error('[Notification] createNotification error:', error?.message);
    return null;
  }
}

/**
 * Create a notification for a DJ (via their user ID).
 */
async function createNotificationForDj({
  djId,
  type,
  title,
  body,
  actionUrl,
  entityId,
  entityType,
  actorId,
  groupKey,
  category,
  priority,
  idempotencyKey,
  metadata,
  sendEmail = false,
  emailSubject,
  emailBody,
  sendSms = true,
  smsBody,
}: any) {
  const dj = await prisma.djProfile.findUnique({
    where: { id: djId },
    select: { userId: true },
  });

  if (!dj) {
    console.warn(`[Notification] DJ ${djId} not found`);
    return null;
  }

  return createNotification({
    userId: dj.userId,
    type,
    title,
    body,
    actionUrl,
    entityId,
    entityType,
    actorId,
    groupKey,
    category,
    priority,
    idempotencyKey,
    metadata,
    sendEmail,
    emailSubject,
    emailBody,
    sendSms,
    smsBody,
  });
}

/**
 * Get unread notification count for a user.
 */
async function getUnreadCount(userId: string) {
  return prisma.notification.count({
    where: { userId, read: false },
  });
}

/**
 * Mark all notifications as read for a user.
 */
async function markAllAsRead(userId: string) {
  const res = await prisma.notification.updateMany({
    where: { userId, read: false },
    data: { read: true },
  });
  try {
    emitRealtimeNotificationEvent({
      userId,
      event: 'notification:read-all',
      payload: { unreadCount: 0 },
    });
    emitBadgesUpdate(userId).catch(() => {});
  } catch {
    // ignore
  }
  return res;
}

/**
 * Delete old read notifications (cleanup).
 */
async function cleanupOldNotifications(days = 30) {
  const cutoff = new Date(Date.now() - days * 86400000);
  return prisma.notification.deleteMany({
    where: {
      read: true,
      createdAt: { lt: cutoff },
    },
  });
}

export {
  createNotification,
  createNotificationForDj,
  getUnreadCount,
  getNotificationBadges,
  emitBadgesUpdate,
  markAllAsRead,
  cleanupOldNotifications,
  looksLikeHtml,
  htmlToText,
};

module.exports = {
  createNotification,
  createNotificationForDj,
  getUnreadCount,
  getNotificationBadges,
  emitBadgesUpdate,
  markAllAsRead,
  cleanupOldNotifications,
  looksLikeHtml,
  htmlToText,
  TYPE_TO_CATEGORY,
  TYPE_TO_PRIORITY,
};
