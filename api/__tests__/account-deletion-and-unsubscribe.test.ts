import fs from 'fs';
import path from 'path';
import express from 'express';
import request from 'supertest';

process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
process.env.SMTP_HOST = 'smtp.test.local';
process.env.SMTP_PORT = '465';
process.env.SMTP_USER = 'noreply@decksalone.com';
process.env.SMTP_PASS = 'test-smtp-pass';
process.env.EMAIL_FROM = 'Deck Salone <noreply@decksalone.com>';
process.env.FRONTEND_URL = 'https://decksalone.com';

const mockSendMail = jest.fn().mockResolvedValue({ messageId: 'msg-1' });

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({
    sendMail: mockSendMail,
  })),
}));

const mockPrisma: any = {
  user: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  djProfile: {
    update: jest.fn(),
  },
  mix: {
    updateMany: jest.fn(),
  },
  pushToken: {
    deleteMany: jest.fn(),
  },
  $transaction: jest.fn(),
};

jest.mock('../utils/prisma', () => ({
  prisma: mockPrisma,
  DJ_PUBLIC_SELECT: {},
}));

const mockInvalidateUserAuthCache = jest.fn().mockResolvedValue(undefined);
jest.mock('../middleware/auth', () => ({
  authMiddleware: (req: any, _res: any, next: any) => {
    req.user = { id: req.headers['x-test-user-id'] || 'user-1', role: 'USER', status: 'ACTIVE' };
    next();
  },
  invalidateUserAuthCache: mockInvalidateUserAuthCache,
}));

jest.mock('../utils/rateLimiter', () => ({
  searchLimiter: (_req: any, _res: any, next: any) => next(),
  purchaseLimiter: (_req: any, _res: any, next: any) => next(),
  uploadLimiter: (_req: any, _res: any, next: any) => next(),
}));

import {
  createUnsubscribeToken,
  verifyUnsubscribeToken,
  maskEmail,
  ALL_EMAIL_PREF_KEYS,
} from '../utils/emailUnsubscribe';
import { sendEmail, sendAccountDeletionEmail } from '../utils/email';

const usersRouter = require('../routes/users');

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use('/api/users', usersRouter);
  return app;
}

describe('Account Deletion & Email Unsubscribe', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSendMail.mockResolvedValue({ messageId: 'msg-1' });
  });

  describe('DELETE /api/users/account', () => {
    it('writes a valid UserStatus enum value from schema.prisma and cleans up DJ profile, mixes, and push tokens', async () => {
      const schemaText = fs.readFileSync(
        path.resolve(__dirname, '../prisma/schema.prisma'),
        'utf8'
      );
      const enumMatch = schemaText.match(/enum UserStatus\s*\{([^}]+)\}/);
      expect(enumMatch).toBeTruthy();
      const validStatuses = enumMatch![1]
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('//'));

      const txUserUpdate = jest.fn().mockResolvedValue({});
      const txDjUpdate = jest.fn().mockResolvedValue({});
      const txMixUpdateMany = jest.fn().mockResolvedValue({ count: 3 });
      const txPushDeleteMany = jest.fn().mockResolvedValue({ count: 2 });

      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'cm1234567890abcdefghijklm',
        email: 'djtest@gmail.com',
        name: 'DJ Test',
        username: 'djtest',
        deletedAt: null,
        djProfile: { id: 'dj-profile-1' },
      });

      mockPrisma.$transaction.mockImplementation(async (fn: any) =>
        fn({
          user: { update: txUserUpdate },
          djProfile: { update: txDjUpdate },
          mix: { updateMany: txMixUpdateMany },
          pushToken: { deleteMany: txPushDeleteMany },
        })
      );

      const app = createTestApp();
      const res = await request(app)
        .delete('/api/users/account')
        .set('x-test-user-id', 'cm1234567890abcdefghijklm');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.scheduled).toBe(true);
      expect(res.body.message).not.toMatch(/reactivate/i);

      const userUpdateArg = txUserUpdate.mock.calls[0][0];
      expect(validStatuses).toContain(userUpdateArg.data.status);
      expect(userUpdateArg.data.status).toBe('SUSPENDED');
      expect(userUpdateArg.data.username.length).toBeLessThanOrEqual(30);
      expect(userUpdateArg.data.email).toBe('deleted.cm1234567890abcdefghijklm@decksalone.anon');
      expect(userUpdateArg.data.password).toBeNull();
      expect(userUpdateArg.data.googleId).toBeNull();
      expect(userUpdateArg.data.subscriptionExpiresAt).toBeNull();
      expect(userUpdateArg.data.tokenVersion).toEqual({ increment: 1 });
      expect(userUpdateArg.data.notificationPreferences).toEqual({
        emailUnsubscribedAll: true,
        emailMarketing: false,
      });

      expect(txPushDeleteMany).toHaveBeenCalledWith({
        where: { userId: 'cm1234567890abcdefghijklm' },
      });
      expect(txDjUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'dj-profile-1' },
          data: expect.objectContaining({
            isPublic: false,
            stageName: 'Deleted DJ',
            fullName: 'Deleted DJ',
            coverBanner: null,
            whatsappNumber: null,
          }),
        })
      );
      expect(txMixUpdateMany).toHaveBeenCalledWith({
        where: { djId: 'dj-profile-1' },
        data: { isPublic: false },
      });
      expect(mockInvalidateUserAuthCache).toHaveBeenCalledWith('cm1234567890abcdefghijklm');
    });

    it('sends accurate account deletion email without a bogus reactivate login link', async () => {
      const result = await sendAccountDeletionEmail({
        to: 'listener@gmail.com',
        username: 'Listener',
        deletionDate: new Date('2027-01-01T00:00:00Z'),
      });
      expect(result.success).toBe(true);
      expect(mockSendMail).toHaveBeenCalledTimes(1);
      const sent = mockSendMail.mock.calls[0][0];
      expect(sent.text).not.toMatch(/log back in/i);
      expect(sent.html).not.toMatch(/Log In to Cancel Deletion/i);
      // Transactional deletion confirmation should NOT have List-Unsubscribe header
      expect(sent.headers).toBeUndefined();
    });
  });

  describe('Email Unsubscribe tokens, headers, suppression, and endpoints', () => {
    it('signs and verifies unsubscribe tokens and rejects tampered tokens', () => {
      const token = createUnsubscribeToken({
        email: 'Fan.User@Gmail.com',
        userId: 'user-42',
        category: 'marketing',
      });
      const verified = verifyUnsubscribeToken(token);
      expect(verified).toEqual({
        email: 'fan.user@gmail.com',
        userId: 'user-42',
        category: 'marketing',
      });
      expect(verifyUnsubscribeToken(`${token}tampered`)).toBeNull();
      expect(verifyUnsubscribeToken('not-a-valid-token')).toBeNull();
      expect(maskEmail('fan.user@gmail.com')).toBe('f***r@gmail.com');
    });

    it('injects List-Unsubscribe headers and clickable footer into non-transactional emails', async () => {
      mockPrisma.user.findFirst.mockResolvedValue({
        id: 'user-10',
        status: 'ACTIVE',
        deletedAt: null,
        notificationPreferences: { emailMarketing: true, emailUnsubscribedAll: false },
      });

      const res = await sendEmail({
        to: 'fan@gmail.com',
        subject: 'New Mixes This Week',
        text: 'Check out the latest mixes.',
        html: '<html><body><p>Check out the latest mixes.</p></body></html>',
        category: 'marketing',
      });

      expect(res.success).toBe(true);
      expect(mockSendMail).toHaveBeenCalledTimes(1);
      const sent = mockSendMail.mock.calls[0][0];
      expect(sent.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      expect(sent.headers['List-Unsubscribe']).toContain('https://decksalone.com/api/users/unsubscribe?token=');
      expect(sent.headers['List-Unsubscribe']).toContain('https://decksalone.com/unsubscribe?token=');
      expect(sent.text).toContain('https://decksalone.com/unsubscribe?token=');
      expect(sent.html).toContain('https://decksalone.com/unsubscribe?token=');
      expect(sent.html).toContain('>Unsubscribe</a>');
    });

    it('suppresses non-transactional emails for unsubscribed recipients while still delivering transactional emails', async () => {
      mockPrisma.user.findFirst.mockResolvedValue({
        id: 'user-11',
        status: 'ACTIVE',
        deletedAt: null,
        notificationPreferences: { emailUnsubscribedAll: true, emailMarketing: false },
      });

      const blocked = await sendEmail({
        to: 'optedout@gmail.com',
        subject: 'Promo Blast',
        text: 'Big promo!',
        category: 'marketing',
      });

      expect(blocked.success).toBe(false);
      expect(blocked.suppressed).toBe(true);
      expect(mockSendMail).not.toHaveBeenCalled();

      const allowed = await sendEmail({
        to: 'optedout@gmail.com',
        subject: 'Your Verification Code',
        text: 'Code: 123456',
        transactional: true,
      });

      expect(allowed.success).toBe(true);
      expect(mockSendMail).toHaveBeenCalledTimes(1);
      expect(mockSendMail.mock.calls[0][0].headers).toBeUndefined();
    });

    it('supports GET status check, POST one-click unsubscribe (RFC 8058 & JSON), and POST resubscribe', async () => {
      const token = createUnsubscribeToken({
        email: 'listener@gmail.com',
        userId: 'user-99',
        category: 'all',
      });

      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-99',
        email: 'listener@gmail.com',
        notificationPreferences: { emailBookings: true, emailMarketing: true },
      });
      mockPrisma.user.update.mockResolvedValue({});

      const app = createTestApp();

      // 1. Safe GET check does not mutate DB
      const getRes = await request(app).get(`/api/users/unsubscribe?token=${encodeURIComponent(token)}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.emailMasked).toBe('l***r@gmail.com');
      expect(getRes.body.data.unsubscribedAll).toBe(false);
      expect(mockPrisma.user.update).not.toHaveBeenCalled();

      // 2. RFC 8058 One-Click POST (query token + form-urlencoded body)
      const postRes = await request(app)
        .post(`/api/users/unsubscribe?token=${encodeURIComponent(token)}`)
        .type('form')
        .send({ 'List-Unsubscribe': 'One-Click' });

      expect(postRes.status).toBe(200);
      expect(postRes.body.data.unsubscribed).toBe(true);
      expect(mockPrisma.user.update).toHaveBeenCalledTimes(1);
      const updatedPrefs = mockPrisma.user.update.mock.calls[0][0].data.notificationPreferences;
      expect(updatedPrefs.emailUnsubscribedAll).toBe(true);
      for (const key of ALL_EMAIL_PREF_KEYS) {
        expect(updatedPrefs[key]).toBe(false);
      }

      // 3. Resubscribe with the same signed token
      const resubRes = await request(app)
        .post('/api/users/resubscribe')
        .send({ token });

      expect(resubRes.status).toBe(200);
      expect(resubRes.body.data.unsubscribed).toBe(false);
      const resubPrefs = mockPrisma.user.update.mock.calls[1][0].data.notificationPreferences;
      expect(resubPrefs.emailUnsubscribedAll).toBe(false);
      expect(resubPrefs.emailBookings).toBe(true);

      // 4. Reject invalid token
      const badRes = await request(app).post('/api/users/unsubscribe').send({ token: 'bad.token' });
      expect(badRes.status).toBe(400);
    });

    it('clears emailUnsubscribedAll when user re-enables an email preference via PUT /api/users/settings', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        notificationPreferences: { emailUnsubscribedAll: true, emailBookings: false },
        privacyPreferences: {},
        djProfile: null,
      });
      mockPrisma.user.update.mockResolvedValue({});

      const app = createTestApp();
      const res = await request(app)
        .put('/api/users/settings')
        .set('x-test-user-id', 'user-1')
        .send({ notifications: { emailBookings: true } });

      expect(res.status).toBe(200);
      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-1' },
          data: expect.objectContaining({
            notificationPreferences: expect.objectContaining({
              emailBookings: true,
              emailUnsubscribedAll: false,
            }),
          }),
        })
      );
    });
  });
});
