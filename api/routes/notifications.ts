const express = require('express');
const { z } = require('zod');
const { prisma } = require('../utils/prisma');
const { authMiddleware, getActiveUserFromToken } = require('../middleware/auth');
const {
  createNotification,
  getUnreadCount,
  getNotificationBadges,
  emitBadgesUpdate,
  markAllAsRead,
  TYPE_TO_CATEGORY,
  TYPE_TO_PRIORITY,
} = require('../utils/notifications');
const {
  registerSseClient,
  emitRealtimeNotificationEvent,
} = require('../services/realtimeNotificationService');
const { ok, fail } = require('../utils/response');
const { isValidIanaTimezone } = require('../services/timezoneScheduler');
const {
  resolveSimplifiedPreferences,
  mergeSimplifiedPreferences,
} = require('../utils/notificationPreferences');

const router = express.Router();

const CATEGORY_TO_TYPES: Record<string, string[]> = {
  BOOKING: ['BOOKING_CREATED', 'BOOKING_STATUS_CHANGED', 'COUNTER_OFFER', 'PAYMENT_RECEIVED'],
  BOOKINGS: ['BOOKING_CREATED', 'BOOKING_STATUS_CHANGED', 'COUNTER_OFFER', 'PAYMENT_RECEIVED'],
  MIX: ['MIX_REUPPED', 'MIX_DOWNLOADED', 'MIX_UPLOAD_FAILED', 'NEW_MIX', 'DJ_MILESTONE'],
  MIXES: ['MIX_REUPPED', 'MIX_DOWNLOADED', 'MIX_UPLOAD_FAILED', 'NEW_MIX', 'DJ_MILESTONE'],
  SOCIAL: ['NEW_FOLLOWER', 'MIX_LIKED', 'MIX_COMMENTED', 'COMMENT_REPLIED', 'COMMENT_LIKED', 'REVIEW_RECEIVED'],
  ENGAGEMENT: ['NEW_FOLLOWER', 'MIX_LIKED', 'MIX_COMMENTED', 'COMMENT_REPLIED', 'COMMENT_LIKED', 'REVIEW_RECEIVED', 'MIX_REUPPED'],
  EVENT: [
    'EVENT_REMINDER',
    'EVENT_CREATED',
    'EVENT_UPDATED',
    'EVENT_CANCELLED',
    'TICKET_PURCHASED',
    'TICKET_APPROVED',
    'TICKET_DECLINED',
  ],
  EVENTS: [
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
  SYSTEM: ['SYSTEM', 'SUBSCRIPTION_STATUS', 'SECURITY_ALERT', 'VERIFICATION_STATUS'],
};

const listSchema = z.object({
  page: z.string().optional(),
  limit: z.string().optional(),
  unreadOnly: z.string().optional(),
  category: z.string().optional(),
  search: z.string().max(120).optional(),
});

const pushTokenSchema = z.object({
  token: z.string().min(10).max(4096),
  platform: z.string().max(30).optional(),
});

async function sseAuthMiddleware(req: any, res: any, next: any) {
  try {
    const authHeader = req.headers.authorization;
    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (typeof req.query?.token === 'string' && req.query.token.trim()) {
      token = req.query.token.trim();
    }

    if (!token) {
      return res.status(401).json({ success: false, error: 'Unauthorized: No token provided' });
    }

    const user = await getActiveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Invalid token' });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }
}

// GET /api/notifications/stream - Authenticated real-time Server-Sent Events (SSE) stream
router.get('/stream', sseAuthMiddleware, async (req: any, res: any) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  const userId = req.user.id;
  const cleanup = registerSseClient(userId, res);

  try {
    const badges = await getNotificationBadges(userId);
    const initPayload = JSON.stringify({
      event: 'notification:badges',
      payload: badges,
      timestamp: new Date().toISOString(),
    });
    res.write(`event: notification:badges\ndata: ${initPayload}\n\n`);
    if (typeof res.flush === 'function') res.flush();
  } catch {
    // ignore initial badge error
  }

  req.on('close', () => {
    cleanup();
  });
});

// GET /api/notifications/badges - Lightweight summary of unread notifications, messages, and pending bookings
router.get('/badges', authMiddleware, async (req: any, res: any) => {
  try {
    const badges = await getNotificationBadges(req.user.id);
    return ok(res, badges);
  } catch (error) {
    console.error('[Notifications] Badges error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// POST /api/notifications/push-token - Register an FCM or Web Push device token for the current user
router.post('/push-token', authMiddleware, async (req: any, res: any) => {
  try {
    const parsed = pushTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, 400, 'Invalid push token');
    }

    const { token, platform } = parsed.data;
    await prisma.pushToken.upsert({
      where: { token },
      update: { userId: req.user.id, platform: platform || null, lastSeenAt: new Date() },
      create: { userId: req.user.id, token, platform: platform || null },
    });

    return ok(res, { registered: true });
  } catch (error) {
    console.error('[Notifications] Push token register error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// DELETE /api/notifications/push-token - Remove push tokens for the current user (logout)
router.delete('/push-token', authMiddleware, async (req: any, res: any) => {
  try {
    await prisma.pushToken.deleteMany({ where: { userId: req.user.id } });
    return ok(res, { removed: true });
  } catch (error) {
    console.error('[Notifications] Push token delete error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// GET /api/notifications - List current user's notifications with filtering & pagination
router.get('/', authMiddleware, async (req: any, res: any) => {
  try {
    const parsed = listSchema.safeParse(req.query);
    if (!parsed.success) {
      return fail(res, 400, 'Invalid query parameters');
    }

    const { page, limit, unreadOnly, category, search } = parsed.data;
    const userId = req.user.id;
    const pageNum = Math.max(1, parseInt(page || '1', 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit || '20', 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const where: any = { userId };
    if (unreadOnly === 'true') {
      where.read = false;
    }

    if (category && category !== 'ALL') {
      const upperCat = category.toUpperCase();
      const mappedTypes = CATEGORY_TO_TYPES[upperCat];
      if (mappedTypes && mappedTypes.length > 0) {
        where.type = { in: mappedTypes };
      }
    }

    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { body: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [rawNotifications, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId, read: false } }),
    ]);

    // Batch-enrich notifications with actor avatars/usernames and mix/event artwork (no N+1)
    const actorIds = Array.from(
      new Set(
        (rawNotifications || [])
          .map((n: any) => n.actorId || n.metadata?.actorId)
          .filter((v: any): v is string => typeof v === 'string' && v.length > 0)
      )
    );
    const mixEntityIds = Array.from(
      new Set(
        (rawNotifications || [])
          .filter((n: any) => (n.entityType || n.metadata?.entityType) === 'MIX' && n.entityId)
          .map((n: any) => n.entityId)
      )
    );
    const eventEntityIds = Array.from(
      new Set(
        (rawNotifications || [])
          .filter((n: any) => (n.entityType || n.metadata?.entityType) === 'EVENT' && n.entityId)
          .map((n: any) => n.entityId)
      )
    );

    const [actors, mixes, events] = await Promise.all([
      actorIds.length > 0 && prisma.user?.findMany
        ? prisma.user
            .findMany({
              where: { id: { in: actorIds } },
              select: {
                id: true,
                name: true,
                username: true,
                avatar: true,
                djProfile: { select: { id: true, stageName: true, avatar: true, verified: true } },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      mixEntityIds.length > 0 && prisma.mix?.findMany
        ? prisma.mix
            .findMany({
              where: { id: { in: mixEntityIds } },
              select: { id: true, title: true, coverImage: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      eventEntityIds.length > 0 && prisma.event?.findMany
        ? prisma.event
            .findMany({
              where: { id: { in: eventEntityIds } },
              select: { id: true, title: true, flyerImage: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const actorMap = new Map<string, any>(actors.map((a: any) => [a.id, a]));
    const mixMap = new Map<string, any>(mixes.map((m: any) => [m.id, m]));
    const eventMap = new Map<string, any>(events.map((e: any) => [e.id, e]));

    const actorDjIds = actors
      .map((a: any) => a.djProfile?.id)
      .filter((v: any): v is string => typeof v === 'string');
    const followedDjIds = new Set<string>(
      actorDjIds.length > 0 && prisma.follow?.findMany
        ? (
            await prisma.follow
              .findMany({
                where: { userId, djId: { in: actorDjIds } },
                select: { djId: true },
              })
              .catch(() => [])
          ).map((f: any) => f.djId)
        : []
    );

    const notifications = (rawNotifications || []).map((n: any) => {
      const aId = n.actorId || n.metadata?.actorId;
      const actorRec = aId ? actorMap.get(aId) : null;
      const eType = n.entityType || n.metadata?.entityType;
      const mixRec = eType === 'MIX' && n.entityId ? mixMap.get(n.entityId) : null;
      const eventRec = eType === 'EVENT' && n.entityId ? eventMap.get(n.entityId) : null;

      return {
        ...n,
        category: n.category || n.metadata?.category || TYPE_TO_CATEGORY[n.type] || 'SYSTEM',
        priority: n.priority || n.metadata?.priority || TYPE_TO_PRIORITY[n.type] || 'NORMAL',
        groupKey: n.groupKey || n.metadata?.groupKey || null,
        actor: actorRec
          ? {
              id: actorRec.id,
              displayName: actorRec.djProfile?.stageName || actorRec.name || actorRec.username,
              username: actorRec.username,
              avatar: actorRec.djProfile?.avatar || actorRec.avatar || null,
              verified: Boolean(actorRec.djProfile?.verified),
              djId: actorRec.djProfile?.id || null,
              isFollowing: actorRec.djProfile?.id ? followedDjIds.has(actorRec.djProfile.id) : false,
            }
          : null,
        artworkUrl:
          n.metadata?.artworkUrl ||
          mixRec?.coverImage ||
          eventRec?.flyerImage ||
          null,
      };
    });

    return res.json({
      success: true,
      data: notifications,
      meta: {
        total,
        unreadCount,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    console.error('[Notifications] List error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// GET /api/notifications/unread-count - Get unread count
router.get('/unread-count', authMiddleware, async (req: any, res: any) => {
  try {
    const count = await getUnreadCount(req.user.id);
    return ok(res, { count });
  } catch (error) {
    console.error('[notifications.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// PATCH /api/notifications/:id/read - Mark single notification as read
router.patch('/:id/read', authMiddleware, async (req: any, res: any) => {
  try {
    const notification = await prisma.notification.findUnique({
      where: { id: req.params.id },
    });

    if (!notification) {
      return fail(res, 404, 'Notification not found');
    }

    if (notification.userId !== req.user.id) {
      return fail(res, 403, 'Forbidden');
    }

    const updated = await prisma.notification.update({
      where: { id: req.params.id },
      data: { read: true },
    });

    try {
      emitRealtimeNotificationEvent({
        userId: req.user.id,
        event: 'notification:read',
        payload: { id: req.params.id },
      });
      emitBadgesUpdate(req.user.id).catch(() => {});
    } catch {
      // non-blocking
    }

    return ok(res, updated);
  } catch (error) {
    console.error('[notifications.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// PATCH /api/notifications/read-all - Mark all as read
router.patch('/read-all', authMiddleware, async (req: any, res: any) => {
  try {
    const result = await markAllAsRead(req.user.id);
    return ok(res, { updated: result.count });
  } catch (error) {
    console.error('[notifications.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// DELETE /api/notifications/clear-all - Delete all notifications for the current user
router.delete('/clear-all', authMiddleware, async (req: any, res: any) => {
  try {
    const result = await prisma.notification.deleteMany({
      where: { userId: req.user.id },
    });
    try {
      emitRealtimeNotificationEvent({
        userId: req.user.id,
        event: 'notification:cleared',
        payload: { unreadCount: 0 },
      });
      emitBadgesUpdate(req.user.id).catch(() => {});
    } catch {
      // non-blocking
    }
    return ok(res, { deleted: result.count });
  } catch (error) {
    console.error('[notifications.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// DELETE /api/notifications/:id - Dismiss / delete a single notification
router.delete('/:id', authMiddleware, async (req: any, res: any) => {
  try {
    const notification = await prisma.notification.findUnique({
      where: { id: req.params.id },
    });

    if (!notification) {
      return fail(res, 404, 'Notification not found');
    }

    if (notification.userId !== req.user.id) {
      return fail(res, 403, 'Forbidden');
    }

    await prisma.notification.delete({ where: { id: req.params.id } });
    try {
      emitRealtimeNotificationEvent({
        userId: req.user.id,
        event: 'notification:dismissed',
        payload: { id: req.params.id },
      });
      emitBadgesUpdate(req.user.id).catch(() => {});
    } catch {
      // non-blocking
    }
    return ok(res, { deleted: true });
  } catch (error) {
    console.error('[notifications.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// POST /api/notifications - Create a notification (admin/system use)
router.post('/', authMiddleware, async (req: any, res: any) => {
  try {
    if (!['ADMIN', 'SUPER_ADMIN', 'MODERATOR'].includes(req.user.role)) {
      return fail(res, 403, 'Forbidden');
    }

    const { userId, type, title, body, actionUrl, entityId, entityType, metadata } = req.body;

    if (!userId || !type || !title || !body) {
      return fail(res, 400, 'userId, type, title, and body are required');
    }

    const notification = await createNotification({
      userId,
      type,
      title,
      body,
      actionUrl,
      entityId,
      entityType,
      metadata,
    });

    return res.status(201).json({ success: true, data: notification });
  } catch (error) {
    console.error('[notifications.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// ─── INTELLIGENT TIMEZONE & AVAILABILITY PREFERENCES ─────────────────────────

const timezoneSchema = z.object({
  timezone: z.string().min(1).max(100),
  deviceOffsetMinutes: z.number().optional(),
});

// POST /api/notifications/timezone - Auto-detect and record client device IANA timezone
router.post('/timezone', authMiddleware, async (req: any, res: any) => {
  try {
    const parsed = timezoneSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, 400, 'Invalid timezone payload');
    }

    const { timezone } = parsed.data;
    if (!isValidIanaTimezone(timezone)) {
      return fail(res, 400, 'Invalid IANA timezone identifier');
    }

    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        timezone,
        timezoneAutoDetected: true,
      },
      select: {
        id: true,
        timezone: true,
        timezoneAutoDetected: true,
      },
    });

    return ok(res, { updated: true, user: updated });
  } catch (error) {
    console.error('[notifications.ts] Timezone sync error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// GET /api/notifications/preferences - Fetch notification preferences (including simplified categories)
router.get('/preferences', authMiddleware, async (req: any, res: any) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        role: true,
        roles: true,
        djProfile: { select: { id: true } },
        timezone: true,
        timezoneAutoDetected: true,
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

    if (!user) return fail(res, 404, 'User not found');

    const isDj = Boolean(
      user.role === 'DJ' ||
      (Array.isArray(user.roles) && user.roles.includes('DJ')) ||
      (user.djProfile?.id && user.role !== 'EVENT_ORGANIZER')
    );
    const simplified = resolveSimplifiedPreferences(user.notificationPreferences as any, isDj);

    return ok(res, { preferences: user, simplified, isDj });
  } catch (error) {
    console.error('[notifications.ts] Preferences fetch error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

const preferencesUpdateSchema = z
  .object({
    timezone: z.string().optional(),
    preferredNotificationStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    preferredNotificationEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    workingDays: z.array(z.number().min(0).max(6)).optional(),
    daysOff: z.array(z.number().min(0).max(6)).optional(),
    quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
    quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
    dndUntil: z.string().nullable().optional(),
    allowWeekendNotifications: z.boolean().optional(),
    notificationFrequencyLimit: z.number().min(1).max(20).optional(),
    categories: z.record(z.string(), z.boolean()).optional(),
    // Also accept top-level simplified notification toggle booleans
    newMixes: z.boolean().optional(),
    commentsReplies: z.boolean().optional(),
    likesReups: z.boolean().optional(),
    newFollowers: z.boolean().optional(),
    messages: z.boolean().optional(),
    eventsBookings: z.boolean().optional(),
    platformUpdates: z.boolean().optional(),
    marketingPromotions: z.boolean().optional(),
    mixMilestones: z.boolean().optional(),
    weeklyDjReports: z.boolean().optional(),
    verificationPlaylistUpdates: z.boolean().optional(),
  })
  .strict();

// PATCH /api/notifications/preferences - Update availability and category preferences
router.patch('/preferences', authMiddleware, async (req: any, res: any) => {
  try {
    const parsed = preferencesUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, 400, 'Invalid preferences payload', parsed.error.issues);
    }

    const {
      timezone,
      preferredNotificationStart,
      preferredNotificationEnd,
      workingDays,
      daysOff,
      quietHoursStart,
      quietHoursEnd,
      dndUntil,
      allowWeekendNotifications,
      notificationFrequencyLimit,
      categories,
      newMixes,
      commentsReplies,
      likesReups,
      newFollowers,
      messages,
      eventsBookings,
      platformUpdates,
      marketingPromotions,
      mixMilestones,
      weeklyDjReports,
      verificationPlaylistUpdates,
    } = parsed.data;

    const topLevelCategories: Record<string, boolean> = {};
    for (const [k, v] of Object.entries({
      newMixes,
      commentsReplies,
      likesReups,
      newFollowers,
      messages,
      eventsBookings,
      platformUpdates,
      marketingPromotions,
      mixMilestones,
      weeklyDjReports,
      verificationPlaylistUpdates,
    })) {
      if (typeof v === 'boolean') topLevelCategories[k] = v;
    }
    const mergedCategoryPatch =
      categories || Object.keys(topLevelCategories).length > 0
        ? { ...(categories || {}), ...topLevelCategories }
        : undefined;

    const dataToUpdate: any = {};

    if (timezone !== undefined) {
      if (!isValidIanaTimezone(timezone)) {
        return fail(res, 400, 'Invalid IANA timezone');
      }
      dataToUpdate.timezone = timezone;
      dataToUpdate.timezoneAutoDetected = false;
    }

    if (preferredNotificationStart !== undefined) dataToUpdate.preferredNotificationStart = preferredNotificationStart;
    if (preferredNotificationEnd !== undefined) dataToUpdate.preferredNotificationEnd = preferredNotificationEnd;
    if (workingDays !== undefined) dataToUpdate.workingDays = workingDays;
    if (daysOff !== undefined) dataToUpdate.daysOff = daysOff;
    if (quietHoursStart !== undefined) dataToUpdate.quietHoursStart = quietHoursStart;
    if (quietHoursEnd !== undefined) dataToUpdate.quietHoursEnd = quietHoursEnd;
    if (dndUntil !== undefined) dataToUpdate.dndUntil = dndUntil ? new Date(dndUntil) : null;
    if (allowWeekendNotifications !== undefined) dataToUpdate.allowWeekendNotifications = allowWeekendNotifications;
    if (notificationFrequencyLimit !== undefined) dataToUpdate.notificationFrequencyLimit = notificationFrequencyLimit;

    let isDj = false;
    if (mergedCategoryPatch !== undefined) {
      const currentUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          role: true,
          roles: true,
          djProfile: { select: { id: true } },
          notificationPreferences: true,
        },
      });
      isDj = Boolean(
        currentUser?.role === 'DJ' ||
        (Array.isArray(currentUser?.roles) && currentUser.roles.includes('DJ')) ||
        (currentUser?.djProfile?.id && currentUser.role !== 'EVENT_ORGANIZER')
      );
      dataToUpdate.notificationPreferences = mergeSimplifiedPreferences(
        currentUser?.notificationPreferences as any,
        mergedCategoryPatch,
        isDj
      );
    }

    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: dataToUpdate,
      select: {
        id: true,
        role: true,
        roles: true,
        djProfile: { select: { id: true } },
        timezone: true,
        timezoneAutoDetected: true,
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

    const resolvedIsDj = Boolean(
      updated.role === 'DJ' ||
      (Array.isArray(updated.roles) && updated.roles.includes('DJ')) ||
      (updated.djProfile?.id && updated.role !== 'EVENT_ORGANIZER')
    );
    const simplified = resolveSimplifiedPreferences(updated.notificationPreferences as any, resolvedIsDj);

    return ok(res, { updated: true, preferences: updated, simplified, isDj: resolvedIsDj });
  } catch (error) {
    console.error('[notifications.ts] Preferences update error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// POST /api/notifications/:id/open - Track notification open and engagement telemetry
router.post('/:id/open', authMiddleware, async (req: any, res: any) => {
  try {
    const notif = await prisma.notification.findUnique({
      where: { id: req.params.id },
    });

    if (notif && notif.userId === req.user.id) {
      await prisma.notification.update({
        where: { id: req.params.id },
        data: { read: true },
      });
      if (prisma.notificationLog?.updateMany) {
        await prisma.notificationLog
          .updateMany({
            where: {
              userId: req.user.id,
              actionUrl: notif.actionUrl,
              openedAt: null,
            },
            data: { openedAt: new Date(), status: 'OPENED' },
          })
          .catch(() => {});
      }
      try {
        emitRealtimeNotificationEvent({
          userId: req.user.id,
          event: 'notification:read',
          payload: { id: req.params.id },
        });
        emitBadgesUpdate(req.user.id).catch(() => {});
      } catch {
        // non-blocking
      }
    }

    return ok(res, { opened: true });
  } catch (error) {
    return fail(res, 500, 'Internal server error');
  }
});

module.exports = router;
