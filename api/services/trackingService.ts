import { prisma } from '../utils/prisma';
import logger from '../utils/logger';
import { enqueueInteractionJob } from './queue';
import { getLocalTimeComponents, sanitizeTimezone } from './timezoneScheduler';

export const ONBOARDING_EVENT_TYPES = [
  'user_onboarding_started',
  'user_role_selected',
  'listener_interests_completed',
  'listener_first_mix_played',
  'dj_profile_completed',
  'dj_first_mix_upload_started',
  'dj_first_mix_published',
  'organiser_profile_started',
  'organiser_profile_completed',
  'organiser_event_creation_unlocked',
  'onboarding_step_skipped',
  'onboarding_abandoned',
] as const;

export type OnboardingEventType = (typeof ONBOARDING_EVENT_TYPES)[number];

const DEDUPED_ONBOARDING_MILESTONES = new Set<string>([
  'user_onboarding_started',
  'listener_interests_completed',
  'listener_first_mix_played',
  'dj_profile_completed',
  'dj_first_mix_published',
  'organiser_profile_started',
  'organiser_profile_completed',
  'organiser_event_creation_unlocked',
]);

export interface TrackingEventInput {
  userId?: string | null;
  sessionId?: string | null;
  eventType:
    | 'STREAM_START'
    | 'STREAM_COMPLETE'
    | 'LIKE_MIX'
    | 'REPOST_MIX'
    | 'COMMENT_MIX'
    | 'VIEW_DJ'
    | 'BOOK_DJ_CLICK'
    | 'TICKET_VIEW'
    | 'TICKET_PURCHASE'
    | 'SEARCH_GENRE'
    | 'APP_FOREGROUND'
    | 'NOTIFICATION_OPENED'
    | OnboardingEventType;
  entityId?: string | null;
  entityType?: 'MIX' | 'DJ' | 'EVENT' | 'PLAYLIST' | 'NOTIFICATION' | 'ONBOARDING' | null;
  metadata?: Record<string, any> | null;
}

/**
 * Record an app interaction event asynchronously without blocking callers.
 * Prevents duplicate recording of one-time onboarding milestone events per user.
 */
export async function trackEvent(input: TrackingEventInput): Promise<void> {
  const now = new Date();

  try {
    // 0. Deduplicate one-time onboarding milestones per user
    if (input.userId && DEDUPED_ONBOARDING_MILESTONES.has(input.eventType) && prisma.appInteractionEvent?.findFirst) {
      const existing = await prisma.appInteractionEvent.findFirst({
        where: {
          userId: input.userId,
          eventType: input.eventType,
        },
        select: { id: true },
      });
      if (existing) {
        return;
      }
    }

    // 1. Persist raw interaction event
    if (prisma.appInteractionEvent?.create) {
      await prisma.appInteractionEvent.create({
        data: {
          userId: input.userId || null,
          sessionId: input.sessionId || null,
          eventType: input.eventType,
          entityId: input.entityId || null,
          entityType: input.entityType || null,
          metadata: (input.metadata as any) || {},
          createdAt: now,
        },
      });
    }

    // 2. Offload profile aggregation asynchronously if user is known
    if (input.userId) {
      const enqueued = await enqueueInteractionJob({
        userId: input.userId,
        sessionId: input.sessionId || undefined,
        eventType: input.eventType,
        entityId: input.entityId || undefined,
        entityType: input.entityType || undefined,
        metadata: input.metadata || undefined,
        timestamp: now.toISOString(),
      });

      // If Redis/Queue is not active, process inline
      if (!enqueued) {
        await processUserInteraction(input.userId, input, now);
      }
    }
  } catch (error) {
    // Never allow tracking failures to bubble up or disrupt user experience
    logger.warn('[TrackingService] Failed to track event:', error);
  }
}

/**
 * Aggregates user interaction into their UserEngagementProfile.
 */
export async function processUserInteraction(
  userId: string,
  event: TrackingEventInput,
  timestamp: Date = new Date()
): Promise<void> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        timezone: true,
        role: true,
        engagementProfile: true,
      },
    });

    if (!user) return;

    const tz = sanitizeTimezone(user.timezone);
    const local = getLocalTimeComponents(timestamp, tz);
    const hourKey = String(local.hour);
    const dayKey = String(local.dayOfWeek);

    const existingProfile = user.engagementProfile;

    // Initialize or load distributions
    const hoursDist: Record<string, number> = (existingProfile?.activeHoursDistribution as any) || {};
    hoursDist[hourKey] = (hoursDist[hourKey] || 0) + 1;

    const daysDist: Record<string, number> = (existingProfile?.activeDaysDistribution as any) || {};
    daysDist[dayKey] = (daysDist[dayKey] || 0) + 1;

    let favGenres = existingProfile?.favoriteGenres || [];
    let topDjs = existingProfile?.topDjIds || [];
    let totalMixes = existingProfile?.totalMixesListened || 0;
    let totalPlayTime = existingProfile?.totalPlayTimeSeconds || 0;
    let totalEvents = existingProfile?.totalEventsViewed || 0;
    let totalBookings = existingProfile?.totalBookingsInitiated || 0;
    let lastListening = existingProfile?.lastListeningAt || null;
    let lastNotifOpened = existingProfile?.lastNotificationOpenedAt || null;
    let djLastMixUploaded = existingProfile?.djLastMixUploadedAt || null;

    // Event-specific profile adaptations
    if (event.eventType === 'STREAM_START' || event.eventType === 'STREAM_COMPLETE') {
      totalMixes += 1;
      lastListening = timestamp;
      const duration = Number(event.metadata?.durationSeconds || event.metadata?.duration || 0);
      if (duration > 0) totalPlayTime += duration;

      const genre = event.metadata?.genre;
      if (genre && typeof genre === 'string') {
        const cleanGenre = genre.trim();
        if (cleanGenre && !favGenres.includes(cleanGenre)) {
          favGenres = [cleanGenre, ...favGenres].slice(0, 10);
        }
      }

      const djId = event.metadata?.djId || (event.entityType === 'DJ' ? event.entityId : null);
      if (djId && typeof djId === 'string') {
        if (!topDjs.includes(djId)) {
          topDjs = [djId, ...topDjs].slice(0, 10);
        }
      }
    } else if (event.eventType === 'LIKE_MIX' || event.eventType === 'REPOST_MIX') {
      const genre = event.metadata?.genre;
      if (genre && typeof genre === 'string' && !favGenres.includes(genre)) {
        favGenres = [genre, ...favGenres].slice(0, 10);
      }
      const djId = event.metadata?.djId;
      if (djId && typeof djId === 'string' && !topDjs.includes(djId)) {
        topDjs = [djId, ...topDjs].slice(0, 10);
      }
    } else if (event.eventType === 'VIEW_DJ') {
      if (event.entityId && !topDjs.includes(event.entityId)) {
        topDjs = [event.entityId, ...topDjs].slice(0, 10);
      }
    } else if (event.eventType === 'TICKET_VIEW' || event.eventType === 'TICKET_PURCHASE') {
      totalEvents += 1;
    } else if (event.eventType === 'BOOK_DJ_CLICK') {
      totalBookings += 1;
    } else if (event.eventType === 'NOTIFICATION_OPENED') {
      lastNotifOpened = timestamp;
    }

    // Upsert the updated engagement profile
    await prisma.userEngagementProfile.upsert({
      where: { userId },
      create: {
        userId,
        favoriteGenres: favGenres,
        topDjIds: topDjs,
        activeHoursDistribution: hoursDist,
        activeDaysDistribution: daysDist,
        totalMixesListened: totalMixes,
        totalPlayTimeSeconds: totalPlayTime,
        totalEventsViewed: totalEvents,
        totalBookingsInitiated: totalBookings,
        lastActiveAt: timestamp,
        lastListeningAt: lastListening,
        lastNotificationOpenedAt: lastNotifOpened,
        inactivityDays: 0,
        djLastMixUploadedAt: djLastMixUploaded,
      },
      update: {
        favoriteGenres: favGenres,
        topDjIds: topDjs,
        activeHoursDistribution: hoursDist,
        activeDaysDistribution: daysDist,
        totalMixesListened: totalMixes,
        totalPlayTimeSeconds: totalPlayTime,
        totalEventsViewed: totalEvents,
        totalBookingsInitiated: totalBookings,
        lastActiveAt: timestamp,
        lastListeningAt: lastListening,
        lastNotificationOpenedAt: lastNotifOpened,
        inactivityDays: 0,
        djLastMixUploadedAt: djLastMixUploaded,
      },
    });
  } catch (err) {
    logger.error('[TrackingService] Profile aggregation failed:', err);
  }
}

/**
 * Sweeps all user engagement profiles to calculate accurate inactivity days.
 * Run daily via background scheduler.
 */
export async function updateDailyInactivitySweep(): Promise<{ updated: number }> {
  const now = new Date();
  const profiles = await prisma.userEngagementProfile.findMany({
    select: { id: true, lastActiveAt: true },
  });

  let count = 0;
  for (const profile of profiles) {
    const diffMs = now.getTime() - new Date(profile.lastActiveAt).getTime();
    const days = Math.max(0, Math.floor(diffMs / (24 * 60 * 60 * 1000)));
    await prisma.userEngagementProfile.update({
      where: { id: profile.id },
      data: { inactivityDays: days },
    });
    count++;
  }

  return { updated: count };
}
