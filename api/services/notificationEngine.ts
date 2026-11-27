import { prisma } from '../utils/prisma';
import logger from '../utils/logger';
import { sendPushToUser } from '../utils/push';
import { sendEmail } from '../utils/email';
import { enqueueNotificationJob, NotificationJobData } from './queue';
import { emitRealtimeNotificationEvent } from './realtimeNotificationService';
import { emitBadgesUpdate } from '../utils/notifications';
import { isCategoryEnabledForUser } from '../utils/notificationPreferences';
import {
  evaluateSchedulingWindow,
  buildIdempotencyKey,
  sanitizeTimezone,
  UserSchedulePreferences,
} from './timezoneScheduler';

export interface IntelligentNotificationPayload {
  userId: string;
  ruleCode: string;
  category: 'RECOMMENDATION' | 'SOCIAL' | 'MILESTONE' | 'RETENTION' | 'SYSTEM' | 'MARKETING';
  priority?: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
  title: string;
  body: string;
  actionUrl?: string;
  entityId?: string;
  entityType?: 'MIX' | 'DJ' | 'EVENT' | 'PLAYLIST' | 'BOOKING';
  metadata?: Record<string, any>;
  idempotencyBucket?: string; // Optional custom bucket (defaults to current date YYYY-MM-DD)
  forceImmediate?: boolean;
}

/**
 * Central intelligent dispatch method. Handles timezone evaluation, quiet hours,
 * frequency limits, idempotency deduplication, and multi-channel delivery.
 */
export async function dispatchIntelligentNotification(
  payload: IntelligentNotificationPayload
): Promise<{ status: string; logId?: string; delayMs?: number; scheduledFor?: Date }> {
  const priority = payload.priority || (payload.category === 'SYSTEM' ? 'HIGH' : 'NORMAL');
  const idempotencyKey = buildIdempotencyKey(payload.ruleCode, payload.userId, payload.idempotencyBucket);

  try {
    // 1. Idempotency Check: Avoid duplicates
    const existingLog = await prisma.notificationLog.findUnique({
      where: { idempotencyKey },
    });

    if (existingLog) {
      logger.info(`[NotificationEngine] Duplicate suppressed by idempotency: ${idempotencyKey}`);
      return { status: 'SUPPRESSED_DUPLICATE', logId: existingLog.id };
    }

    // 2. Load User Profile & Preferences
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        email: true,
        timezone: true,
        preferredNotificationStart: true,
        preferredNotificationEnd: true,
        workingDays: true,
        daysOff: true,
        quietHoursStart: true,
        quietHoursEnd: true,
        dndUntil: true,
        allowWeekendNotifications: true,
        notificationFrequencyLimit: true,
        notificationPreferences: true,
      },
    });

    if (!user) {
      return { status: 'USER_NOT_FOUND' };
    }

    // 3. User Category Preference Check (Simplified categories + legacy opt-outs; security always allowed)
    const prefs: Record<string, any> = (user.notificationPreferences as any) || {};
    if (
      !isCategoryEnabledForUser(prefs, {
        type: payload.metadata?.notificationType,
        category: payload.category,
        priority,
        ruleCode: payload.ruleCode,
        metadata: payload.metadata,
      })
    ) {
      return { status: 'OPTED_OUT' };
    }
    if (payload.category === 'MARKETING' && prefs.promotions === false) {
      return { status: 'OPTED_OUT' };
    }
    if (payload.category === 'RECOMMENDATION' && prefs.recommendations === false) {
      return { status: 'OPTED_OUT' };
    }

    // 4. Daily Frequency Limit Check (Non-critical only)
    if (priority === 'NORMAL' || priority === 'LOW') {
      const limit = user.notificationFrequencyLimit || 3;
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const recentCount = await prisma.notificationLog.count({
        where: {
          userId: user.id,
          createdAt: { gte: oneDayAgo },
          status: { in: ['DELIVERED', 'SCHEDULED'] },
          priority: { in: ['NORMAL', 'LOW'] },
        },
      });

      if (recentCount >= limit) {
        logger.info(`[NotificationEngine] Frequency limit reached (${recentCount}/${limit}) for user ${user.id}`);
        const log = await prisma.notificationLog.create({
          data: {
            userId: user.id,
            idempotencyKey,
            category: payload.category,
            priority,
            channel: 'PUSH',
            title: payload.title,
            body: payload.body,
            actionUrl: payload.actionUrl,
            status: 'SUPPRESSED_FREQUENCY',
            metadata: (payload.metadata as any) || {},
          },
        });
        return { status: 'SUPPRESSED_FREQUENCY', logId: log.id };
      }
    }

    // 5. Evaluate Local Scheduling Window (Timezone, Quiet Hours, Days Off)
    const schedulePrefs: UserSchedulePreferences = {
      timezone: user.timezone,
      preferredNotificationStart: user.preferredNotificationStart,
      preferredNotificationEnd: user.preferredNotificationEnd,
      workingDays: user.workingDays,
      daysOff: user.daysOff,
      quietHoursStart: user.quietHoursStart,
      quietHoursEnd: user.quietHoursEnd,
      dndUntil: user.dndUntil,
      allowWeekendNotifications: user.allowWeekendNotifications,
      notificationFrequencyLimit: user.notificationFrequencyLimit,
    };

    const decision = payload.forceImmediate
      ? { canDeliverNow: true, delayMs: 0, scheduledForUtc: new Date() }
      : evaluateSchedulingWindow(schedulePrefs, priority);

    // 6. If delayed delivery is required: Enqueue in BullMQ and record SCHEDULED
    if (!decision.canDeliverNow && decision.delayMs > 0) {
      logger.info(
        `[NotificationEngine] Scheduling for local window in ${Math.round(decision.delayMs / 60000)}m (UTC: ${decision.scheduledForUtc.toISOString()}) for user ${user.id}`
      );

      const log = await prisma.notificationLog.create({
        data: {
          userId: user.id,
          idempotencyKey,
          category: payload.category,
          priority,
          channel: 'PUSH',
          title: payload.title,
          body: payload.body,
          actionUrl: payload.actionUrl,
          status: 'SCHEDULED',
          scheduledFor: decision.scheduledForUtc,
          metadata: (payload.metadata as any) || {},
        },
      });

      await enqueueNotificationJob(
        {
          userId: user.id,
          ruleCode: payload.ruleCode,
          category: payload.category,
          priority,
          title: payload.title,
          body: payload.body,
          actionUrl: payload.actionUrl,
          entityId: payload.entityId,
          entityType: payload.entityType,
          metadata: payload.metadata,
          idempotencyKey,
        },
        { delayMs: decision.delayMs }
      );

      return {
        status: 'SCHEDULED',
        logId: log.id,
        delayMs: decision.delayMs,
        scheduledFor: decision.scheduledForUtc,
      };
    }

    // 7. Deliver Immediately (In-App Inbox + FCM Push + Optional Email)
    const deliverResult = await executeDirectDelivery(user, payload, priority, idempotencyKey);
    return deliverResult;
  } catch (error: any) {
    logger.error('[NotificationEngine] Dispatch failed:', error);
    return { status: 'FAILED' };
  }
}

/**
 * Performs actual multi-channel delivery (In-App inbox + FCM Push + Email)
 */
async function executeDirectDelivery(
  user: any,
  payload: IntelligentNotificationPayload,
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW',
  idempotencyKey: string
): Promise<{ status: string; logId: string }> {
  const now = new Date();

  // A. Create In-App Notification (Persistent Inbox)
  const notifTypeMapping: Record<string, string> = {
    RECOMMENDATION: 'RECOMMENDATION',
    RETENTION: 'INACTIVITY_NUDGE',
    MILESTONE: 'DJ_MILESTONE',
    SOCIAL: payload.entityType === 'MIX' || payload.ruleCode?.startsWith('NEW_RELEASE_') ? 'NEW_MIX' : 'NEW_FOLLOWER',
    SYSTEM: 'SYSTEM',
  };
  const type = (payload.metadata?.notificationType || notifTypeMapping[payload.category] || 'SYSTEM') as any;

  const createdNotif = await prisma.notification.create({
    data: {
      userId: user.id,
      type,
      title: payload.title,
      body: payload.body,
      actionUrl: payload.actionUrl || null,
      entityId: payload.entityId || null,
      entityType: payload.entityType || null,
      metadata: (payload.metadata as any) || {},
    },
  });

  try {
    emitRealtimeNotificationEvent({
      userId: user.id,
      event: 'notification:new',
      payload: {
        notification: {
          ...createdNotif,
          category: payload.category,
          priority,
        },
      },
    });
    emitBadgesUpdate(user.id).catch(() => {});
  } catch {
    // ignore
  }

  // B. Send FCM / APNs Push Notification
  try {
    await sendPushToUser(user.id, payload.title, payload.body, {
      actionUrl: payload.actionUrl || '/notifications',
      category: payload.category,
      entityId: payload.entityId || '',
      entityType: payload.entityType || '',
    });
  } catch (pushErr) {
    logger.warn('[NotificationEngine] Push dispatch warning:', pushErr);
  }

  // C. Optional Email dispatch for High/Critical milestones or security
  if (priority === 'CRITICAL' || (payload.category === 'MILESTONE' && payload.metadata?.sendEmail)) {
    try {
      const userPrefs: Record<string, any> = (user as any).notificationPreferences || {};
      const emailAllowed = priority === 'CRITICAL' || userPrefs.emailUnsubscribedAll !== true;
      if (user.email && emailAllowed) {
        await sendEmail({
          to: user.email,
          subject: payload.title,
          text: payload.body,
          userId: user.id,
          transactional: priority === 'CRITICAL',
          category: 'notifications',
        });
      }
    } catch (emailErr) {
      logger.warn('[NotificationEngine] Email dispatch warning:', emailErr);
    }
  }

  // D. Create Audit Log Entry
  const log = await prisma.notificationLog.create({
    data: {
      userId: user.id,
      idempotencyKey,
      category: payload.category,
      priority,
      channel: 'PUSH',
      title: payload.title,
      body: payload.body,
      actionUrl: payload.actionUrl,
      status: 'DELIVERED',
      sentAt: now,
      metadata: (payload.metadata as any) || {},
    },
  });

  return { status: 'DELIVERED', logId: log.id };
}

// ─── Automated Behaviour Opportunities ───────────────────────────────────────

/**
 * Inactive Listeners Opportunity:
 * Finds users with inactivityDays >= 3 or >= 7, recommends mixes based on their favorite genres.
 */
export async function processInactiveListenersOpportunity(): Promise<number> {
  let count = 0;
  const inactiveProfiles = await prisma.userEngagementProfile.findMany({
    where: {
      inactivityDays: { gte: 3 },
      user: { status: 'ACTIVE' },
    },
    include: {
      user: {
        select: { id: true, timezone: true, username: true, favoriteGenres: true },
      },
    },
    take: 50,
  });

  for (const profile of inactiveProfiles) {
    const userGenres = profile.favoriteGenres.length ? profile.favoriteGenres : profile.user.favoriteGenres;
    const targetGenre = userGenres.length ? userGenres[0] : 'Afrobeats';

    // Find a top trending mix in their genre
    const recommendedMix = await prisma.mix.findFirst({
      where: {
        isPublic: true,
        genre: { contains: targetGenre, mode: 'insensitive' },
      },
      orderBy: { plays: 'desc' },
      include: { dj: { select: { stageName: true } } },
    });

    if (recommendedMix) {
      const isWeekInactive = profile.inactivityDays >= 7;
      const ruleCode = isWeekInactive ? 'LISTENER_INACTIVE_7D' : 'LISTENER_INACTIVE_3D';
      const djName = recommendedMix.dj?.stageName || 'Top DJ';

      await dispatchIntelligentNotification({
        userId: profile.userId,
        ruleCode,
        category: 'RECOMMENDATION',
        priority: 'LOW',
        title: `Fresh ${targetGenre} Mix For You`,
        body: `"${recommendedMix.title}" by ${djName} is trending on Deck Salone. Tap to listen.`,
        actionUrl: `/mixes/${recommendedMix.id}`,
        entityId: recommendedMix.id,
        entityType: 'MIX',
        metadata: { genre: targetGenre, mixId: recommendedMix.id },
      });
      count++;
    }
  }

  return count;
}

/**
 * DJ Milestones Opportunity:
 * Detects when a DJ reaches milestones (100 plays, 1K plays, 100 followers) and celebrates achievements.
 */
export async function processDjMilestonesOpportunity(): Promise<number> {
  let count = 0;
  const djs = await prisma.djProfile.findMany({
    where: { isPublic: true },
    select: {
      id: true,
      userId: true,
      stageName: true,
      totalStreams: true,
      totalFollowers: true,
      rankingPosition: true,
    },
    take: 100,
  });

  for (const dj of djs) {
    // 1K Streams Milestone
    if (dj.totalStreams >= 1000) {
      const res = await dispatchIntelligentNotification({
        userId: dj.userId,
        ruleCode: 'DJ_MILESTONE_1K_STREAMS',
        category: 'MILESTONE',
        priority: 'NORMAL',
        title: 'Milestone Unlocked: 1,000 Streams!',
        body: `Congratulations ${dj.stageName}! Your mixes have surpassed 1,000 total plays on Deck Salone.`,
        actionUrl: '/dashboard/analytics',
        entityId: dj.id,
        entityType: 'DJ',
        idempotencyBucket: 'LIFETIME_1K_STREAMS', // Fired once ever per DJ
      });
      if (res.status === 'DELIVERED' || res.status === 'SCHEDULED') count++;
    }

    // 100 Followers Milestone
    if (dj.totalFollowers >= 100) {
      const res = await dispatchIntelligentNotification({
        userId: dj.userId,
        ruleCode: 'DJ_MILESTONE_100_FOLLOWERS',
        category: 'MILESTONE',
        priority: 'NORMAL',
        title: 'Fan Base Milestone: 100 Followers!',
        body: `You now have 100 listeners following your profile and receiving your releases.`,
        actionUrl: '/dashboard',
        entityId: dj.id,
        entityType: 'DJ',
        idempotencyBucket: 'LIFETIME_100_FOLLOWERS',
      });
      if (res.status === 'DELIVERED' || res.status === 'SCHEDULED') count++;
    }
  }

  return count;
}

/**
 * Broadcast new mix release to all followers with timezone-aware local delivery.
 */
export async function broadcastNewMixToFollowers(mixId: string): Promise<number> {
  const mix = await prisma.mix.findUnique({
    where: { id: mixId },
    include: {
      dj: {
        select: {
          id: true,
          stageName: true,
          followers: { select: { userId: true } },
        },
      },
    },
  });

  if (!mix || !mix.dj) return 0;

  const followers = mix.dj.followers || [];
  let count = 0;

  for (const follower of followers) {
    await dispatchIntelligentNotification({
      userId: follower.userId,
      ruleCode: `NEW_RELEASE_${mix.dj.id}`,
      category: 'SOCIAL',
      priority: 'NORMAL',
      title: `New Mix from ${mix.dj.stageName}`,
      body: `"${mix.title}" has just dropped. Listen now on Deck Salone.`,
      actionUrl: `/mix/${mix.id}`,
      entityId: mix.id,
      entityType: 'MIX',
      metadata: { notificationType: 'NEW_MIX', djId: mix.dj.id, djName: mix.dj.stageName },
      idempotencyBucket: `MIX_${mix.id}`,
    });
    count++;
  }

  return count;
}
