import express from 'express';
import { z } from 'zod';
import { authMiddleware, optionalAuthMiddleware } from '../middleware/auth';
import { trackEvent, ONBOARDING_EVENT_TYPES } from '../services/trackingService';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';

const router = express.Router();

const trackingSchema = z.object({
  eventType: z.enum([
    'STREAM_START',
    'STREAM_COMPLETE',
    'LIKE_MIX',
    'REPOST_MIX',
    'COMMENT_MIX',
    'VIEW_DJ',
    'BOOK_DJ_CLICK',
    'TICKET_VIEW',
    'TICKET_PURCHASE',
    'SEARCH_GENRE',
    'APP_FOREGROUND',
    'NOTIFICATION_OPENED',
    ...ONBOARDING_EVENT_TYPES,
  ]),
  sessionId: z.string().max(100).optional(),
  entityId: z.string().max(100).optional(),
  entityType: z.enum(['MIX', 'DJ', 'EVENT', 'PLAYLIST', 'NOTIFICATION', 'ONBOARDING']).optional(),
  metadata: z.record(z.string(), z.any()).optional(),
});

// POST /api/tracking/event - Record user telemetry
router.post('/event', optionalAuthMiddleware, async (req: any, res) => {
  try {
    const parsed = trackingSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, 400, 'Invalid tracking event payload', parsed.error.issues);
    }

    const userId = req.user?.id || null;

    // Fire and forget asynchronously
    trackEvent({
      userId,
      sessionId: parsed.data.sessionId,
      eventType: parsed.data.eventType,
      entityId: parsed.data.entityId,
      entityType: parsed.data.entityType,
      metadata: parsed.data.metadata,
    }).catch(() => {});

    return ok(res, { recorded: true });
  } catch (error) {
    return fail(res, 500, 'Failed to process tracking event');
  }
});

// GET /api/tracking/profile - Retrieve personal engagement profile
router.get('/profile', authMiddleware, async (req: any, res) => {
  try {
    const profile = await prisma.userEngagementProfile.findUnique({
      where: { userId: req.user.id },
    });

    return ok(res, { profile: profile || null });
  } catch (error) {
    return fail(res, 500, 'Failed to load engagement profile');
  }
});

export default router;
module.exports = router;
