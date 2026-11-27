import request from 'supertest';
import express from 'express';

process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
process.env.NODE_ENV = 'development';

const systemConfigStore = new Map<string, string>();
const redisStore = new Map<string, any>();

jest.mock('../utils/redis', () => ({
  getCache: jest.fn((key: string) => Promise.resolve(redisStore.has(key) ? redisStore.get(key) : null)),
  setCache: jest.fn((key: string, value: any) => {
    redisStore.set(key, value);
    return Promise.resolve();
  }),
  clearCache: jest.fn((key: string) => {
    redisStore.delete(key);
    return Promise.resolve();
  }),
  withCache: jest.fn(async (_key: string, _ttl: number, fetcher: () => Promise<any>) => fetcher()),
  getRedisClient: jest.fn(() => ({
    set: jest.fn(async (key: string, val: string) => {
      redisStore.set(key, val);
    }),
    get: jest.fn(async (key: string) => (redisStore.has(key) ? redisStore.get(key) : null)),
    del: jest.fn(async (key: string) => {
      redisStore.delete(key);
    }),
  })),
}));

jest.mock('../utils/sms', () => {
  const actual = jest.requireActual('../utils/sms');
  return {
    ...actual,
    sendNotificationMessage: jest.fn(() => Promise.resolve(true)),
  };
});

jest.mock('../utils/email', () => ({
  isDeliverableEmailAddress: jest.fn(async () => ({ deliverable: true })),
  sendWelcomeEmail: jest.fn(() => Promise.resolve()),
  sendVerificationEmail: jest.fn(() => Promise.resolve()),
}));

jest.mock('../middleware/turnstile', () => ({
  verifyTurnstile: (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../utils/prisma', () => ({
  prisma: {
    systemConfig: {
      findMany: jest.fn(async ({ where }: any) => {
        const keys: string[] = where?.key?.in || [];
        return keys
          .filter((k) => systemConfigStore.has(k))
          .map((k) => ({ key: k, value: systemConfigStore.get(k)! }));
      }),
      upsert: jest.fn(async ({ where, create, update }: any) => {
        const val = systemConfigStore.has(where.key) ? update.value : create.value;
        systemConfigStore.set(where.key, val);
        return { key: where.key, value: val };
      }),
    },
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(async () => 0),
    },
    djProfile: {
      findUnique: jest.fn(async () => null),
      create: jest.fn(async ({ data }: any) => ({ id: 'org-profile-1', ...data })),
    },
    notification: {
      create: jest.fn(async () => ({ id: 'notif-1' })),
    },
  },
}));

describe('Event Organizer Role Toggle & Mobile Phone OTP Sign-Up', () => {
  const { prisma } = require('../utils/prisma');
  const { updatePlatformConfig } = require('../utils/platformConfig');
  const { sendOtp, verifyOtp } = require('../utils/otp');
  const authRoutes = require('../routes/auth');

  let app: express.Application;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    systemConfigStore.clear();
    redisStore.clear();
  });

  it('defaults eventOrganizerEnabled to false and phoneOtpSignupEnabled to true', async () => {
    const res = await request(app).get('/api/auth/platform-config');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({
      eventOrganizerEnabled: false,
      phoneOtpSignupEnabled: true,
    });
  });

  it('blocks EVENT_ORGANIZER registration when eventOrganizerEnabled is false (default)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'org@salone.com',
      password: 'Password123!',
      role: 'EVENT_ORGANIZER',
      name: 'Mariama Kamara',
      organizationName: 'Freetown Live Events',
      country: 'Sierra Leone',
      city: 'Freetown',
    });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/disabled/i);
  });

  it('allows EVENT_ORGANIZER registration and creates hidden organizer profile when enabled by Admin', async () => {
    await updatePlatformConfig({ eventOrganizerEnabled: true }, 'admin-1');

    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockImplementation(async ({ data }: any) => ({
      id: 'user-org-1',
      email: data.email,
      username: data.username,
      name: data.name,
      role: data.role,
      phone: data.phone,
      country: data.country,
      tokenVersion: 0,
    }));

    const res = await request(app).post('/api/auth/register').send({
      email: 'org@salone.com',
      password: 'Password123!',
      role: 'EVENT_ORGANIZER',
      name: 'Mariama Kamara',
      organizationName: 'Freetown Live Events',
      whatsappNumber: '+23277112233',
      country: 'Sierra Leone',
      city: 'Freetown',
      eventTypes: ['Concerts & Festivals', 'Club Nights'],
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe('EVENT_ORGANIZER');
    expect(prisma.djProfile.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-org-1',
          stageName: 'Freetown Live Events',
          isPublic: false,
          canReceivePayments: true,
        }),
      })
    );
  });

  it('normalizes local Sierra Leone phone numbers consistently between sendOtp and verifyOtp', async () => {
    const sent = await sendOtp('077123456', { channel: 'whatsapp' });
    expect(sent.sent).toBe(true);
    expect(sent.phone).toBe('+23277123456');
    expect(sent.devCode).toMatch(/^\d{6}$/);

    // Verify using raw local number format '077123456'
    const verifyRes = await verifyOtp('077123456', sent.devCode!);
    expect(verifyRes.valid).toBe(true);
  });

  it('registers a new user via Mobile Phone OTP without requiring an email address', async () => {
    const sent = await sendOtp('+23277998877', { channel: 'whatsapp' });
    const code = sent.devCode!;
    expect(code).toMatch(/^\d{6}$/);

    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockImplementation(async ({ data }: any) => ({
      id: 'phone-user-1',
      email: data.email,
      username: data.username,
      name: data.name,
      role: data.role,
      phone: data.phone,
      phoneVerified: data.phoneVerified,
      tokenVersion: 0,
    }));

    const res = await request(app).post('/api/auth/phone/verify').send({
      phone: '077998877',
      code,
      intent: 'register',
      role: 'USER',
      name: 'Alusine Sesay',
      password: 'Password123!',
      country: 'Sierra Leone',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeDefined();
    expect(res.body.data.user.phone).toBe('+23277998877');
    expect(res.body.data.user.phoneVerified).toBe(true);
    expect(res.body.data.user.email).toMatch(/@phone\.decksalone\.com$/);
  });
});
