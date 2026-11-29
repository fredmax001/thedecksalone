/**
 * Red Team Security Assessment — Automated Regression Suite (RT-01 .. RT-18)
 *
 * Verifies that every vulnerability identified and remediated during the
 * Red Team Penetration Test is blocked and cannot regress.
 */
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-security-test-'));
fs.mkdirSync(path.join(uploadsDir, 'mixes'), { recursive: true });
fs.writeFileSync(path.join(uploadsDir, 'mixes', 'private.mp3'), 'secret-audio-bytes');
process.env.UPLOADS_DIR = uploadsDir;

const redisStore = new Map<string, any>();
jest.mock('../utils/redis', () => ({
  getCache: jest.fn((k: string) => Promise.resolve(redisStore.has(k) ? redisStore.get(k) : null)),
  setCache: jest.fn((k: string, v: any) => {
    redisStore.set(k, v);
    return Promise.resolve();
  }),
  clearCache: jest.fn((k: string) => {
    redisStore.delete(k);
    return Promise.resolve();
  }),
  withCache: jest.fn((_k: string, _t: number, fn: () => Promise<unknown>) => fn()),
}));

jest.mock('../utils/cache', () => ({
  withCache: jest.fn((_k: string, _t: number, fn: () => Promise<unknown>) => fn()),
  clearCache: jest.fn(),
}));

jest.mock('../utils/rateLimiter', () => {
  const actual = jest.requireActual('../utils/rateLimiter') as object;
  const pass = (_req: any, _res: any, next: any) => next();
  return {
    ...actual,
    authLimiter: pass,
    playLimiter: pass,
    downloadLimiter: pass,
    audioLimiter: pass,
    uploadLimiter: pass,
    purchaseLimiter: pass,
    conditionalSearchLimiter: pass,
  };
});

jest.mock('../utils/authSecurity', () => ({
  sanitizeString: (s: any) => s,
  sanitizeAuthPayload: (o: any) => o,
  checkAccountLockout: jest.fn(() => ({ isLocked: false, delayMs: 0 })),
  recordFailedAttempt: jest.fn(() => Promise.resolve()),
  recordSuccessfulLogin: jest.fn(),
  verifyAndMigratePassword: jest.fn(() => Promise.resolve(true)),
  hashPassword: jest.fn(() => Promise.resolve('hashed-pw')),
  BCRYPT_SALT_ROUNDS: 10,
}));

jest.mock('../utils/otp', () => ({
  sendOtp: jest.fn(),
  verifyOtp: jest.fn(() => Promise.resolve({ valid: true })),
}));

jest.mock('../utils/email', () => ({
  sendAccountDeletionEmail: jest.fn(() => Promise.resolve()),
  sendOtpEmail: jest.fn(() => Promise.resolve()),
  sendTicketApprovalEmail: jest.fn(() => Promise.resolve()),
  sendEmail: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock('../utils/prisma', () => ({
  ...(jest.requireActual('../utils/prisma') as object),
  prisma: {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    djProfile: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      count: jest.fn(),
    },
    mix: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    mixReup: {
      findMany: jest.fn(),
    },
    djSet: {
      findUnique: jest.fn(),
    },
    djSetItem: {
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    event: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    eventPhoto: {
      deleteMany: jest.fn(),
    },
    eventTicket: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    eventScanLog: {
      create: jest.fn(),
    },
    adCampaign: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    payoutRequest: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    djSupport: {
      create: jest.fn(),
    },
    officialPlaylistItem: {
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn(),
    },
    moderatorAuditLog: {
      create: jest.fn(),
    },
    systemErrorLog: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const prismaMock = () => require('../utils/prisma').prisma as any;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { signToken, verifyToken } = require('../utils/jwt');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { authMiddleware } = require('../middleware/auth');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { gatedUploadsAuth } = require('../utils/upload');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { generateTicketQrPayload } = require('../utils/ticketQr');

const activeUsers: Record<string, any> = {
  'owner-1': { id: 'owner-1', email: 'owner@example.com', role: 'DJ', status: 'ACTIVE', tokenVersion: 0 },
  'other-dj': { id: 'other-dj', email: 'other@example.com', role: 'DJ', status: 'ACTIVE', tokenVersion: 0 },
  'fan-1': { id: 'fan-1', email: 'fan@example.com', role: 'USER', status: 'ACTIVE', tokenVersion: 0 },
  'finance-1': { id: 'finance-1', email: 'fin@example.com', role: 'FINANCE_ADMIN', status: 'ACTIVE', tokenVersion: 0 },
  'verify-1': { id: 'verify-1', email: 'ver@example.com', role: 'VERIFICATION_ADMIN', status: 'ACTIVE', tokenVersion: 0 },
  'mod-1': { id: 'mod-1', email: 'mod@example.com', role: 'MODERATOR', status: 'ACTIVE', tokenVersion: 0 },
  'admin-1': { id: 'admin-1', email: 'admin@example.com', role: 'ADMIN', status: 'ACTIVE', tokenVersion: 0 },
};

const bearer = (id: string) => ({
  Authorization: `Bearer ${signToken({ id, email: activeUsers[id].email, role: activeUsers[id].role, tokenVersion: 0 })}`,
});

describe('Red Team Security Remediations (RT-01 .. RT-18)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    redisStore.clear();
    prismaMock().user.findUnique.mockImplementation(({ where }: any) => {
      if (where?.id && activeUsers[where.id]) {
        return Promise.resolve(activeUsers[where.id]);
      }
      return Promise.resolve(null);
    });
  });

  // -------------------------------------------------------------------------
  // RT-01: JWT Token Confusion via On-Site Staff Token
  // -------------------------------------------------------------------------
  describe('RT-01: On-site staff token cannot be used as a user/admin Bearer JWT', () => {
    let app: express.Application;

    beforeAll(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mixRoutes = require('../routes/mixes');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const eventTicketingRoutes = require('../routes/eventTicketing');
      app = express();
      app.use(express.json());
      app.get('/api/whoami', authMiddleware, (req: any, res: any) => res.json({ user: req.user }));
      app.use('/api/mixes', mixRoutes);
      app.use('/api/events/:id/ticketing', eventTicketingRoutes);
    });

    it('rejects an onsite_staff token on authMiddleware even if userId matches an ADMIN', async () => {
      const forgedStaffToken = signToken({
        role: 'onsite_staff',
        eventId: 'evt-1',
        staffUsername: 'door1',
        userId: 'admin-1',
      });

      const res = await request(app)
        .get('/api/whoami')
        .set('Authorization', `Bearer ${forgedStaffToken}`);

      expect(res.status).toBe(401);
    });

    it('rejects an onsite_staff token on GET /api/mixes/:id/audio?token=', async () => {
      prismaMock().mix.findUnique.mockResolvedValue({
        id: 'mix-priv',
        isPublic: false,
        isExclusive: false,
        audioUrl: '/uploads/mixes/private.mp3',
        dj: { id: 'dj-owner', userId: 'owner-1' },
      });

      const forgedStaffToken = signToken({
        role: 'onsite_staff',
        eventId: 'evt-1',
        userId: 'owner-1',
      });

      const res = await request(app).get(`/api/mixes/mix-priv/audio?token=${forgedStaffToken}`);
      expect(res.status).toBe(401);
    });

    it('rejects an onsite_staff token on gated /uploads/documents/', async () => {
      const forgedStaffToken = signToken({
        role: 'onsite_staff',
        eventId: 'evt-1',
        userId: 'admin-1',
      });
      const req: any = {
        path: '/documents/kyc.pdf',
        headers: { authorization: `Bearer ${forgedStaffToken}` },
        query: {},
      };
      const res: any = {
        statusCode: 0,
        status(c: number) { this.statusCode = c; return this; },
        json() { return this; },
        setHeader() { return this; },
      };
      let nextCalled = false;
      await gatedUploadsAuth(req, res, () => { nextCalled = true; });
      expect(res.statusCode).toBe(401);
      expect(nextCalled).toBe(false);
    });

    it('POST /onsite/auth never embeds the logged-in organizer userId into the staff token', async () => {
      const bcrypt = require('bcryptjs');
      const hashedPassword = await bcrypt.hash('doorpass123', 10);
      prismaMock().event.findUnique.mockResolvedValue({
        id: 'evt-1',
        title: 'Salone Fest',
        djId: 'dj-owner',
        isTicketed: true,
        onsiteUsername: 'door',
        onsitePassword: hashedPassword,
        ticketTypes: [],
      });

      const res = await request(app)
        .post('/api/events/evt-1/ticketing/onsite/auth')
        .set(bearer('owner-1'))
        .send({ username: 'door', password: 'doorpass123' });

      expect(res.status).toBe(200);
      const decoded = verifyToken(res.body.data.token);
      expect(decoded.role).toBe('onsite_staff');
      expect(decoded.userId).toBe('staff_evt-1');
      expect(decoded.id).toBeUndefined();
    });
  });

  // -------------------------------------------------------------------------
  // RT-02 & RT-10: DJ Mass Assignment (isPro) & Payout/Support Validation
  // -------------------------------------------------------------------------
  describe('RT-02 & RT-10: DJ isPro mass-assignment blocked & financial bounds enforced', () => {
    let app: express.Application;

    beforeAll(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const djRoutes = require('../routes/djs');
      app = express();
      app.use(express.json());
      app.use('/api/djs', djRoutes);
    });

    it('RT-02: PUT /api/djs/:id strips isPro: true from the update payload', async () => {
      prismaMock().djProfile.findUnique.mockResolvedValue({
        id: 'dj-owner',
        userId: 'owner-1',
        city: 'Freetown',
        community: null,
        isPro: false,
      });
      prismaMock().djProfile.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'dj-owner', ...data })
      );

      const res = await request(app)
        .put('/api/djs/dj-owner')
        .set(bearer('owner-1'))
        .send({ stageName: 'DJ Max', isPro: true });

      expect(res.status).toBe(200);
      const updateArg = prismaMock().djProfile.update.mock.calls[0][0].data;
      expect(updateArg.isPro).toBeUndefined();
    });

    it('RT-10: POST /api/djs/me/payout-requests rejects Infinity and duplicate PENDING requests', async () => {
      prismaMock().djProfile.findUnique.mockResolvedValue({
        id: 'dj-owner',
        stageName: 'DJ Max',
        payoutMethod: { type: 'mobile_money', number: '23277000000' },
      });

      const infRes = await request(app)
        .post('/api/djs/me/payout-requests')
        .set(bearer('owner-1'))
        .send({ amount: 'Infinity' });
      expect(infRes.status).toBe(400);

      prismaMock().payoutRequest.findFirst.mockResolvedValue({ id: 'pr-existing', status: 'PENDING' });
      const dupRes = await request(app)
        .post('/api/djs/me/payout-requests')
        .set(bearer('owner-1'))
        .send({ amount: 500 });
      expect(dupRes.status).toBe(409);
      expect(prismaMock().payoutRequest.create).not.toHaveBeenCalled();
    });

    it('RT-10: POST /api/djs/:id/support rejects Infinity and unsafe paymentProofUrl', async () => {
      prismaMock().djProfile.findUnique.mockResolvedValue({
        id: 'dj-owner',
        stageName: 'DJ Max',
        userId: 'owner-1',
      });

      const infRes = await request(app)
        .post('/api/djs/dj-owner/support')
        .set(bearer('fan-1'))
        .send({ amount: 'Infinity' });
      expect(infRes.status).toBe(400);

      const xssRes = await request(app)
        .post('/api/djs/dj-owner/support')
        .set(bearer('fan-1'))
        .send({ amount: 100, paymentProofUrl: 'javascript:alert(1)' });
      expect(xssRes.status).toBe(400);
      expect(prismaMock().djSupport.create).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // RT-03 & RT-09: Private Mix Download Gate & Promote Validation
  // -------------------------------------------------------------------------
  describe('RT-03 & RT-09: Private mix download blocked & promote durationDays validated', () => {
    let app: express.Application;

    const privateMix = {
      id: 'mix-private-1',
      title: 'Unreleased Dubplate',
      isPublic: false,
      isExclusive: false,
      allowPublicDownloads: true,
      audioUrl: '/uploads/mixes/private.mp3',
      dj: { id: 'dj-owner', userId: 'owner-1', stageName: 'DJ Max', subscriptionTier: 'pro' },
    };

    beforeAll(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mixRoutes = require('../routes/mixes');
      app = express();
      app.use(express.json());
      app.use('/api/mixes', mixRoutes);
    });

    it('RT-03: anonymous and non-owner users get 404 on POST /api/mixes/:id/download for a private mix', async () => {
      prismaMock().mix.findUnique.mockResolvedValue(privateMix);

      const anonRes = await request(app).post('/api/mixes/mix-private-1/download');
      expect(anonRes.status).toBe(404);

      const fanRes = await request(app)
        .post('/api/mixes/mix-private-1/download')
        .set(bearer('fan-1'));
      expect(fanRes.status).toBe(404);
    });

    it('RT-03: anonymous and non-owner users get 404 on GET /api/mixes/:id/download-file for a private mix', async () => {
      prismaMock().mix.findUnique.mockResolvedValue(privateMix);

      const anonRes = await request(app).get('/api/mixes/mix-private-1/download-file');
      expect(anonRes.status).toBe(404);

      const fanRes = await request(app)
        .get('/api/mixes/mix-private-1/download-file')
        .set(bearer('fan-1'));
      expect(fanRes.status).toBe(404);
    });

    it('RT-03: mix owner can still download their own private mix', async () => {
      prismaMock().mix.findUnique.mockResolvedValue(privateMix);
      prismaMock().mix.update.mockResolvedValue({ id: 'mix-private-1', downloads: 1, title: 'Unreleased Dubplate' });

      const ownerRes = await request(app)
        .post('/api/mixes/mix-private-1/download')
        .set(bearer('owner-1'));
      expect(ownerRes.status).toBe(200);
    });

    it('RT-09: POST /api/mixes/:id/promote rejects NaN, negative, and excessive durationDays', async () => {
      for (const badDays of ['NaN', 'abc', 0, -3, 1.5, 999]) {
        const res = await request(app)
          .post('/api/mixes/mix-private-1/promote')
          .set(bearer('owner-1'))
          .send({ durationDays: badDays });
        expect(res.status).toBe(400);
      }
      expect(prismaMock().$transaction).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // RT-04: DJ Sets & Re-ups Privacy + Cross-Set IDOR
  // -------------------------------------------------------------------------
  describe('RT-04: Private sets, private mix attachment, and cross-set reorder IDOR blocked', () => {
    let app: express.Application;

    beforeAll(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const setRoutes = require('../routes/sets');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const djRoutes = require('../routes/djs');
      app = express();
      app.use(express.json());
      app.use('/api/sets', setRoutes);
      app.use('/api/djs', djRoutes);
    });

    it('GET /api/sets/:id returns 404 for a private set when requested by non-owner', async () => {
      prismaMock().djSet.findUnique.mockResolvedValue({
        id: 'set-priv',
        isPublic: false,
        dj: { id: 'dj-owner', userId: 'owner-1', stageName: 'DJ Max' },
        items: [],
      });

      const anonRes = await request(app).get('/api/sets/set-priv');
      expect(anonRes.status).toBe(404);

      const ownerRes = await request(app).get('/api/sets/set-priv').set(bearer('owner-1'));
      expect(ownerRes.status).toBe(200);
    });

    it('POST /api/sets/:id/mixes blocks attaching another DJ\'s private mix (404)', async () => {
      prismaMock().djProfile.findUnique.mockResolvedValue({ id: 'dj-other', userId: 'other-dj' });
      prismaMock().djSet.findUnique.mockResolvedValue({ id: 'set-1', djId: 'dj-other', isPublic: true });
      prismaMock().mix.findUnique.mockResolvedValue({
        id: 'mix-victim-private',
        isPublic: false,
        djId: 'dj-owner',
      });

      const res = await request(app)
        .post('/api/sets/set-1/mixes')
        .set(bearer('other-dj'))
        .send({ mixId: 'mix-victim-private' });

      expect(res.status).toBe(404);
      expect(prismaMock().djSetItem.create).not.toHaveBeenCalled();
    });

    it('PUT /api/sets/:id/reorder scopes item updates to setId: req.params.id', async () => {
      prismaMock().djProfile.findUnique.mockResolvedValue({ id: 'dj-owner', userId: 'owner-1' });
      prismaMock().djSet.findUnique.mockResolvedValue({ id: 'set-owner', djId: 'dj-owner' });
      prismaMock().djSetItem.updateMany.mockResolvedValue({ count: 1 });
      prismaMock().$transaction.mockResolvedValue([{ count: 1 }]);

      const res = await request(app)
        .put('/api/sets/set-owner/reorder')
        .set(bearer('owner-1'))
        .send({ itemIds: ['item-foreign-1'] });

      expect(res.status).toBe(200);
      expect(prismaMock().djSetItem.updateMany).toHaveBeenCalledWith({
        where: { id: 'item-foreign-1', setId: 'set-owner' },
        data: { sortOrder: 0 },
      });
    });

    it('GET /api/djs/:id/reups filters public mixes and rewrites local audioUrl', async () => {
      prismaMock().mixReup.findMany.mockResolvedValue([
        {
          id: 'reup-1',
          djId: 'dj-owner',
          mix: { id: 'mix-1', title: 'Club Mix', isPublic: true, audioUrl: '/uploads/mixes/m1.mp3' },
        },
      ]);

      const res = await request(app).get('/api/djs/dj-owner/reups');
      expect(res.status).toBe(200);
      expect(prismaMock().mixReup.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { djId: 'dj-owner', mix: { isPublic: true } },
        })
      );
      expect(res.body.data[0].mix.audioUrl).toBe('/api/mixes/mix-1/audio');
    });
  });

  // -------------------------------------------------------------------------
  // RT-05 & RT-15: Public Home-Board Password Stripping & CTA URL Validation
  // -------------------------------------------------------------------------
  describe('RT-05 & RT-15: Campaigns home-board strips onsitePassword & validates ctaUrl', () => {
    let app: express.Application;

    beforeAll(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const campaignRoutes = require('../routes/campaigns');
      app = express();
      app.use(express.json());
      app.use('/api/campaigns', campaignRoutes);
    });

    it('RT-05: GET /api/campaigns/home-board strips onsitePassword from upcoming events', async () => {
      prismaMock().adCampaign.findMany.mockResolvedValue([]);
      prismaMock().event.findMany.mockResolvedValue([
        {
          id: 'evt-1',
          title: 'Freetown Beach Rave',
          onsiteUsername: 'doorstaff',
          onsitePassword: '$2a$12$secretStaffPasswordHashValue',
        },
      ]);
      prismaMock().djProfile.findMany.mockResolvedValue([]);
      prismaMock().mix.findMany.mockResolvedValue([]);

      const res = await request(app).get('/api/campaigns/home-board');
      expect(res.status).toBe(200);
      expect(res.body.data.events[0].onsitePassword).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('$2a$12$secretStaffPasswordHashValue');
    });

    it('RT-15: POST /api/campaigns rejects javascript: ctaUrl', async () => {
      const res = await request(app)
        .post('/api/campaigns')
        .set(bearer('owner-1'))
        .send({
          name: 'Evil Ad',
          targetType: 'profile',
          budget: 500,
          ctaUrl: 'javascript:alert(document.cookie)',
        });

      expect(res.status).toBe(400);
      expect(prismaMock().adCampaign.create).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // RT-06: Ticket QR Reissue Revokes Old Encrypted QR Code
  // -------------------------------------------------------------------------
  describe('RT-06: Reissuing a ticket QR code invalidates the previously issued QR payload', () => {
    let app: express.Application;

    beforeAll(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const eventTicketingRoutes = require('../routes/eventTicketing');
      app = express();
      app.use(express.json());
      app.use('/api/events/:id/ticketing', eventTicketingRoutes);
    });

    it('rejects scanning an old encrypted qrPayload after reissue-qr rotates it', async () => {
      const oldQr = generateTicketQrPayload('tkt-1', 'evt-1', 'fan-1', 'tt-1').payload;
      const newQr = generateTicketQrPayload('tkt-1', 'evt-1', 'fan-1', 'tt-1').payload;

      prismaMock().event.findUnique.mockResolvedValue({
        id: 'evt-1',
        title: 'Salone Fest',
        djId: 'dj-owner',
        ticketTypes: [],
      });
      prismaMock().djProfile.findUnique.mockResolvedValue({
        id: 'dj-owner',
        userId: 'owner-1',
        subscriptionTier: 'pro',
      });
      prismaMock().user.findUnique.mockResolvedValue({
        ...activeUsers['owner-1'],
        djProfile: { id: 'dj-owner', userId: 'owner-1', subscriptionTier: 'pro' },
      });
      prismaMock().eventTicket.findUnique.mockResolvedValue({
        id: 'tkt-1',
        eventId: 'evt-1',
        ticketNumber: 'DS-NEWNUM-111111',
        qrCode: 'DS-TICKET:tkt-1:DS-NEWNUM-111111',
        qrPayload: newQr,
        status: 'approved',
        user: { id: 'fan-1', name: 'Fan', username: 'fan1', email: 'fan@example.com' },
        ticketType: { name: 'VIP' },
      });

      const res = await request(app)
        .post('/api/events/evt-1/ticketing/scan')
        .set(bearer('owner-1'))
        .send({ qrPayload: oldQr });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('INVALID_TICKET');
      expect(prismaMock().eventTicket.updateMany).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // RT-07 & RT-11: Moderator Playlist IDOR & Admin Sub-Role Least Privilege
  // -------------------------------------------------------------------------
  describe('RT-07 & RT-11: Moderator playlist scoping & Admin sub-role restrictions', () => {
    let app: express.Application;

    beforeAll(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const moderatorRoutes = require('../routes/moderator');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const adminRoutes = require('../routes/admin');
      app = express();
      app.use(express.json());
      app.use('/api/moderator', authMiddleware, moderatorRoutes);
      app.use('/api/admin', authMiddleware, adminRoutes);
    });

    it('RT-07: DELETE /api/moderator/playlists/:id/items/:itemId scopes deleteMany by playlistId', async () => {
      prismaMock().officialPlaylistItem.deleteMany.mockResolvedValue({ count: 0 });

      const res = await request(app)
        .delete('/api/moderator/playlists/pl-1/items/foreign-item-99')
        .set(bearer('mod-1'));

      expect(res.status).toBe(404);
      expect(prismaMock().officialPlaylistItem.deleteMany).toHaveBeenCalledWith({
        where: { id: 'foreign-item-99', playlistId: 'pl-1' },
      });
    });

    it('RT-11: FINANCE_ADMIN and VERIFICATION_ADMIN get 403 on system-errors, mixes, rankings/recalculate, and birthdays', async () => {
      for (const subAdmin of ['finance-1', 'verify-1']) {
        const errRes = await request(app).get('/api/admin/system-errors').set(bearer(subAdmin));
        expect(errRes.status).toBe(403);

        const mixRes = await request(app).get('/api/admin/mixes').set(bearer(subAdmin));
        expect(mixRes.status).toBe(403);

        const rankRes = await request(app).post('/api/admin/rankings/recalculate').set(bearer(subAdmin));
        expect(rankRes.status).toBe(403);

        const bdayRes = await request(app).post('/api/admin/birthdays/trigger-cron').set(bearer(subAdmin));
        expect(bdayRes.status).toBe(403);
      }
      expect(prismaMock().systemErrorLog.findMany).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // RT-08 & RT-12: Banned User Login/OTP Blocked & Email Change OTP Brute-Force
  // -------------------------------------------------------------------------
  describe('RT-08 & RT-12: Banned user login/OTP blocked & email change OTP limited to 3 attempts', () => {
    let app: express.Application;

    beforeAll(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const authRoutes = require('../routes/auth');
      app = express();
      app.use(express.json());
      app.use('/api/auth', authRoutes);
    });

    it('RT-08: BANNED user cannot log in via POST /api/auth/login or POST /api/auth/phone/verify', async () => {
      const bannedUser = {
        id: 'banned-1',
        email: 'banned@example.com',
        password: 'hashed-password',
        phone: '+23277000999',
        role: 'USER',
        status: 'BANNED',
      };
      prismaMock().user.findFirst.mockResolvedValue(bannedUser);
      prismaMock().user.findUnique.mockResolvedValue(bannedUser);

      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'banned@example.com', password: 'Password123' });
      expect(loginRes.status).toBe(403);

      const phoneRes = await request(app)
        .post('/api/auth/phone/verify')
        .send({ phone: '+23277000999', code: '123456' });
      expect(phoneRes.status).toBe(403);
    });

    it('RT-12: POST /api/auth/confirm-email-change purges OTP after 3 wrong guesses', async () => {
      redisStore.set('email_change:fan-1', {
        newEmail: 'newfan@example.com',
        code: '654321',
        expiry: Date.now() + 60000,
      });

      for (let i = 1; i <= 2; i++) {
        const r = await request(app)
          .post('/api/auth/confirm-email-change')
          .set(bearer('fan-1'))
          .send({ code: '000000' });
        expect(r.status).toBe(400);
        expect(redisStore.has('email_change:fan-1')).toBe(true);
      }

      const third = await request(app)
        .post('/api/auth/confirm-email-change')
        .set(bearer('fan-1'))
        .send({ code: '000000' });
      expect(third.status).toBe(400);
      expect(third.body.error).toMatch(/too many failed attempts/i);
      expect(redisStore.has('email_change:fan-1')).toBe(false);

      // Even supplying the right code afterwards must fail because the OTP was purged
      const fourth = await request(app)
        .post('/api/auth/confirm-email-change')
        .set(bearer('fan-1'))
        .send({ code: '654321' });
      expect(fourth.status).toBe(400);
    });
  });

  // -------------------------------------------------------------------------
  // RT-14, RT-15, RT-16: Users Password Policy, Cover URL Validation, Account Deletion
  // -------------------------------------------------------------------------
  describe('RT-14, RT-15, RT-16: User password policy, coverImage XSS block, and international account deletion', () => {
    let app: express.Application;

    beforeAll(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const userRoutes = require('../routes/users');
      app = express();
      app.use(express.json());
      app.use('/api/users', userRoutes);
    });

    it('RT-14: PUT /api/users/password rejects weak 6-char passwords lacking upper/lower/digit', async () => {
      const res = await request(app)
        .put('/api/users/password')
        .set(bearer('fan-1'))
        .send({ currentPassword: 'OldPassword1', newPassword: 'weakpw' });

      expect(res.status).toBe(400);
      expect(prismaMock().user.update).not.toHaveBeenCalled();
    });

    it('RT-15: PUT /api/users/profile rejects javascript: coverImage', async () => {
      const res = await request(app)
        .put('/api/users/profile')
        .set(bearer('fan-1'))
        .send({ coverImage: 'javascript:alert(1)' });

      expect(res.status).toBe(400);
      expect(prismaMock().user.update).not.toHaveBeenCalled();
    });

    it('RT-16: DELETE /api/users/account succeeds for non-Sierra Leone users and increments tokenVersion', async () => {
      prismaMock().user.findUnique.mockImplementation(({ where, include }: any) => {
        if (where.id === 'fan-1') {
          if (include?.djProfile) {
            return Promise.resolve({
              id: 'fan-1',
              email: 'fan@example.com',
              location: 'London, United Kingdom',
              deletedAt: null,
              djProfile: null,
            });
          }
          return Promise.resolve(activeUsers['fan-1']);
        }
        return Promise.resolve(null);
      });

      const txUserUpdate = jest.fn().mockResolvedValue({});
      prismaMock().$transaction.mockImplementation(async (fn: any) =>
        fn({ user: { update: txUserUpdate }, djProfile: { update: jest.fn() } })
      );

      const res = await request(app)
        .delete('/api/users/account')
        .set(bearer('fan-1'));

      expect(res.status).toBe(200);
      expect(txUserUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'fan-1' },
          data: expect.objectContaining({
            status: 'SUSPENDED',
            deletedAt: expect.any(Date),
            tokenVersion: { increment: 1 },
          }),
        })
      );
    });
  });

  // -------------------------------------------------------------------------
  // RT-17 & RT-18: Infrastructure & Mobile Security Config Hardening
  // -------------------------------------------------------------------------
  describe('RT-17 & RT-18: Infrastructure & Android security configuration', () => {
    const repoRoot = path.resolve(__dirname, '../../..');

    it('RT-17: docker-compose.yml binds app, db, and redis ports to 127.0.0.1 and has no hardcoded fallback password', () => {
      const compose = fs.readFileSync(path.join(repoRoot, 'docker-compose.yml'), 'utf8');
      expect(compose).toContain('"127.0.0.1:5000:5000"');
      expect(compose).toContain('"127.0.0.1:5432:5432"');
      expect(compose).toContain('"127.0.0.1:6379:6379"');
      expect(compose).not.toContain('securepassword123');
    });

    it('RT-17: nginx.conf isolates /uploads/ and /api/ with ^~ so static regex never caches gated KYC files', () => {
      const nginx = fs.readFileSync(path.join(repoRoot, 'nginx.conf'), 'utf8');
      expect(nginx).toContain('location ^~ /uploads/');
      expect(nginx).toContain('location ^~ /api/');
    });

    it('RT-18: Android disables cleartext traffic in production and restricts user CAs to debug-overrides', () => {
      const manifest = fs.readFileSync(
        path.join(repoRoot, 'app/android/app/src/main/AndroidManifest.xml'),
        'utf8'
      );
      expect(manifest).toContain('android:usesCleartextTraffic="false"');

      const netConfig = fs.readFileSync(
        path.join(repoRoot, 'app/android/app/src/main/res/xml/network_security_config.xml'),
        'utf8'
      );
      expect(netConfig).toMatch(/<base-config\s+cleartextTrafficPermitted="false">/);
      expect(netConfig).toContain('<debug-overrides>');
    });
  });
});
