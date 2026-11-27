import request from 'supertest';
import express from 'express';

process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
process.env.NODE_ENV = 'test';

const usersMap = new Map<string, any>();
const djProfilesMap = new Map<string, any>();
const notificationsList: any[] = [];
const platformSettingsMap = new Map<string, any>();

jest.mock('../utils/redis', () => ({
  getCache: jest.fn(async () => null),
  setCache: jest.fn(async () => {}),
  clearCache: jest.fn(async () => {}),
  withCache: jest.fn(async (_k: string, _t: number, fn: () => Promise<any>) => fn()),
}));

jest.mock('../utils/push', () => ({
  sendPushToUser: jest.fn(async () => {}),
}));

jest.mock('../utils/email', () => ({
  sendEmail: jest.fn(async () => ({ success: true })),
}));

jest.mock('../utils/prisma', () => {
  const prismaMock: any = {
    user: {
      findUnique: jest.fn(async ({ where }: any) => {
        const u = usersMap.get(where.id);
        if (!u) return null;
        const djProfile = Array.from(djProfilesMap.values()).find((d) => d.userId === u.id) || null;
        return { ...u, djProfile };
      }),
      findMany: jest.fn(async ({ where }: any = {}) => {
        let rows = Array.from(usersMap.values()).map((u) => ({
          ...u,
          djProfile: Array.from(djProfilesMap.values()).find((d) => d.userId === u.id) || null,
        }));
        if (typeof where?.subscriptionTier === 'string') {
          rows = rows.filter((r) => r.subscriptionTier === where.subscriptionTier);
        } else if (Array.isArray(where?.subscriptionTier?.notIn)) {
          rows = rows.filter((r) => !where.subscriptionTier.notIn.includes(r.subscriptionTier));
        }
        if (where?.trialExpiresAt?.not === null) {
          rows = rows.filter((r) => r.trialExpiresAt !== null && r.trialExpiresAt !== undefined);
        } else if (where?.trialExpiresAt === null) {
          rows = rows.filter((r) => r.trialExpiresAt === null || r.trialExpiresAt === undefined);
        }
        if (typeof where?.role === 'string') {
          rows = rows.filter((r) => r.role === where.role);
        } else if (Array.isArray(where?.role?.notIn)) {
          rows = rows.filter((r) => !where.role.notIn.includes(r.role));
        }
        return rows;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const existing = usersMap.get(where.id);
        if (!existing) throw new Error('User not found');
        const updated = { ...existing, ...data };
        usersMap.set(where.id, updated);
        return updated;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, u] of usersMap.entries()) {
          if (where.id && u.id !== where.id) continue;
          if (where.trialConsumed === false && u.trialConsumed) continue;
          if (where.trialExpiresAt === null && u.trialExpiresAt !== null && u.trialExpiresAt !== undefined) continue;
          if (where.trialReminder7dSentAt === null && u.trialReminder7dSentAt) continue;
          if (where.trialReminder24hSentAt === null && u.trialReminder24hSentAt) continue;
          if (where.trialExpiredNotifiedAt === null && u.trialExpiredNotifiedAt) continue;
          if (typeof where.subscriptionTier === 'string' && u.subscriptionTier !== where.subscriptionTier) continue;
          if (Array.isArray(where.subscriptionTier?.notIn) && where.subscriptionTier.notIn.includes(u.subscriptionTier)) continue;
          usersMap.set(id, { ...u, ...data });
          count++;
        }
        return { count };
      }),
    },
    djProfile: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (where.userId) return Array.from(djProfilesMap.values()).find((d) => d.userId === where.userId) || null;
        if (where.id) return djProfilesMap.get(where.id) || null;
        return null;
      }),
      findMany: jest.fn(async () => Array.from(djProfilesMap.values())),
      update: jest.fn(async ({ where, data }: any) => {
        const key = where.id || Array.from(djProfilesMap.values()).find((d) => d.userId === where.userId)?.id;
        if (!key) throw new Error('DjProfile not found');
        const updated = { ...djProfilesMap.get(key), ...data };
        djProfilesMap.set(key, updated);
        return updated;
      }),
    },
    notification: {
      create: jest.fn(async ({ data }: any) => {
        const created = { id: `notif-${notificationsList.length + 1}`, isRead: false, createdAt: new Date(), ...data };
        notificationsList.push(created);
        return created;
      }),
      findFirst: jest.fn(async () => null),
      findMany: jest.fn(async () => notificationsList),
      count: jest.fn(async () => notificationsList.length),
    },
    platformSetting: {
      findUnique: jest.fn(async ({ where }: any) => platformSettingsMap.get(where.key) || null),
      upsert: jest.fn(async ({ where, create, update }: any) => {
        const existing = platformSettingsMap.get(where.key);
        const next = existing ? { ...existing, ...update } : create;
        platformSettingsMap.set(where.key, next);
        return next;
      }),
    },
    auditLog: {
      create: jest.fn(async () => ({})),
    },
  };
  return { prisma: prismaMock, DJ_PUBLIC_SELECT: {} };
});

jest.mock('../middleware/auth', () => {
  const actual = jest.requireActual('../middleware/auth');
  return {
    ...actual,
    authMiddleware: (req: any, res: any, next: any) => {
      const token = String(req.headers.authorization || '').replace('Bearer ', '');
      const u = usersMap.get(token);
      if (!u) return res.status(401).json({ success: false, error: 'Unauthorized' });
      req.user = u;
      next();
    },
    invalidateUserAuthCache: jest.fn(async () => {}),
  };
});

import {
  EVERYONE_NOTIFICATION_KEYS,
  DJ_ONLY_NOTIFICATION_KEYS,
  resolveSimplifiedPreferences,
  mergeSimplifiedPreferences,
  isEssentialSecurityNotification,
  isCategoryEnabledForUser,
} from '../utils/notificationPreferences';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {
  DJ_TRIAL_DAYS,
  resolveUserCategory,
  grantSignupTrialIfEligible,
  getUserTrialEligibility,
  activateCampaignTrial,
  processRoleTrialRemindersAndExpirations,
} = require('../utils/trial');
import { addMonths } from '../utils/subscription';
import {
  API_MODULES,
  classifyApiModule,
  apiMonitorMiddleware,
  getApiMonitoringSnapshot,
  redactSensitiveStack,
} from '../utils/apiMonitor';
import { requireRole } from '../middleware/auth';
import { logger } from '../utils/logger';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const notificationsRouter = require('../routes/notifications');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const trialsRouter = require('../routes/trials');

function buildTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api', apiMonitorMiddleware);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/trials', trialsRouter);
  app.get('/api/admin/probe', (req: any, res: any, next: any) => {
    const token = String(req.headers.authorization || '').replace('Bearer ', '');
    req.user = usersMap.get(token);
    if (!req.user) return res.status(401).json({ success: false });
    next();
  }, requireRole('ADMIN', 'SUPER_ADMIN'), (_req: any, res: any) => {
    res.json({ success: true });
  });
  app.get('/api/mixes/probe-ok', (_req, res) => res.json({ ok: true }));
  app.get('/api/mixes/probe-err', (_req, res) => res.status(500).json({ error: 'boom' }));
  return app;
}

describe('Deck Salone Complete Overhaul Verification', () => {
  const app = buildTestApp();

  beforeEach(() => {
    usersMap.clear();
    djProfilesMap.clear();
    notificationsList.length = 0;
    platformSettingsMap.clear();
    jest.clearAllMocks();
  });

  describe('Phase 2: Simplified Notification Preferences & Role Gating', () => {
    it('defines exactly 8 EVERYONE categories and 3 DJs ONLY categories', () => {
      expect(EVERYONE_NOTIFICATION_KEYS).toHaveLength(8);
      expect(DJ_ONLY_NOTIFICATION_KEYS).toHaveLength(3);
    });

    it('hides DJs ONLY settings from Listeners & Event Organizers and blocks non-DJ mutation', async () => {
      usersMap.set('listener-1', {
        id: 'listener-1',
        email: 'listener@test.com',
        role: 'USER',
        roles: ['USER'],
        notificationPreferences: {},
      });

      const getRes = await request(app)
        .get('/api/notifications/preferences')
        .set('Authorization', 'Bearer listener-1');

      expect(getRes.status).toBe(200);
      expect(getRes.body.data.isDj).toBe(false);
      expect(Object.keys(getRes.body.data.simplified)).toHaveLength(8);
      expect(getRes.body.data.simplified.mixMilestones).toBeUndefined();

      const patchRes = await request(app)
        .patch('/api/notifications/preferences')
        .set('Authorization', 'Bearer listener-1')
        .send({
          newMixes: false,
          marketingPromotions: false,
          mixMilestones: false, // DJ-only key must be ignored for Listener
          weeklyDjReports: false,
        });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.simplified.newMixes).toBe(false);
      expect(patchRes.body.data.simplified.marketingPromotions).toBe(false);
      expect(patchRes.body.data.simplified.mixMilestones).toBeUndefined();

      const savedRaw = usersMap.get('listener-1').notificationPreferences;
      expect(savedRaw.newMixes).toBe(false);
      expect(savedRaw.mixMilestones).toBeUndefined();
    });

    it('exposes and persists all 11 toggles (8 EVERYONE + 3 DJs ONLY) for DJ accounts', async () => {
      usersMap.set('dj-1', {
        id: 'dj-1',
        email: 'dj@test.com',
        role: 'DJ',
        roles: ['DJ'],
        notificationPreferences: {},
      });

      const getRes = await request(app)
        .get('/api/notifications/preferences')
        .set('Authorization', 'Bearer dj-1');

      expect(getRes.status).toBe(200);
      expect(getRes.body.data.isDj).toBe(true);
      expect(Object.keys(getRes.body.data.simplified)).toHaveLength(11);

      const patchRes = await request(app)
        .patch('/api/notifications/preferences')
        .set('Authorization', 'Bearer dj-1')
        .send({ weeklyDjReports: false, mixMilestones: false });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.simplified.weeklyDjReports).toBe(false);
      expect(patchRes.body.data.simplified.mixMilestones).toBe(false);
    });

    it('suppresses disabled non-essential categories while ALWAYS delivering essential security alerts', () => {
      const allOff = mergeSimplifiedPreferences(
        {},
        {
          newMixes: false,
          commentsReplies: false,
          likesReups: false,
          newFollowers: false,
          messages: false,
          eventsBookings: false,
          platformUpdates: false,
          marketingPromotions: false,
          mixMilestones: false,
          weeklyDjReports: false,
          verificationPlaylistUpdates: false,
        },
        true
      );

      expect(resolveSimplifiedPreferences(allOff, true).newMixes).toBe(false);
      expect(isCategoryEnabledForUser(allOff, { type: 'NEW_MIX' })).toBe(false);
      expect(isCategoryEnabledForUser(allOff, { type: 'MIX_LIKE' })).toBe(false);
      expect(isCategoryEnabledForUser(allOff, { type: 'MILESTONE' })).toBe(false);

      // Essential security & billing notifications MUST bypass user preferences
      expect(isEssentialSecurityNotification({ type: 'SECURITY_ALERT' })).toBe(true);
      expect(isCategoryEnabledForUser(allOff, { type: 'SECURITY_ALERT' })).toBe(true);
      expect(isCategoryEnabledForUser(allOff, { type: 'PAYMENT_FAILED' })).toBe(true);
      expect(
        isCategoryEnabledForUser(allOff, { type: 'SYSTEM', priority: 'CRITICAL' })
      ).toBe(true);
    });
  });

  describe('Phase 3, 4 & 5: Role-Specific Trials, Preservation of 14-Day DJ Trial, Campaign & Reminders', () => {
    it('strictly preserves 14-day DJ trial policy and never grants 1-month signup trial to DJs', async () => {
      expect(DJ_TRIAL_DAYS).toBe(14);

      usersMap.set('dj-new', {
        id: 'dj-new',
        email: 'newdj@test.com',
        role: 'DJ',
        roles: ['DJ'],
        subscriptionTier: 'free',
        trialConsumed: false,
        trialExpiresAt: null,
      });
      djProfilesMap.set('dj-prof-1', { id: 'dj-prof-1', userId: 'dj-new', stageName: 'DJ Fresh' });

      expect(resolveUserCategory(usersMap.get('dj-new'))).toBe('DJ');

      const signupResult = await grantSignupTrialIfEligible('dj-new');
      expect(signupResult.granted).toBe(false);
      expect(signupResult.reason).toBe('DJ_USES_EXISTING_14D_POLICY');
      expect(usersMap.get('dj-new').trialExpiresAt).toBeNull();
    });

    it('resolves Event Organizer WITH djProfile as EVENT_ORGANIZER (not DJ) and grants 1 calendar month', async () => {
      usersMap.set('org-1', {
        id: 'org-1',
        email: 'org@test.com',
        role: 'EVENT_ORGANIZER',
        roles: ['EVENT_ORGANIZER'],
        subscriptionTier: 'free',
        trialConsumed: false,
        trialExpiresAt: null,
      });
      // Mirrors auth.ts creating a hidden djProfile for event ownership
      djProfilesMap.set('org-prof-1', { id: 'org-prof-1', userId: 'org-1', stageName: 'Freetown Events', isPublic: false });

      const loaded = await require('../utils/prisma').prisma.user.findUnique({ where: { id: 'org-1' } });
      expect(resolveUserCategory(loaded)).toBe('EVENT_ORGANIZER');

      const before = new Date();
      const res = await grantSignupTrialIfEligible('org-1');
      expect(res.granted).toBe(true);
      expect(res.category).toBe('EVENT_ORGANIZER');

      const updated = usersMap.get('org-1');
      expect(updated.subscriptionTier).toBe('trial');
      expect(updated.trialConsumed).toBe(true);
      expect(updated.trialSource).toBe('AUTO_SIGNUP_1M');
      const expectedMin = addMonths(before, 1).getTime() - 5000;
      expect(new Date(updated.trialExpiresAt).getTime()).toBeGreaterThanOrEqual(expectedMin);
      expect(notificationsList.some((n) => n.userId === 'org-1')).toBe(true);
    });

    it('grants automatic 1-month trial to new Listeners and prevents duplicate activation', async () => {
      usersMap.set('fan-1', {
        id: 'fan-1',
        email: 'fan@test.com',
        role: 'USER',
        roles: ['USER'],
        subscriptionTier: 'free',
        trialConsumed: false,
        trialExpiresAt: null,
      });

      const first = await grantSignupTrialIfEligible('fan-1');
      expect(first.granted).toBe(true);

      const second = await grantSignupTrialIfEligible('fan-1');
      expect(second.granted).toBe(false);
    });

    it('activates existing-user campaign trial once via API, blocks duplicates (409), and never overrides paid plans', async () => {
      usersMap.set('existing-fan', {
        id: 'existing-fan',
        email: 'oldfan@test.com',
        role: 'USER',
        roles: ['USER'],
        subscriptionTier: 'free',
        trialConsumed: false,
        trialExpiresAt: null,
      });
      usersMap.set('paid-fan', {
        id: 'paid-fan',
        email: 'paid@test.com',
        role: 'USER',
        roles: ['USER'],
        subscriptionTier: 'premium',
        subscriptionExpiresAt: new Date(Date.now() + 20 * 86400000),
        trialConsumed: false,
        trialExpiresAt: null,
      });

      const statusRes = await request(app)
        .get('/api/trials/status')
        .set('Authorization', 'Bearer existing-fan');
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.data.eligible).toBe(true);
      expect(statusRes.body.data.offerDurationLabel).toBe('1 month');

      const activate1 = await request(app)
        .post('/api/trials/activate')
        .set('Authorization', 'Bearer existing-fan');
      expect(activate1.status).toBe(200);
      expect(activate1.body.data.trialSource).toBe('PROMO_CAMPAIGN_1M');

      // Duplicate activation attempt MUST fail with 409
      const activate2 = await request(app)
        .post('/api/trials/activate')
        .set('Authorization', 'Bearer existing-fan');
      expect(activate2.status).toBe(409);

      // Paid user MUST NOT be overridden
      const paidEligibility = await getUserTrialEligibility('paid-fan');
      expect(paidEligibility.eligible).toBe(false);
      expect(paidEligibility.ineligibleReason).toMatch(/paid subscription/i);

      const paidActivate = await activateCampaignTrial('paid-fan');
      expect(paidActivate.success).toBe(false);
      expect(usersMap.get('paid-fan').subscriptionTier).toBe('premium');
    });

    it('sends 7-day, 24-hour, and expiration notifications idempotently while retaining account & content', async () => {
      const now = Date.now();
      usersMap.set('u-7d', {
        id: 'u-7d',
        email: '7d@test.com',
        role: 'USER',
        roles: ['USER'],
        subscriptionTier: 'trial',
        trialConsumed: true,
        trialExpiresAt: new Date(now + 6.5 * 86400000),
        trialReminder7dSentAt: null,
        trialReminder24hSentAt: null,
        trialExpiredNotifiedAt: null,
      });
      usersMap.set('u-24h', {
        id: 'u-24h',
        email: '24h@test.com',
        role: 'EVENT_ORGANIZER',
        roles: ['EVENT_ORGANIZER'],
        subscriptionTier: 'trial',
        trialConsumed: true,
        trialExpiresAt: new Date(now + 12 * 3600000),
        trialReminder7dSentAt: new Date(now - 6 * 86400000),
        trialReminder24hSentAt: null,
        trialExpiredNotifiedAt: null,
      });
      usersMap.set('u-exp', {
        id: 'u-exp',
        email: 'exp@test.com',
        role: 'USER',
        roles: ['USER'],
        subscriptionTier: 'trial',
        trialConsumed: true,
        trialExpiresAt: new Date(now - 3600000),
        trialReminder7dSentAt: new Date(now - 7 * 86400000),
        trialReminder24hSentAt: new Date(now - 86400000),
        trialExpiredNotifiedAt: null,
      });

      const run1 = await processRoleTrialRemindersAndExpirations();
      expect(run1.reminded7d).toBe(1);
      expect(run1.reminded24h).toBe(1);
      expect(run1.expired).toBe(1);

      expect(notificationsList.find((n) => n.userId === 'u-7d')?.title).toBe(
        'Your Free Access Ends in 7 Days!'
      );
      expect(notificationsList.find((n) => n.userId === 'u-24h')?.actionUrl).toBe('/pricing');
      expect(usersMap.get('u-exp').subscriptionTier).toBe('free');
      // Account retained (never deleted)
      expect(usersMap.has('u-exp')).toBe(true);

      // Second run MUST be strictly idempotent (zero duplicate reminders/expirations)
      const run2 = await processRoleTrialRemindersAndExpirations();
      expect(run2.reminded7d).toBe(0);
      expect(run2.reminded24h).toBe(0);
      expect(run2.expired).toBe(0);
    });
  });

  describe('Phase 6 & 9: API Monitoring, Diagnostics Secret Redaction, Logger Fix & RBAC', () => {
    it('maps routes across all 17 platform modules and captures live telemetry', async () => {
      expect(API_MODULES).toHaveLength(17);
      expect(classifyApiModule('/api/auth/login')).toBe('Authentication');
      expect(classifyApiModule('/api/smart-playlists')).toBe('Playlists');
      expect(classifyApiModule('/api/trials/status')).toBe('Subscriptions');
      expect(classifyApiModule('/api/admin/api-monitoring')).toBe('Admin');

      await request(app).get('/api/mixes/probe-ok');
      await request(app).get('/api/mixes/probe-err');

      const snap = getApiMonitoringSnapshot();
      expect(snap.summary.totalEndpoints).toBeGreaterThanOrEqual(2);
      expect(snap.modules).toHaveLength(17);
      const mixesMod = snap.modules.find((m) => m.module === 'Mixes');
      expect(mixesMod).toBeDefined();
      expect(mixesMod!.totalRequests).toBeGreaterThanOrEqual(2);
    });

    it('redacts tokens, DB credentials, and secrets from stack traces before Admin exposure', () => {
      const leaky = [
        'Error: failed Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEifQ.sig1234567890',
        'postgres://deckuser:SuperSecretPass123@db.internal:5432/deck_salone',
        'redis://default:MyRedisPass@127.0.0.1:6379/2',
        'api_key=sk_live_999888777666555',
      ].join('\n');

      const clean = redactSensitiveStack(leaky);
      expect(clean).not.toContain('SuperSecretPass123');
      expect(clean).not.toContain('MyRedisPass');
      expect(clean).not.toContain('sk_live_999888777666555');
      expect(clean).not.toContain('sig1234567890');
      expect(clean).toContain('[REDACTED]');
    });

    it('enforces Admin RBAC (blocks USER, DJ, EVENT_ORGANIZER with 403; allows ADMIN)', async () => {
      usersMap.set('role-user', { id: 'role-user', role: 'USER' });
      usersMap.set('role-dj', { id: 'role-dj', role: 'DJ' });
      usersMap.set('role-org', { id: 'role-org', role: 'EVENT_ORGANIZER' });
      usersMap.set('role-admin', { id: 'role-admin', role: 'ADMIN' });

      for (const token of ['role-user', 'role-dj', 'role-org']) {
        const res = await request(app)
          .get('/api/admin/probe')
          .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(403);
      }

      const okRes = await request(app)
        .get('/api/admin/probe')
        .set('Authorization', 'Bearer role-admin');
      expect(okRes.status).toBe(200);
    });

    it('exposes logger.error as a function (fixes smart-playlists daily bug)', () => {
      expect(typeof logger.error).toBe('function');
      expect(typeof logger.warn).toBe('function');
      expect(typeof logger.info).toBe('function');
    });
  });
});
