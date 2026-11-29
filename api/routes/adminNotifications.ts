import express from 'express';
import { z } from 'zod';
import { prisma } from '../utils/prisma';
import { authMiddleware, requireRole } from '../middleware/auth';
import { ok, fail } from '../utils/response';
import {
  processInactiveListenersOpportunity,
  processDjMilestonesOpportunity,
} from '../services/notificationEngine';
import { updateDailyInactivitySweep, ONBOARDING_EVENT_TYPES } from '../services/trackingService';
import { TYPE_TO_CATEGORY } from '../utils/notifications';

const router = express.Router();

// Require ADMIN or SUPER_ADMIN for all routes in this router
router.use(authMiddleware);
router.use(requireRole(['ADMIN', 'SUPER_ADMIN']));

const CATEGORY_TO_TYPES: Record<string, string[]> = {
  BOOKING: ['BOOKING_CREATED', 'BOOKING_STATUS_CHANGED', 'COUNTER_OFFER', 'PAYMENT_RECEIVED'],
  MIX: ['MIX_REUPPED', 'MIX_DOWNLOADED', 'MIX_UPLOAD_FAILED', 'NEW_MIX', 'DJ_MILESTONE'],
  SOCIAL: ['NEW_FOLLOWER', 'MIX_LIKED', 'MIX_COMMENTED', 'COMMENT_REPLIED', 'COMMENT_LIKED', 'REVIEW_RECEIVED'],
  EVENT: [
    'EVENT_REMINDER',
    'EVENT_CREATED',
    'EVENT_UPDATED',
    'EVENT_CANCELLED',
    'TICKET_PURCHASED',
    'TICKET_APPROVED',
    'TICKET_DECLINED',
  ],
  MESSAGE: ['NEW_MESSAGE'],
  ACCOUNT: ['PAYMENT_FAILED', 'VERIFICATION_STATUS', 'SUBSCRIPTION_STATUS', 'SECURITY_ALERT'],
  PROMOTION: ['RECOMMENDATION', 'INACTIVITY_NUDGE', 'WEEKEND_WARMUP'],
  SYSTEM: ['SYSTEM'],
};

function parseRangeStart(range?: string): Date | null {
  if (!range || range === 'all') return null;
  const now = Date.now();
  if (range === '24h') return new Date(now - 24 * 3600 * 1000);
  if (range === '7d') return new Date(now - 7 * 86400 * 1000);
  if (range === '30d' || range === '1m') return new Date(now - 30 * 86400 * 1000);
  if (range === '90d' || range === '3m') return new Date(now - 90 * 86400 * 1000);
  return null;
}

// GET /api/admin/notification-intelligence/analytics - Privacy-safe aggregate notification analytics
router.get('/analytics', async (req: any, res: any) => {
  try {
    const range = typeof req.query.range === 'string' ? req.query.range : '30d';
    const categoryFilter =
      typeof req.query.category === 'string' && req.query.category !== 'ALL'
        ? req.query.category.toUpperCase()
        : null;

    const since = parseRangeStart(range);
    const notifWhere: any = {};
    const logWhere: any = {};

    if (since) {
      notifWhere.createdAt = { gte: since };
      logWhere.createdAt = { gte: since };
    }
    if (categoryFilter) {
      const mappedTypes = CATEGORY_TO_TYPES[categoryFilter];
      if (mappedTypes) {
        notifWhere.type = { in: mappedTypes };
      }
      logWhere.category = categoryFilter;
    }

    const [
      totalNotifications,
      readNotifications,
      unreadNotifications,
      notifsByType,
      totalLogs,
      deliveredLogs,
      scheduledLogs,
      failedLogs,
      suppressedQuietHours,
      suppressedFrequency,
      openedLogs,
      pushChannelLogs,
      pushTokensByPlatform,
      rules,
    ] = await Promise.all([
      prisma.notification.count({ where: notifWhere }),
      prisma.notification.count({ where: { ...notifWhere, read: true } }),
      prisma.notification.count({ where: { ...notifWhere, read: false } }),
      prisma.notification.groupBy({
        by: ['type', 'read'],
        where: notifWhere,
        _count: { id: true },
      }),
      prisma.notificationLog?.count ? prisma.notificationLog.count({ where: logWhere }).catch(() => 0) : Promise.resolve(0),
      prisma.notificationLog?.count
        ? prisma.notificationLog.count({ where: { ...logWhere, status: { in: ['DELIVERED', 'OPENED'] } } }).catch(() => 0)
        : Promise.resolve(0),
      prisma.notificationLog?.count
        ? prisma.notificationLog.count({ where: { ...logWhere, status: 'SCHEDULED' } }).catch(() => 0)
        : Promise.resolve(0),
      prisma.notificationLog?.count
        ? prisma.notificationLog.count({ where: { ...logWhere, status: 'FAILED' } }).catch(() => 0)
        : Promise.resolve(0),
      prisma.notificationLog?.count
        ? prisma.notificationLog.count({ where: { ...logWhere, status: 'SUPPRESSED_QUIET_HOURS' } }).catch(() => 0)
        : Promise.resolve(0),
      prisma.notificationLog?.count
        ? prisma.notificationLog.count({ where: { ...logWhere, status: 'SUPPRESSED_FREQUENCY' } }).catch(() => 0)
        : Promise.resolve(0),
      prisma.notificationLog?.count
        ? prisma.notificationLog.count({ where: { ...logWhere, status: 'OPENED' } }).catch(() => 0)
        : Promise.resolve(0),
      prisma.notificationLog?.count
        ? prisma.notificationLog.count({ where: { ...logWhere, channel: 'PUSH', status: { in: ['DELIVERED', 'OPENED'] } } }).catch(() => 0)
        : Promise.resolve(0),
      prisma.pushToken?.groupBy
        ? prisma.pushToken
            .groupBy({
              by: ['platform'],
              _count: { id: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      prisma.notificationRule?.findMany
        ? prisma.notificationRule.findMany({ orderBy: { createdAt: 'desc' } }).catch(() => [])
        : Promise.resolve([]),
    ]);

    // Aggregate category performance from actual notifications (no private content exposed)
    const categoryStatsMap: Record<
      string,
      { category: string; total: number; read: number; unread: number; engagementRate: number }
    > = {};

    for (const cat of Object.keys(CATEGORY_TO_TYPES)) {
      categoryStatsMap[cat] = { category: cat, total: 0, read: 0, unread: 0, engagementRate: 0 };
    }

    for (const row of notifsByType || []) {
      const cat = TYPE_TO_CATEGORY[row.type] || 'SYSTEM';
      if (!categoryStatsMap[cat]) {
        categoryStatsMap[cat] = { category: cat, total: 0, read: 0, unread: 0, engagementRate: 0 };
      }
      const c = Number(row._count?.id || 0);
      categoryStatsMap[cat].total += c;
      if (row.read) {
        categoryStatsMap[cat].read += c;
      } else {
        categoryStatsMap[cat].unread += c;
      }
    }

    const categoryPerformance = Object.values(categoryStatsMap)
      .map((item) => ({
        ...item,
        engagementRate: item.total > 0 ? Number(((item.read / item.total) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    const totalGenerated = Math.max(totalNotifications, totalLogs);
    const totalDelivered = deliveredLogs > 0 ? Math.max(totalNotifications, deliveredLogs) : totalNotifications;
    const engagementRateNum =
      totalNotifications > 0 ? Number(((readNotifications / totalNotifications) * 100).toFixed(1)) : 0;
    const openRate =
      deliveredLogs > 0
        ? `${((openedLogs / deliveredLogs) * 100).toFixed(1)}%`
        : `${engagementRateNum.toFixed(1)}%`;

    const registeredDevices = (pushTokensByPlatform || []).reduce(
      (sum: number, p: any) => sum + Number(p._count?.id || 0),
      0
    );

    return ok(res, {
      filters: { range, category: categoryFilter || 'ALL' },
      summary: {
        totalGenerated,
        totalNotifications,
        deliveredNotifications: totalDelivered,
        failedDeliveries: failedLogs,
        readNotifications,
        unreadNotifications,
        engagementRate: engagementRateNum,
        openRate,
        totalLogs,
        deliveredLogs: totalDelivered,
        scheduledLogs,
        suppressedQuietHours,
        suppressedFrequency,
        openedLogs,
      },
      pushStats: {
        pushDeliveredCount: pushChannelLogs || totalDelivered,
        registeredDevices,
        byPlatform: (pushTokensByPlatform || []).map((p: any) => ({
          platform: p.platform || 'web',
          count: Number(p._count?.id || 0),
        })),
      },
      categoryPerformance,
      distribution: {
        byCategory: categoryPerformance.map((c) => ({ category: c.category, count: c.total })),
      },
      rules,
    });
  } catch (error) {
    console.error('[AdminNotifications] Analytics error:', error);
    return fail(res, 500, 'Failed to generate notification analytics');
  }
});

// GET /api/admin/notification-intelligence/onboarding-analytics - Role-based onboarding & activation funnel metrics
router.get('/onboarding-analytics', async (req: any, res: any) => {
  try {
    const range = typeof req.query.range === 'string' ? req.query.range : '30d';
    const since = parseRangeStart(range);
    const userWhere: any = since ? { createdAt: { gte: since } } : {};
    const eventWhere: any = since
      ? { createdAt: { gte: since }, eventType: { in: [...ONBOARDING_EVENT_TYPES] } }
      : { eventType: { in: [...ONBOARDING_EVENT_TYPES] } };

    const [users, eventCountsRaw, abandonedEvents] = await Promise.all([
      prisma.user.findMany({
        where: userWhere,
        select: {
          id: true,
          role: true,
          roles: true,
          createdAt: true,
          favoriteGenres: true,
          onboardingStartedAt: true,
          onboardingCompletedAt: true,
          listenerActivatedAt: true,
          djFirstMixPublishedAt: true,
          organiserProfileCompletedAt: true,
          onboardingState: true,
          djProfile: {
            select: {
              id: true,
              stageName: true,
              bio: true,
              avatar: true,
              city: true,
              country: true,
              genres: true,
              totalMixes: true,
              isPublic: true,
            },
          },
        },
      }),
      prisma.appInteractionEvent?.groupBy
        ? prisma.appInteractionEvent
            .groupBy({
              by: ['eventType'],
              where: eventWhere,
              _count: { id: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      prisma.appInteractionEvent?.findMany
        ? prisma.appInteractionEvent
            .findMany({
              where: {
                ...(since ? { createdAt: { gte: since } } : {}),
                eventType: { in: ['onboarding_abandoned', 'onboarding_step_skipped'] },
              },
              select: { eventType: true, metadata: true },
              take: 500,
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    let totalRegistrations = 0;
    let listenerTotal = 0;
    let listenerInterestsDone = 0;
    let listenerActivated = 0;

    let djTotal = 0;
    let djProfileDone = 0;
    let djFirstMixPublished = 0;

    let organiserTotal = 0;
    let organiserCompleted = 0;

    let multiRoleUsers = 0;
    let incompleteAccounts = 0;

    const activationTimesMinutes: number[] = [];
    const abandonmentPointsMap: Record<string, number> = {};

    for (const u of users) {
      if (!['USER', 'DJ', 'EVENT_ORGANIZER'].includes(u.role)) continue;
      totalRegistrations++;

      const userRoles = Array.isArray(u.roles) && u.roles.length > 0 ? u.roles : [u.role];
      if (userRoles.length > 1) multiRoleUsers++;

      const createdMs = new Date(u.createdAt).getTime();

      if (u.role === 'USER' || userRoles.includes('USER')) {
        if (u.role === 'USER') listenerTotal++;
        const hasGenres = Array.isArray(u.favoriteGenres) && u.favoriteGenres.length > 0;
        if (u.role === 'USER' && hasGenres) listenerInterestsDone++;
        const isAct = Boolean(u.listenerActivatedAt);
        if (u.role === 'USER' && isAct) {
          listenerActivated++;
          const diffMin = Math.max(1, Math.round((new Date(u.listenerActivatedAt!).getTime() - createdMs) / 60000));
          if (diffMin < 60 * 24 * 30) activationTimesMinutes.push(diffMin);
        } else if (u.role === 'USER') {
          incompleteAccounts++;
          const missingStep = !hasGenres ? 'listener_select_interests' : 'listener_play_first_mix';
          abandonmentPointsMap[missingStep] = (abandonmentPointsMap[missingStep] || 0) + 1;
        }
      }

      if (u.role === 'DJ' || userRoles.includes('DJ')) {
        if (u.role === 'DJ') djTotal++;
        const dj = u.djProfile;
        const profDone = Boolean(
          dj && dj.stageName && dj.bio && dj.bio.trim().length >= 10 && dj.city && Array.isArray(dj.genres) && dj.genres.length > 0
        );
        if (u.role === 'DJ' && profDone) djProfileDone++;
        const mixPub = Boolean(u.djFirstMixPublishedAt) || (dj?.totalMixes || 0) > 0;
        if (u.role === 'DJ' && mixPub) {
          djFirstMixPublished++;
          if (u.djFirstMixPublishedAt) {
            const diffMin = Math.max(1, Math.round((new Date(u.djFirstMixPublishedAt).getTime() - createdMs) / 60000));
            if (diffMin < 60 * 24 * 30) activationTimesMinutes.push(diffMin);
          }
        } else if (u.role === 'DJ') {
          incompleteAccounts++;
          const missingStep = !profDone ? 'dj_complete_profile' : 'dj_publish_first_mix';
          abandonmentPointsMap[missingStep] = (abandonmentPointsMap[missingStep] || 0) + 1;
        }
      }

      if (u.role === 'EVENT_ORGANIZER' || userRoles.includes('EVENT_ORGANIZER')) {
        if (u.role === 'EVENT_ORGANIZER') organiserTotal++;
        const orgDone = Boolean(u.organiserProfileCompletedAt);
        if (u.role === 'EVENT_ORGANIZER' && orgDone) {
          organiserCompleted++;
          const diffMin = Math.max(1, Math.round((new Date(u.organiserProfileCompletedAt!).getTime() - createdMs) / 60000));
          if (diffMin < 60 * 24 * 30) activationTimesMinutes.push(diffMin);
        } else if (u.role === 'EVENT_ORGANIZER') {
          incompleteAccounts++;
          abandonmentPointsMap['organiser_complete_profile'] =
            (abandonmentPointsMap['organiser_complete_profile'] || 0) + 1;
        }
      }
    }

    for (const ev of abandonedEvents || []) {
      const step = (ev.metadata as any)?.step;
      if (step && typeof step === 'string') {
        abandonmentPointsMap[step] = (abandonmentPointsMap[step] || 0) + 1;
      }
    }

    const mostAbandonedSteps = Object.entries(abandonmentPointsMap)
      .map(([step, count]) => ({ step, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const avgActivationMinutes =
      activationTimesMinutes.length > 0
        ? Math.round(activationTimesMinutes.reduce((a, b) => a + b, 0) / activationTimesMinutes.length)
        : 0;

    const listenerConversionRate =
      listenerTotal > 0 ? Number(((listenerActivated / listenerTotal) * 100).toFixed(1)) : 0;
    const djConversionRate =
      djTotal > 0 ? Number(((djFirstMixPublished / djTotal) * 100).toFixed(1)) : 0;
    const organiserCompletionRate =
      organiserTotal > 0 ? Number(((organiserCompleted / organiserTotal) * 100).toFixed(1)) : 0;
    const abandonmentRate =
      totalRegistrations > 0 ? Number(((incompleteAccounts / totalRegistrations) * 100).toFixed(1)) : 0;

    const eventCounts: Record<string, number> = {};
    for (const k of ONBOARDING_EVENT_TYPES) eventCounts[k] = 0;
    for (const row of eventCountsRaw || []) {
      eventCounts[row.eventType] = Number(row._count?.id || 0);
    }

    return ok(res, {
      range,
      summary: {
        totalRegistrations,
        listenerTotal,
        listenerInterestsCompleted: listenerInterestsDone,
        listenerOnboardingCompleted: listenerActivated,
        registrationToFirstPlayRate: listenerConversionRate,
        djTotal,
        djProfileCompleted: djProfileDone,
        publishedFirstMixes: djFirstMixPublished,
        registrationToFirstMixRate: djConversionRate,
        organiserTotal,
        organiserProfileCompleted: organiserCompleted,
        organiserCompletionRate,
        multiRoleUsers,
        incompleteOnboardingAccounts: incompleteAccounts,
        abandonmentRate,
        avgTimeToActivationMinutes: avgActivationMinutes,
      },
      roleDistribution: [
        { role: 'Listener (USER)', count: listenerTotal },
        { role: 'DJ / Creator (DJ)', count: djTotal },
        { role: 'Event Organiser', count: organiserTotal },
        { role: 'Multi-Role Accounts', count: multiRoleUsers },
      ],
      abandonmentPoints: mostAbandonedSteps,
      eventCounts,
    });
  } catch (error) {
    console.error('[AdminNotifications] Onboarding analytics error:', error);
    return fail(res, 500, 'Failed to generate onboarding analytics');
  }
});

// GET /api/admin/notification-intelligence/rules - List all rules
router.get('/rules', async (_req, res) => {
  try {
    const rules = await prisma.notificationRule.findMany({
      orderBy: { category: 'asc' },
    });
    return ok(res, { rules });
  } catch (error) {
    return fail(res, 500, 'Failed to fetch rules');
  }
});

const updateRuleSchema = z.object({
  name: z.string().optional(),
  templateTitle: z.string().optional(),
  templateBody: z.string().optional(),
  cooldownHours: z.number().min(1).max(720).optional(),
  enabled: z.boolean().optional(),
  respectQuietHours: z.boolean().optional(),
  respectDaysOff: z.boolean().optional(),
});

// PATCH /api/admin/notification-intelligence/rules/:code - Configure an automated rule
router.patch('/rules/:code', async (req, res) => {
  try {
    const parsed = updateRuleSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, 400, 'Invalid rule update payload');
    }

    const rule = await prisma.notificationRule.update({
      where: { code: req.params.code },
      data: parsed.data,
    });

    return ok(res, { updated: true, rule });
  } catch (error) {
    return fail(res, 500, 'Failed to update notification rule');
  }
});

// POST /api/admin/notification-intelligence/trigger-sweep - Execute opportunity triggers on demand
router.post('/trigger-sweep', async (_req, res) => {
  try {
    const [inactivityUpdated, inactiveListenersNotified, djMilestonesNotified] = await Promise.all([
      updateDailyInactivitySweep(),
      processInactiveListenersOpportunity(),
      processDjMilestonesOpportunity(),
    ]);

    return ok(res, {
      success: true,
      sweepResults: {
        inactivityDaysRecalculated: inactivityUpdated.updated,
        inactiveListenersNotified,
        djMilestonesNotified,
      },
    });
  } catch (error) {
    console.error('[AdminNotifications] Sweep trigger error:', error);
    return fail(res, 500, 'Failed to execute notification sweep');
  }
});

export default router;
module.exports = router;
