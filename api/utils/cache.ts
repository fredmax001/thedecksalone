import {
  withCache as redisWithCache,
  clearCache as redisClearCache,
  clearCachePrefix,
  getCacheStats,
} from './redis';

/**
 * Unified cache adapter.
 * Accepts either milliseconds (>= 1000) or seconds (< 1000) and delegates to the
 * multi-tier Redis + bounded in-memory LRU cache in `./redis`.
 */
export async function withCache<T>(
  key: string,
  ttlMsOrSeconds: number,
  factory: () => Promise<T>
): Promise<T> {
  const ttlSeconds = ttlMsOrSeconds >= 1000 ? Math.round(ttlMsOrSeconds / 1000) : Math.max(1, ttlMsOrSeconds);
  return redisWithCache(key, ttlSeconds, factory);
}

export function clearCache(pattern?: string | RegExp): void {
  if (!pattern) {
    void redisClearCache();
    return;
  }
  if (pattern instanceof RegExp) {
    const source = pattern.source.replace(/^\^/, '').replace(/\.\*$/, '');
    void clearCachePrefix(source);
    return;
  }
  void redisClearCache(pattern);
}

export function cacheStats() {
  const stats = getCacheStats();
  return {
    keys: stats.memoryKeys,
    ...stats,
  };
}
