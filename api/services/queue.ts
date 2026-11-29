import { Queue, Worker, QueueEvents, Job } from 'bullmq';
import IORedis from 'ioredis';
import logger from '../utils/logger';

// ─── Redis Connection Configuration ─────────────────────────────────────────
const redisUrl = process.env.REDIS_URL;

let sharedConnection: IORedis | null = null;

function getRedisConnection(): IORedis | null {
  if (!redisUrl) return null;
  if (!sharedConnection) {
    try {
      sharedConnection = new IORedis(redisUrl, {
        maxRetriesPerRequest: null, // Required by BullMQ
        enableReadyCheck: false,
        retryStrategy(times) {
          if (times > 5) return null;
          return Math.min(times * 100, 3000);
        },
      });

      sharedConnection.on('error', (err) => {
        logger.error('[Queue Redis Error]', err);
      });
    } catch (err) {
      logger.error('[Queue Redis Init Failed]', err);
      return null;
    }
  }
  return sharedConnection;
}

// ─── Queue Definitions ───────────────────────────────────────────────────────
export const QUEUE_NAMES = {
  NOTIFICATIONS: 'deck-salone-notifications',
  INTERACTIONS: 'deck-salone-interactions',
} as const;

export interface NotificationJobData {
  userId: string;
  ruleCode?: string;
  category: string;
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
  title: string;
  body: string;
  actionUrl?: string;
  entityId?: string;
  entityType?: string;
  metadata?: Record<string, any>;
  idempotencyKey: string;
  channels?: Array<'PUSH' | 'IN_APP' | 'EMAIL' | 'SMS'>;
}

export interface InteractionJobData {
  userId?: string;
  sessionId?: string;
  eventType: string;
  entityId?: string;
  entityType?: string;
  metadata?: Record<string, any>;
  timestamp: string;
}

let notificationQueue: Queue<NotificationJobData> | null = null;
let interactionQueue: Queue<InteractionJobData> | null = null;

export function getNotificationQueue(): Queue<NotificationJobData> | null {
  const connection = getRedisConnection();
  if (!connection) return null;
  if (!notificationQueue) {
    notificationQueue = new Queue<NotificationJobData>(QUEUE_NAMES.NOTIFICATIONS, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 500 },
      },
    });
  }
  return notificationQueue;
}

export function getInteractionQueue(): Queue<InteractionJobData> | null {
  const connection = getRedisConnection();
  if (!connection) return null;
  if (!interactionQueue) {
    interactionQueue = new Queue<InteractionJobData>(QUEUE_NAMES.INTERACTIONS, {
      connection,
      defaultJobOptions: {
        attempts: 2,
        backoff: {
          type: 'fixed',
          delay: 3000,
        },
        removeOnComplete: { count: 2000 },
        removeOnFail: { count: 500 },
      },
    });
  }
  return interactionQueue;
}

// ─── Enqueue Helpers ─────────────────────────────────────────────────────────

/**
 * Enqueue a notification with optional delay for timezone-appropriate delivery.
 * If Redis is unavailable, returns false (caller can execute direct fallback).
 */
export async function enqueueNotificationJob(
  data: NotificationJobData,
  options?: { delayMs?: number; jobId?: string }
): Promise<string | null> {
  const queue = getNotificationQueue();
  if (!queue) {
    logger.warn('[Queue] Redis not available, notification not queued via BullMQ');
    return null;
  }

  try {
    const job = await queue.add('deliver-notification', data, {
      delay: Math.max(0, options?.delayMs || 0),
      jobId: options?.jobId || data.idempotencyKey,
    });
    return job.id || null;
  } catch (error: any) {
    logger.error('[Queue] Failed to enqueue notification job:', error);
    return null;
  }
}

/**
 * Enqueue an app interaction telemetry event for asynchronous processing.
 */
export async function enqueueInteractionJob(data: InteractionJobData): Promise<string | null> {
  const queue = getInteractionQueue();
  if (!queue) {
    return null;
  }

  try {
    const job = await queue.add('process-interaction', data);
    return job.id || null;
  } catch (error: any) {
    logger.error('[Queue] Failed to enqueue interaction event:', error);
    return null;
  }
}

/**
 * Health check status of queue infrastructure.
 */
export async function getQueueHealth(): Promise<{
  connected: boolean;
  notificationQueueActive: boolean;
  interactionQueueActive: boolean;
  waitingNotifications?: number;
  delayedNotifications?: number;
}> {
  const connection = getRedisConnection();
  const queue = getNotificationQueue();
  if (!connection || !queue) {
    return {
      connected: false,
      notificationQueueActive: false,
      interactionQueueActive: false,
    };
  }

  try {
    const [waiting, delayed] = await Promise.all([
      queue.getWaitingCount(),
      queue.getDelayedCount(),
    ]);

    return {
      connected: connection.status === 'ready',
      notificationQueueActive: true,
      interactionQueueActive: Boolean(interactionQueue),
      waitingNotifications: waiting,
      delayedNotifications: delayed,
    };
  } catch (error) {
    return {
      connected: false,
      notificationQueueActive: false,
      interactionQueueActive: false,
    };
  }
}
