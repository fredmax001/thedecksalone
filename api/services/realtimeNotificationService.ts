import { EventEmitter } from 'events';
import IORedis from 'ioredis';
import logger from '../utils/logger';

export interface RealtimeNotificationEvent {
  userId: string;
  event:
    | 'notification:new'
    | 'notification:read'
    | 'notification:read-all'
    | 'notification:dismissed'
    | 'notification:cleared'
    | 'notification:badges';
  payload: Record<string, any>;
  timestamp?: string;
}

const CHANNEL_NAME = 'deck-salone:realtime-notifications';
const localBus = new EventEmitter();
localBus.setMaxListeners(500);

// Map of userId -> Set of active SSE response streams
const activeClients = new Map<string, Set<any>>();

let pubClient: IORedis | null = null;
let subClient: IORedis | null = null;
let redisInitialized = false;

function initRedisPubSub() {
  if (redisInitialized) return;
  redisInitialized = true;

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl || process.env.NODE_ENV === 'test') return;

  try {
    pubClient = new IORedis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: false,
      lazyConnect: true,
    });
    subClient = new IORedis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: false,
      lazyConnect: true,
    });

    pubClient.on('error', (err) => logger.warn('[RealtimeNotif Pub Error]', err?.message));
    subClient.on('error', (err) => logger.warn('[RealtimeNotif Sub Error]', err?.message));

    Promise.all([pubClient.connect(), subClient.connect()])
      .then(() => subClient?.subscribe(CHANNEL_NAME))
      .then(() => {
        subClient?.on('message', (channel, message) => {
          if (channel !== CHANNEL_NAME) return;
          try {
            const parsed = JSON.parse(message) as RealtimeNotificationEvent;
            deliverToLocalClients(parsed);
          } catch {
            // ignore malformed payload
          }
        });
      })
      .catch(() => {
        pubClient = null;
        subClient = null;
      });
  } catch {
    pubClient = null;
    subClient = null;
  }
}

function deliverToLocalClients(evt: RealtimeNotificationEvent) {
  localBus.emit('event', evt);
  const clients = activeClients.get(evt.userId);
  if (!clients || clients.size === 0) return;

  const dataStr = JSON.stringify({
    event: evt.event,
    payload: evt.payload,
    timestamp: evt.timestamp || new Date().toISOString(),
  });

  const frame = `event: ${evt.event}\ndata: ${dataStr}\n\n`;
  for (const res of Array.from(clients)) {
    try {
      res.write(frame);
      if (typeof res.flush === 'function') {
        res.flush();
      }
    } catch {
      clients.delete(res);
    }
  }
}

/**
 * Emit a real-time notification event to all active sessions/devices of `userId`.
 */
export function emitRealtimeNotificationEvent(evt: RealtimeNotificationEvent): void {
  const enriched: RealtimeNotificationEvent = {
    ...evt,
    timestamp: evt.timestamp || new Date().toISOString(),
  };

  initRedisPubSub();

  if (pubClient && pubClient.status === 'ready') {
    pubClient
      .publish(CHANNEL_NAME, JSON.stringify(enriched))
      .catch(() => deliverToLocalClients(enriched));
  } else {
    deliverToLocalClients(enriched);
  }
}

/**
 * Register an Express response stream as an SSE listener for `userId`.
 */
export function registerSseClient(userId: string, res: any): () => void {
  initRedisPubSub();

  let set = activeClients.get(userId);
  if (!set) {
    set = new Set();
    activeClients.set(userId, set);
  }
  set.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat ${Date.now()}\n\n`);
      if (typeof res.flush === 'function') res.flush();
    } catch {
      cleanup();
    }
  }, 25000);
  if (typeof heartbeat.unref === 'function') {
    heartbeat.unref();
  }

  let cleaned = false;
  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    clearInterval(heartbeat);
    const currentSet = activeClients.get(userId);
    if (currentSet) {
      currentSet.delete(res);
      if (currentSet.size === 0) {
        activeClients.delete(userId);
      }
    }
  }

  return cleanup;
}

export function getActiveRealtimeClientCount(userId?: string): number {
  if (userId) {
    return activeClients.get(userId)?.size || 0;
  }
  let total = 0;
  for (const set of activeClients.values()) {
    total += set.size;
  }
  return total;
}

export function subscribeLocalRealtimeBus(listener: (evt: RealtimeNotificationEvent) => void): () => void {
  localBus.on('event', listener);
  return () => localBus.off('event', listener);
}
