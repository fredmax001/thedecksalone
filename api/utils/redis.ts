import Redis from 'ioredis';
import logger from './logger';

const redisUrl = process.env.REDIS_URL;

let redisClient: Redis | null = null;

if (redisUrl) {
  try {
    redisClient = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      retryStrategy(times) {
        if (times > 3) {
          logger.error('Redis connection failed permanently');
          return null; // Stop retrying
        }
        return Math.min(times * 50, 2000);
      },
    });

    redisClient.on('error', (err) => {
      logger.error('Redis Error:', err);
    });

    redisClient.on('connect', () => {
      logger.info('Connected to Redis');
    });
  } catch (error) {
    logger.error('Failed to initialize Redis:', error);
  }
} else {
  logger.warn('REDIS_URL not provided. Running with bounded in-memory LRU fallback cache.');
}

// ─── Bounded In-Memory LRU Fallback Cache & Cache Metrics ────────────────────
interface MemoryCacheEntry {
  value: string;
  expiry: number;
}

const MAX_MEMORY_CACHE_KEYS = 2000;
const memoryStore = new Map<string, MemoryCacheEntry>();
const inFlightFetchers = new Map<string, Promise<any>>();

const metrics = {
  hits: 0,
  misses: 0,
  redisHits: 0,
  memoryHits: 0,
  invalidations: 0,
};

function memoryGet<T>(key: string): { hit: boolean; value?: T } {
  const entry = memoryStore.get(key);
  if (!entry) return { hit: false };
  if (entry.expiry <= Date.now()) {
    memoryStore.delete(key);
    return { hit: false };
  }
  // Refresh LRU insertion order
  memoryStore.delete(key);
  memoryStore.set(key, entry);
  try {
    return { hit: true, value: JSON.parse(entry.value) as T };
  } catch {
    memoryStore.delete(key);
    return { hit: false };
  }
}

function memorySet(key: string, data: any, ttlSeconds: number): void {
  if (ttlSeconds <= 0) return;
  try {
    const serialized = JSON.stringify(data);
    if (memoryStore.has(key)) {
      memoryStore.delete(key);
    } else if (memoryStore.size >= MAX_MEMORY_CACHE_KEYS) {
      const oldestKey = memoryStore.keys().next().value;
      if (oldestKey !== undefined) {
        memoryStore.delete(oldestKey);
      }
    }
    memoryStore.set(key, {
      value: serialized,
      expiry: Date.now() + ttlSeconds * 1000,
    });
  } catch {
    // Ignore non-serializable values
  }
}

function memoryDeletePattern(patternOrPrefix?: string | RegExp): number {
  if (!patternOrPrefix) {
    const count = memoryStore.size;
    memoryStore.clear();
    return count;
  }

  let deleted = 0;
  if (patternOrPrefix instanceof RegExp) {
    for (const key of Array.from(memoryStore.keys())) {
      if (patternOrPrefix.test(key)) {
        memoryStore.delete(key);
        deleted++;
      }
    }
    return deleted;
  }

  const raw = String(patternOrPrefix);
  const isWildcard = raw.endsWith('*');
  const prefix = isWildcard ? raw.slice(0, -1) : raw;

  for (const key of Array.from(memoryStore.keys())) {
    if (key === raw || (isWildcard && key.startsWith(prefix)) || key.startsWith(`${prefix}:`)) {
      memoryStore.delete(key);
      deleted++;
    }
  }
  return deleted;
}

function isRedisReady(): boolean {
  return Boolean(redisClient && redisClient.status === 'ready');
}

/**
 * Multi-tier cache wrapper (Redis primary + bounded in-memory LRU fallback + single-flight deduplication).
 * @param key Cache key
 * @param ttlSeconds Time-to-live in SECONDS
 * @param fetcher Async producer function
 */
export async function withCache<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<T> {
  // 1. Check Redis when connected
  if (isRedisReady() && redisClient) {
    try {
      const cached = await redisClient.get(key);
      if (cached) {
        metrics.hits++;
        metrics.redisHits++;
        const parsed = JSON.parse(cached) as T;
        memorySet(key, parsed, Math.min(ttlSeconds, 60));
        return parsed;
      }
    } catch (error) {
      logger.error(`Cache read error for key ${key}:`, error);
    }
  }

  // 2. Check bounded in-memory LRU fallback cache
  const mem = memoryGet<T>(key);
  if (mem.hit && mem.value !== undefined) {
    metrics.hits++;
    metrics.memoryHits++;
    return mem.value;
  }

  // 3. Single-flight deduplication for concurrent cache misses on the same key
  const existingFlight = inFlightFetchers.get(key);
  if (existingFlight) {
    return existingFlight as Promise<T>;
  }

  metrics.misses++;
  const flightPromise = (async () => {
    try {
      const data = await fetcher();
      memorySet(key, data, ttlSeconds);
      if (isRedisReady() && redisClient && ttlSeconds > 0) {
        await redisClient.setex(key, ttlSeconds, JSON.stringify(data)).catch((err) => {
          logger.error(`Cache write error for key ${key}:`, err);
        });
      }
      return data;
    } finally {
      inFlightFetchers.delete(key);
    }
  })();

  inFlightFetchers.set(key, flightPromise);
  return flightPromise;
}

/**
 * Clear exact key, glob pattern (e.g. `discover:djs:*`), or prefix from both Redis and in-memory fallback.
 */
export async function clearCache(pattern?: string): Promise<void> {
  metrics.invalidations++;
  memoryDeletePattern(pattern);

  if (!isRedisReady() || !redisClient) return;
  try {
    if (!pattern) {
      return;
    }
    if (pattern.includes('*')) {
      await clearCachePrefix(pattern.replace(/\*+$/, ''));
    } else {
      await redisClient.del(pattern);
    }
  } catch (err) {
    logger.error(`Failed to clear cache key ${pattern}:`, err);
  }
}

/**
 * Scan and delete all keys starting with `prefix` in Redis + in-memory cache.
 */
export async function clearCachePrefix(prefix: string): Promise<void> {
  const normalized = prefix.replace(/\*+$/, '');
  metrics.invalidations++;
  memoryDeletePattern(`${normalized}*`);

  if (!isRedisReady() || !redisClient) return;
  try {
    if (typeof (redisClient as any).scanStream === 'function') {
      const stream = redisClient.scanStream({
        match: `${normalized}*`,
        count: 100,
      });
      const keysToDelete: string[] = [];
      await new Promise<void>((resolve, reject) => {
        stream.on('data', (keys: string[]) => {
          if (Array.isArray(keys) && keys.length > 0) {
            keysToDelete.push(...keys);
          }
        });
        stream.on('end', () => resolve());
        stream.on('error', (err: Error) => reject(err));
      });
      if (keysToDelete.length > 0) {
        await redisClient.del(...keysToDelete);
      }
    } else if (typeof (redisClient as any).keys === 'function') {
      const keys = await redisClient.keys(`${normalized}*`);
      if (Array.isArray(keys) && keys.length > 0) {
        await redisClient.del(...keys);
      }
    }
  } catch (err) {
    logger.error(`Failed to clear cache prefix ${prefix}:`, err);
  }
}

export async function getCache(key: string): Promise<any> {
  if (isRedisReady() && redisClient) {
    try {
      const cached = await redisClient.get(key);
      if (cached) {
        metrics.hits++;
        metrics.redisHits++;
        return JSON.parse(cached);
      }
    } catch (error) {
      logger.error(`Cache get error for key ${key}:`, error);
    }
  }
  const mem = memoryGet(key);
  if (mem.hit) {
    metrics.hits++;
    metrics.memoryHits++;
    return mem.value;
  }
  metrics.misses++;
  return null;
}

export async function setCache(key: string, data: any, ttlSeconds: number = 3600): Promise<void> {
  memorySet(key, data, ttlSeconds);
  if (!isRedisReady() || !redisClient) return;
  try {
    await redisClient.setex(key, ttlSeconds, JSON.stringify(data));
  } catch (error) {
    logger.error(`Cache set error for key ${key}:`, error);
  }
}

export function getCacheStats() {
  const totalLookups = metrics.hits + metrics.misses;
  const hitRate = totalLookups > 0 ? Math.round((metrics.hits / totalLookups) * 1000) / 10 : 0;
  return {
    ...metrics,
    totalLookups,
    hitRatePercent: hitRate,
    memoryKeys: memoryStore.size,
    redisConnected: isRedisReady(),
  };
}

export default redisClient;
