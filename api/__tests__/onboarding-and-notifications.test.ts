import request from 'supertest';
import express from 'express';

process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
process.env.NODE_ENV = 'test';

const usersMap = new Map<string, any>();
const djProfilesMap = new Map<string, any>();
const notificationsList: any[] = [];
const notificationLogsList: any[] = [];
const interactionEventsList: any[] = [];
const mixesMap = new Map<string, any>();
const followsList: any[] = [];
const mixPlaysList: any[] = [];

jest.mock('../utils/redis', () => ({
  getCache: jest.fn(async () => null),
  setCache: jest.fn(async () => {}),
  clearCache: jest.fn(async () => {}),
  withCache: jest.fn(async (_k: string, _t: number, fn: () => Promise<any>) => fn()),
}));

jest.mock('../utils/platformConfig', () => ({
  getPlatformConfig: jest.fn(async () => ({
    eventOrganizerEnabled: true,
    phoneOtpSignupEnabled: true,
  })),
}));

jest.mock('../utils/push', () => ({
  sendPushToUser: jest.fn(async () => {}),
}));

jest.mock('../utils/email', () => ({
  sendEmail: jest.fn(async () => {}),
  sendWelcomeEmail: jest.fn(async () => {}),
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
      findMany: jest.fn(async () =>
        Array.from(usersMap.values()).map((u) => ({
          ...u,
          djProfile: Array.from(djProfilesMap.values()).find((d) => d.userId === u.id) || null,
        }))
      ),
      update: jest.fn(async ({ where, data }: any) => {
        const existing = usersMap.get(where.id);
        if (!existing) throw new Error('User not found');
        const updated = { ...existing, ...data };
        usersMap.set(where.id, updated);
        const djProfile = Array.from(djProfilesMap.values()).find((d) => d.userId === updated.id) || null;
        return { ...updated, djProfile };
      }),
    },
    djProfile: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (where.userId) {
          return Array.from(djProfilesMap.values()).find((d) => d.userId === where.userId) || null;
        }
        if (where.id) {
          return djProfilesMap.get(where.id) || null;
        }
        return null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const id = data.id || `dj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const created = { id, totalMixes: 0, totalEvents: 0, totalFollowers: 0, ...data };
        djProfilesMap.set(id, created);
        return created;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const existing = djProfilesMap.get(where.id);
        if (!existing) throw new Error('DjProfile not found');
        const updated = {
          ...existing,
          ...data,
          totalEvents:
            data.totalEvents?.increment
              ? (existing.totalEvents || 0) + data.totalEvents.increment
              : existing.totalEvents,
          totalFollowers:
            data.totalFollowers?.increment
              ? (existing.totalFollowers || 0) + data.totalFollowers.increment
              : existing.totalFollowers,
        };
        djProfilesMap.set(where.id, updated);
        return updated;
      }),
    },
    follow: {
      count: jest.fn(async ({ where }: any) =>
        followsList.filter((f) => f.userId === where.userId).length
      ),
      findUnique: jest.fn(async ({ where }: any) =>
        followsList.find(
          (f) => f.userId === where.userId_djId?.userId && f.djId === where.userId_djId?.djId
        ) || null
      ),
      create: jest.fn(async ({ data }: any) => {
        followsList.push(data);
        return data;
      }),
    },
    mix: {
      findUnique: jest.fn(async ({ where }: any) => mixesMap.get(where.id) || null),
      count: jest.fn(async ({ where }: any) => {
        return Array.from(mixesMap.values()).filter(
          (m) => m.djId === where.djId && (where.isPublic === undefined || m.isPublic === where.isPublic)
        ).length;
      }),
    },
    mixPlay: {
      count: jest.fn(async ({ where }: any) =>
        mixPlaysList.filter((p) => p.userId === where.userId).length
      ),
      create: jest.fn(async ({ data }: any) => {
        mixPlaysList.push(data);
        return data;
      }),
    },
    userEngagementProfile: {
      upsert: jest.fn(async ({ create, update }: any) => ({ ...create, ...update })),
      findUnique: jest.fn(async () => null),
    },
    appInteractionEvent: {
      findFirst: jest.fn(async ({ where }: any) =>
        interactionEventsList.find(
          (e) => e.userId === where.userId && e.eventType === where.eventType
        ) || null
      ),
      create: jest.fn(async ({ data }: any) => {
        const ev = { id: `ev-${interactionEventsList.length + 1}`, ...data };
        interactionEventsList.push(ev);
        return ev;
      }),
      groupBy: jest.fn(async () => []),
      findMany: jest.fn(async () => []),
    },
    event: {
      create: jest.fn(async ({ data }: any) => ({
        id: `evt-${Date.now()}`,
        ...data,
      })),
    },
    notification: {
      create: jest.fn(async ({ data }: any) => {
        const n = {
          id: `notif-${notificationsList.length + 1}`,
          read: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        notificationsList.unshift(n);
        return n;
      }),
      findMany: jest.fn(async ({ where, skip = 0, take = 20 }: any) => {
        let res = notificationsList.filter((n) => n.userId === where.userId);
        if (where.read !== undefined) {
          res = res.filter((n) => n.read === where.read);
        }
        if (where.type?.in) {
          res = res.filter((n) => where.type.in.includes(n.type));
        }
        if (where.OR) {
          const q = where.OR[0]?.title?.contains?.toLowerCase() || '';
          res = res.filter(
            (n) =>
              n.title.toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q)
          );
        }
        return res.slice(skip, skip + take);
      }),
      count: jest.fn(async ({ where }: any) => {
        let res = notificationsList;
        if (where?.userId) res = res.filter((n) => n.userId === where.userId);
        if (where?.read !== undefined) res = res.filter((n) => n.read === where.read);
        if (where?.type?.in) res = res.filter((n) => where.type.in.includes(n.type));
        return res.length;
      }),
      groupBy: jest.fn(async () => []),
      findUnique: jest.fn(async ({ where }: any) =>
        notificationsList.find((n) => n.id === where.id) || null
      ),
      update: jest.fn(async ({ where, data }: any) => {
        const idx = notificationsList.findIndex((n) => n.id === where.id);
        if (idx < 0) throw new Error('Not found');
        notificationsList[idx] = { ...notificationsList[idx], ...data };
        return notificationsList[idx];
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (let i = 0; i < notificationsList.length; i++) {
          if (
            notificationsList[i].userId === where.userId &&
            (where.read === undefined || notificationsList[i].read === where.read)
          ) {
            notificationsList[i] = { ...notificationsList[i], ...data };
            count++;
          }
        }
        return { count };
      }),
      delete: jest.fn(async ({ where }: any) => {
        const idx = notificationsList.findIndex((n) => n.id === where.id);
        if (idx >= 0) notificationsList.splice(idx, 1);
        return { id: where.id };
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        const before = notificationsList.length;
        for (let i = notificationsList.length - 1; i >= 0; i--) {
          if (notificationsList[i].userId === where.userId) {
            notificationsList.splice(i, 1);
          }
        }
        return { count: before - notificationsList.length };
      }),
    },
    notificationLog: {
      create: jest.fn(async ({ data }: any) => {
        const log = { id: `log-${notificationLogsList.length + 1}`, ...data };
        notificationLogsList.push(log);
        return log;
      }),
      count: jest.fn(async () => notificationLogsList.length),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    notificationRule: {
      findMany: jest.fn(async () => []),
    },
    pushToken: {
      upsert: jest.fn(async ({ create }: any) => create),
      deleteMany: jest.fn(async () => ({ count: 1 })),
      groupBy: jest.fn(async () => []),
    },
    message: {
      count: jest.fn(async () => 2),
    },
    booking: {
      count: jest.fn(async () => 1),
    },
    $transaction: jest.fn(async (arg: any) => {
      if (typeof arg === 'function') {
        return arg(prismaMock);
      }
      return Promise.all(arg);
    }),
  };

  return { prisma: prismaMock, DJ_PUBLIC_SELECT: {} };
});

describe('Role-Based User Onboarding & Intelligent Notification System', () => {
  const { signToken } = require('../utils/jwt');
  const onboardingRoutes = require('../routes/onboarding');
  const eventRoutes = require('../routes/events');
  const notificationRoutes = require('../routes/notifications');
  const trackingRoutes = require('../routes/tracking');
  const adminNotificationRoutes = require('../routes/adminNotifications');
  const { createNotification } = require('../utils/notifications');
  const { subscribeLocalRealtimeBus } = require('../services/realtimeNotificationService');

  let app: express.Application;
  let listenerToken: string;
  let organiserToken: string;
  let adminToken: string;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/onboarding', onboardingRoutes);
    app.use('/api/events', eventRoutes);
    app.use('/api/notifications', notificationRoutes);
    app.use('/api/tracking', trackingRoutes);
    app.use('/api/admin/notification-intelligence', adminNotificationRoutes);
  });

  beforeEach(() => {
    usersMap.clear();
    djProfilesMap.clear();
    notificationsList.length = 0;
    notificationLogsList.length = 0;
    interactionEventsList.length = 0;
    mixesMap.clear();
    followsList.length = 0;
    mixPlaysList.length = 0;

    usersMap.set('user-listener-1', {
      id: 'user-listener-1',
      email: 'listener@salone.com',
      username: 'salonelistener',
      name: 'Aminata Bangura',
      role: 'USER',
      roles: ['USER'],
      status: 'ACTIVE',
      tokenVersion: 0,
      favoriteGenres: [],
      createdAt: new Date(),
      notificationPreferences: {},
    });

    usersMap.set('user-org-1', {
      id: 'user-org-1',
      email: 'organiser@salone.com',
      username: 'freetownpromoter',
      name: 'Ibrahim Koroma',
      role: 'EVENT_ORGANIZER',
      roles: ['USER', 'EVENT_ORGANIZER'],
      status: 'ACTIVE',
      tokenVersion: 0,
      favoriteGenres: [],
      createdAt: new Date(),
      notificationPreferences: {},
    });

    usersMap.set('user-admin-1', {
      id: 'user-admin-1',
      email: 'admin@salone.com',
      username: 'deckadmin',
      name: 'Deck Admin',
      role: 'ADMIN',
      roles: ['ADMIN'],
      status: 'ACTIVE',
      tokenVersion: 0,
      favoriteGenres: [],
      createdAt: new Date(),
    });

    mixesMap.set('mix-101', {
      id: 'mix-101',
      djId: 'dj-featured-1',
      title: 'Freetown Sunset Vol. 1',
      genre: 'Afrobeats',
      isPublic: true,
    });

    listenerToken = signToken({ id: 'user-listener-1', email: 'listener@salone.com', role: 'USER', tokenVersion: 0 });
    organiserToken = signToken({ id: 'user-org-1', email: 'organiser@salone.com', role: 'EVENT_ORGANIZER', tokenVersion: 0 });
    adminToken = signToken({ id: 'user-admin-1', email: 'admin@salone.com', role: 'ADMIN', tokenVersion: 0 });
  });

  describe('Part 1: Role-Based User Onboarding System', () => {
    it('guides a Listener from registration -> genre selection -> first mix play activation', async () => {
      // 1. Initial status: only account creation is completed (1 of 3 required = 33%)
      const initRes = await request(app)
        .get('/api/onboarding/status')
        .set('Authorization', `Bearer ${listenerToken}`);
      expect(initRes.status).toBe(200);
      expect(initRes.body.data.primaryRole).toBe('USER');
      expect(initRes.body.data.activeChecklist.progressPercent).toBe(33);
      expect(initRes.body.data.isPrimaryRoleActivated).toBe(false);

      // 2. Premature activation before playing a mix is rejected
      const prematureRes = await request(app)
        .post('/api/onboarding/activate-listener')
        .set('Authorization', `Bearer ${listenerToken}`)
        .send({ mixId: 'non-existent-mix' });
      expect(prematureRes.status).toBe(400);

      // 3. Save music genres & interests -> progress moves to 67% (2 of 3 required)
      const prefRes = await request(app)
        .post('/api/onboarding/listener/preferences')
        .set('Authorization', `Bearer ${listenerToken}`)
        .send({
          favoriteGenres: ['Afrobeats', 'Salone Beats', 'Amapiano'],
        });
      expect(prefRes.status).toBe(200);
      expect(prefRes.body.data.activeChecklist.progressPercent).toBe(67);

      // 4. Play first mix -> completes listener activation (100%)
      const actRes = await request(app)
        .post('/api/onboarding/activate-listener')
        .set('Authorization', `Bearer ${listenerToken}`)
        .send({ mixId: 'mix-101' });
      expect(actRes.status).toBe(200);
      expect(actRes.body.data.isPrimaryRoleActivated).toBe(true);
      expect(actRes.body.data.activeChecklist.progressPercent).toBe(100);
      expect(actRes.body.data.listenerActivatedAt).toBeTruthy();
    });

    it('supports Multi-Role selection on a single account and completes DJ profile setup', async () => {
      // Upgrade listener to multi-role ['USER', 'DJ'] without creating a duplicate account
      const roleRes = await request(app)
        .post('/api/onboarding/roles')
        .set('Authorization', `Bearer ${listenerToken}`)
        .send({
          roles: ['USER', 'DJ'],
          primaryRole: 'DJ',
          stageName: 'DJ Aminata Wave',
        });

      expect(roleRes.status).toBe(200);
      expect(roleRes.body.data.roles).toEqual(expect.arrayContaining(['USER', 'DJ']));
      expect(roleRes.body.data.primaryRole).toBe('DJ');
      expect(usersMap.size).toBe(3); // No duplicate user account created

      // Complete DJ profile via wizard
      const djProfRes = await request(app)
        .put('/api/onboarding/dj/profile')
        .set('Authorization', `Bearer ${listenerToken}`)
        .send({
          stageName: 'DJ Aminata Wave',
          fullName: 'Aminata Bangura',
          bio: 'Freetown Afrobeats and Amapiano selector spinning across Sierra Leone.',
          country: 'Sierra Leone',
          city: 'Freetown',
          genres: ['Afrobeats', 'Amapiano'],
          avatar: '/uploads/avatars/aminata.webp',
          draft: false,
        });

      expect(djProfRes.status).toBe(200);
      expect(djProfRes.body.data.djValidation.isComplete).toBe(true);
      // 3 of 4 DJ milestones completed (only publish_first_mix remains -> 75%)
      expect(djProfRes.body.data.checklistsByRole.DJ.progressPercent).toBe(75);
      expect(djProfRes.body.data.checklistsByRole.DJ.isActivated).toBe(false);
    });

    it('enforces Event Organiser profile completion before allowing event creation (frontend & backend gate)', async () => {
      // 1. Organiser saves partial draft (Step 1 only)
      const draftRes = await request(app)
        .put('/api/onboarding/organiser/profile')
        .set('Authorization', `Bearer ${organiserToken}`)
        .send({
          organizationName: 'Salone Beach Fest',
          country: 'Sierra Leone',
          city: 'Freetown',
          draft: true,
        });
      expect(draftRes.status).toBe(200);
      expect(draftRes.body.data.canCreateEvents).toBe(false);
      expect(draftRes.body.data.organiserValidation.isComplete).toBe(false);

      // 2. Attempting to create an event via POST /api/events before completing mandatory organiser profile is blocked with 403
      const blockedEventRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${organiserToken}`)
        .send({
          title: 'Lumley Beach Festival',
          type: 'Festival',
          date: new Date(Date.now() + 7 * 86400000).toISOString(),
          location: 'Lumley Beach',
          city: 'Freetown',
        });
      expect(blockedEventRes.status).toBe(403);
      expect(blockedEventRes.body.code).toBe('ORGANISER_ONBOARDING_INCOMPLETE');
      expect(blockedEventRes.body.redirectTo).toBe('/onboarding/setup?role=EVENT_ORGANIZER');

      // 3. Finalising organiser registration with all mandatory fields unlocks event creation
      const completeRes = await request(app)
        .put('/api/onboarding/organiser/profile')
        .set('Authorization', `Bearer ${organiserToken}`)
        .send({
          organizationName: 'Salone Beach Fest',
          logoUrl: '/uploads/avatars/beachfest.webp',
          contactPersonName: 'Ibrahim Koroma',
          email: 'organiser@salone.com',
          phone: '+23277112233',
          contactVerified: true,
          country: 'Sierra Leone',
          city: 'Freetown',
          description: 'Premier live music festival and beach concert organiser in Sierra Leone.',
          website: 'https://salonebeachfest.com',
          draft: false,
        });
      expect(completeRes.status).toBe(200);
      expect(completeRes.body.data.organiserValidation.isComplete).toBe(true);
      expect(completeRes.body.data.canCreateEvents).toBe(true);
      expect(completeRes.body.data.organiserProfileCompletedAt).toBeTruthy();

      // 4. Now POST /api/events succeeds (201 Created)
      const allowedEventRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${organiserToken}`)
        .send({
          title: 'Lumley Beach Festival',
          type: 'Festival',
          date: new Date(Date.now() + 7 * 86400000).toISOString(),
          location: 'Lumley Beach',
          city: 'Freetown',
        });
      expect(allowedEventRes.status).toBe(201);
      expect(allowedEventRes.body.success).toBe(true);
    });

    it('persists role completion and checklist dismissal across logout/reinstall and only triggers onboarding for newly added roles', async () => {
      // 1. Listener completes onboarding via state endpoint (or mix activation) and dismisses checklist
      const completeStateRes = await request(app)
        .post('/api/onboarding/state')
        .set('Authorization', `Bearer ${listenerToken}`)
        .send({
          completeRoleOnboarding: 'USER',
          checklistDismissedRole: 'USER',
        });
      expect(completeStateRes.status).toBe(200);
      expect(completeStateRes.body.data.isOnboardingComplete).toBe(true);
      expect(completeStateRes.body.data.completedRoles.USER).toBe(true);
      expect(completeStateRes.body.data.state.checklistDismissedByRole.USER).toBeTruthy();

      // 2. Simulate app restart / reinstall (new GET /api/onboarding/status call with fresh client state)
      const statusAfterReinstall = await request(app)
        .get('/api/onboarding/status')
        .set('Authorization', `Bearer ${listenerToken}`);
      expect(statusAfterReinstall.status).toBe(200);
      expect(statusAfterReinstall.body.data.isOnboardingComplete).toBe(true);
      expect(statusAfterReinstall.body.data.completedRoles.USER).toBe(true);
      expect(statusAfterReinstall.body.data.checklistsByRole.USER.isActivated).toBe(true);
      expect(statusAfterReinstall.body.data.checklistsByRole.USER.progressPercent).toBe(100);

      // 3. User later adds DJ role -> USER role remains completed, while DJ role requires onboarding
      const addDjRes = await request(app)
        .post('/api/onboarding/roles')
        .set('Authorization', `Bearer ${listenerToken}`)
        .send({
          roles: ['USER', 'DJ'],
          primaryRole: 'DJ',
          stageName: 'DJ Salone Star',
        });
      expect(addDjRes.status).toBe(200);
      expect(addDjRes.body.data.completedRoles.USER).toBe(true);
      expect(addDjRes.body.data.completedRoles.DJ).toBe(false);
      expect(addDjRes.body.data.primaryRole).toBe('DJ');
    });
  });

  describe('Part 2: Intelligent Notification System', () => {
    it('delivers real-time notifications, separates In-App from Push preferences, and protects essential security alerts', async () => {
      const receivedRealtimeEvents: any[] = [];
      const unsubscribe = subscribeLocalRealtimeBus((evt) => {
        receivedRealtimeEvents.push(evt);
      });

      try {
        // User disables Push notifications for messages, keeping In-App enabled
        await request(app)
          .patch('/api/notifications/preferences')
          .set('Authorization', `Bearer ${listenerToken}`)
          .send({
            categories: {
              pushMessages: false,
              inAppMessages: true,
            },
            quietHoursStart: '22:00',
            quietHoursEnd: '07:30',
            notificationFrequencyLimit: 6,
          });

        // Creating a NEW_MESSAGE notification still creates the In-App notification & emits real-time SSE event!
        const notif = await createNotification({
          userId: 'user-listener-1',
          type: 'NEW_MESSAGE',
          title: 'New message from DJ Rampage',
          body: 'Hey! Thanks for supporting the new mix.',
          actionUrl: '/user/messages',
          entityId: 'msg-1',
          entityType: 'message',
        });

        expect(notif).toBeTruthy();
        expect(receivedRealtimeEvents.some((e) => e.event === 'notification:new')).toBe(true);

        // Essential SECURITY_ALERT cannot be suppressed even if user sets inAppSystem: false
        await request(app)
          .patch('/api/notifications/preferences')
          .set('Authorization', `Bearer ${listenerToken}`)
          .send({ categories: { inAppSystem: false } });

        const secNotif = await createNotification({
          userId: 'user-listener-1',
          type: 'SECURITY_ALERT',
          title: 'Password Changed',
          body: 'Your account password was recently updated.',
          actionUrl: '/user/settings',
        });
        expect(secNotif).toBeTruthy();

        // Fetch Notification Centre with category filtering & badge counts
        const listRes = await request(app)
          .get('/api/notifications?category=MESSAGE')
          .set('Authorization', `Bearer ${listenerToken}`);
        expect(listRes.status).toBe(200);
        expect(listRes.body.data.length).toBe(1);
        expect(listRes.body.data[0].category).toBe('MESSAGE');

        const badgesRes = await request(app)
          .get('/api/notifications/badges')
          .set('Authorization', `Bearer ${listenerToken}`);
        expect(badgesRes.status).toBe(200);
        expect(badgesRes.body.data.notifications).toBe(2);
        expect(badgesRes.body.data.messages).toBe(2);

        // Mark notification opened & read
        const openRes = await request(app)
          .post(`/api/notifications/${notif.id}/open`)
          .set('Authorization', `Bearer ${listenerToken}`);
        expect(openRes.status).toBe(200);

        // Dismiss single notification
        const delRes = await request(app)
          .delete(`/api/notifications/${notif.id}`)
          .set('Authorization', `Bearer ${listenerToken}`);
        expect(delRes.status).toBe(200);
      } finally {
        unsubscribe();
      }
    });

    it('provides privacy-safe Admin Onboarding & Notification Analytics', async () => {
      const notifAnalyticsRes = await request(app)
        .get('/api/admin/notification-intelligence/analytics?range=30d')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(notifAnalyticsRes.status).toBe(200);
      expect(notifAnalyticsRes.body.data.summary).toBeDefined();
      expect(notifAnalyticsRes.body.data.categoryPerformance).toBeInstanceOf(Array);

      const onbAnalyticsRes = await request(app)
        .get('/api/admin/notification-intelligence/onboarding-analytics?range=30d')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(onbAnalyticsRes.status).toBe(200);
      expect(onbAnalyticsRes.body.data.summary.totalRegistrations).toBeGreaterThanOrEqual(2);
      expect(onbAnalyticsRes.body.data.roleDistribution).toBeInstanceOf(Array);
    });
  });
});
