const request = require('supertest');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-that-is-at-least-32-characters-long';
process.env.NODE_ENV = 'test';

jest.mock('../utils/prisma', () => {
  const mockPrisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ 1: 1 }]),
    $transaction: jest.fn(async (ops: any) => {
      if (Array.isArray(ops)) return Promise.all(ops);
      if (typeof ops === 'function') return ops(mockPrisma);
      return [];
    }),
    user: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    djProfile: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    mix: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
      aggregate: jest.fn(),
    },
    mixLike: {
      findMany: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    event: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    message: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
    },
    follow: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
      delete: jest.fn(),
    },
    adCampaign: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    notification: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
  return {
    prisma: mockPrisma,
    DJ_PUBLIC_SELECT: { id: true, stageName: true, avatar: true },
    DJ_PROFILE_PUBLIC_SELECT: {
      id: true,
      userId: true,
      stageName: true,
      fullName: true,
      city: true,
      community: true,
      genres: true,
      verified: true,
      isPublic: true,
      totalFollowers: true,
      totalStreams: true,
      totalMixes: true,
      totalEvents: true,
      totalBookings: true,
      averageRating: true,
      rankingScore: true,
    },
  };
});

const { prisma } = require('../utils/prisma');
const { signToken } = require('../utils/jwt');
const { withCache, clearCachePrefix, getCacheStats } = require('../utils/redis');
const app = require('../server');

function makeAuthToken(userId = 'user-perf-1', role = 'USER') {
  return signToken({ id: userId, userId, email: `${userId}@decksalone.com`, role, tokenVersion: 0 });
}

describe('Full Platform Performance Optimizations (Phases 2–9)', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await clearCachePrefix('');
    prisma.user.findUnique.mockImplementation(async ({ where }: any) => ({
      id: where.id,
      email: `${where.id}@decksalone.com`,
      username: where.id,
      role: 'USER',
      roles: ['USER'],
      status: 'ACTIVE',
      tokenVersion: 0,
      djProfile: null,
    }));
  });

  test('1. Multi-tier cache (withCache + clearCachePrefix) deduplicates concurrent misses and invalidates by prefix', async () => {
    let dbCalls = 0;
    const expensiveQuery = async () => {
      dbCalls++;
      await new Promise((r) => setTimeout(r, 15));
      return { items: ['Freetown', 'Bo', 'Kenema'], ts: Date.now() };
    };

    // Fire 10 concurrent requests on the same cold cache key (single-flight test)
    const concurrentResults = await Promise.all(
      Array.from({ length: 10 }, () => withCache('perf:cities:test', 60, expensiveQuery))
    );

    expect(dbCalls).toBe(1);
    expect(concurrentResults).toHaveLength(10);
    expect(concurrentResults[0].items).toEqual(['Freetown', 'Bo', 'Kenema']);

    // Subsequent sequential reads hit warm cache in < 1ms without invoking fetcher
    const warmStart = performance.now();
    const warmResult = await withCache('perf:cities:test', 60, expensiveQuery);
    const warmDurationMs = performance.now() - warmStart;

    expect(dbCalls).toBe(1);
    expect(warmResult.items).toEqual(['Freetown', 'Bo', 'Kenema']);
    expect(warmDurationMs).toBeLessThan(5);

    // Prefix invalidation clears all matching keys
    await clearCachePrefix('perf:cities:');
    await withCache('perf:cities:test', 60, expensiveQuery);
    expect(dbCalls).toBe(2);

    const stats = getCacheStats();
    expect(stats.hits).toBeGreaterThan(0);
    expect(stats.invalidations).toBeGreaterThan(0);
  });

  test('2. GET /api/messages/conversations eliminates 3*N N+1 queries (50 conversations in 3 queries instead of 152)', async () => {
    const token = makeAuthToken('user-conv-owner');
    const partnerCount = 50;

    // Simulate 50 conversations
    const recentMessages = Array.from({ length: partnerCount }, (_, i) => ({
      id: `msg-${i}`,
      senderId: i % 2 === 0 ? 'user-conv-owner' : `partner-${i}`,
      receiverId: i % 2 === 0 ? `partner-${i}` : 'user-conv-owner',
      content: `Hello partner ${i}`,
      createdAt: new Date(Date.now() - i * 1000),
      readAt: i % 3 === 0 ? null : new Date(),
    }));

    prisma.message.findMany.mockResolvedValueOnce(recentMessages);
    prisma.message.groupBy.mockResolvedValueOnce([
      { senderId: 'partner-3', _count: { _all: 2 } },
      { senderId: 'partner-9', _count: { _all: 1 } },
    ]);
    prisma.user.findMany.mockResolvedValueOnce(
      Array.from({ length: partnerCount }, (_, i) => ({
        id: `partner-${i}`,
        username: `dj_partner_${i}`,
        avatar: `/avatars/${i}.jpg`,
        djProfile: { stageName: `DJ Partner ${i}`, avatar: `/avatars/${i}.jpg` },
      }))
    );

    const res = await request(app)
      .get('/api/messages/conversations')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(partnerCount);
    expect(res.body.data[3].unreadCount).toBe(2);

    // Crucially: zero per-partner N+1 queries!
    expect(prisma.message.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.message.groupBy).toHaveBeenCalledTimes(1);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.message.findFirst).not.toHaveBeenCalled();
    expect(prisma.message.count).not.toHaveBeenCalled();
  });

  test('3. City & Location endpoints (/api/djs/cities, /api/djs/locations) cache results and filter DJs/Mixes/Events by city', async () => {
    prisma.djProfile.findMany.mockResolvedValueOnce([
      { city: 'Freetown' },
      { city: 'Bo' },
      { city: 'Kenema' },
    ]);

    // First call populates cache
    const citiesRes1 = await request(app).get('/api/djs/cities');
    expect(citiesRes1.status).toBe(200);
    expect(citiesRes1.body.data).toContain('Freetown');

    // Second call hits cache without touching Prisma
    const citiesRes2 = await request(app).get('/api/djs/cities');
    expect(citiesRes2.status).toBe(200);
    expect(prisma.djProfile.findMany).toHaveBeenCalledTimes(1);

    // Full hierarchy endpoint /api/djs/locations
    const locRes = await request(app).get('/api/djs/locations');
    expect(locRes.status).toBe(200);
    expect(locRes.body.data.cities).toContain('Freetown');
    expect(Array.isArray(locRes.body.data.cityToCommunities.Freetown)).toBe(true);

    // City-filtered mixes (/api/mixes?city=Bo&genre=Afrobeats)
    prisma.mix.findMany.mockResolvedValueOnce([
      {
        id: 'mix-bo-1',
        title: 'Bo Street Heat',
        genre: 'Afrobeats',
        category: 'Afrobeats',
        plays: 1200,
        likes: 85,
        audioUrl: 'https://cdn.example.com/bo.mp3',
        dj: { id: 'dj-bo', stageName: 'DJ Bo King', city: 'Bo', verified: true },
        _count: { mixLikes: 85, reups: 4, mixComments: 12 },
      },
    ]);
    prisma.mix.count.mockResolvedValueOnce(1);

    const mixRes = await request(app).get('/api/mixes?city=Bo&genre=Afrobeats');
    expect(mixRes.status).toBe(200);
    expect(mixRes.body.data).toHaveLength(1);
    expect(mixRes.body.data[0].dj.city).toBe('Bo');

    // Second identical city+genre mix query serves directly from cache
    const mixResCached = await request(app).get('/api/mixes?city=Bo&genre=Afrobeats');
    expect(mixResCached.status).toBe(200);
    expect(prisma.mix.findMany).toHaveBeenCalledTimes(1);
  });

  test('4. Discover DJs (/api/discover/djs) uses batch groupBy instead of loading unbounded Mix rows', async () => {
    prisma.djProfile.findMany
      .mockResolvedValueOnce([]) // promotedDjs
      .mockResolvedValueOnce([
        {
          id: 'dj-ft-1',
          stageName: 'DJ Freetown Star',
          city: 'Freetown',
          genres: ['Afrobeats', 'Amapiano'],
          verified: true,
          isPublic: true,
          totalFollowers: 340,
          totalMixes: 18,
          totalBookings: 12,
          totalStreams: 15000,
          averageRating: 4.9,
          rankingScore: 88.5,
          user: { username: 'djfreetown' },
          streamingPlatforms: [{ streams: 2000 }],
          _count: { mixes: 18, bookingsAsDj: 12, followers: 340, events: 5 },
        },
      ]);
    prisma.djProfile.count.mockResolvedValueOnce(1);
    prisma.mix.groupBy.mockResolvedValueOnce([
      { djId: 'dj-ft-1', _sum: { plays: 24500 } },
    ]);

    const res = await request(app).get('/api/discover/djs?city=Freetown&sortBy=followers');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].totalStreams).toBe(26500); // 24500 mix plays + 2000 external streams
    expect(prisma.mix.groupBy).toHaveBeenCalledTimes(1);
  });

  test('5. Optimistic UI backend endpoints: Mix Like toggle and DJ Follow/Unfollow update counters and invalidate caches', async () => {
    const token = makeAuthToken('user-fan-1');

    // Like mix
    prisma.mix.findUnique.mockResolvedValueOnce({
      id: 'mix-like-1',
      title: 'Salone Anthems',
      djId: 'dj-1',
      dj: { userId: 'dj-owner-1' },
    });
    prisma.mixLike.create.mockResolvedValueOnce({ id: 'like-1', mixId: 'mix-like-1', userId: 'user-fan-1' });
    prisma.mix.update.mockResolvedValueOnce({ id: 'mix-like-1', likes: 11 });

    const likeRes = await request(app)
      .post('/api/mixes/mix-like-1/like')
      .set('Authorization', `Bearer ${token}`);

    expect(likeRes.status).toBe(200);
    expect(likeRes.body.data.liked).toBe(true);

    // Follow DJ
    prisma.djProfile.findUnique.mockResolvedValueOnce({
      id: 'dj-follow-1',
      userId: 'dj-owner-2',
      stageName: 'DJ Salone',
    });
    prisma.follow.findUnique.mockResolvedValueOnce(null);
    prisma.follow.upsert.mockResolvedValueOnce({ id: 'f-1', userId: 'user-fan-1', djId: 'dj-follow-1' });
    prisma.djProfile.update.mockResolvedValueOnce({ id: 'dj-follow-1', totalFollowers: 101 });

    const followRes = await request(app)
      .post('/api/djs/dj-follow-1/follow')
      .set('Authorization', `Bearer ${token}`);

    expect(followRes.status).toBe(200);
    expect(followRes.body.data.following).toBe(true);
    expect(prisma.djProfile.update).toHaveBeenCalledWith({
      where: { id: 'dj-follow-1' },
      data: { totalFollowers: { increment: 1 } },
    });
  });
});
