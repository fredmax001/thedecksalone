const express = require('express');
const axios = require('axios');
const { checkAccountLockout, recordFailedAttempt, recordSuccessfulLogin, verifyAndMigratePassword, hashPassword } = require('../utils/authSecurity');
const crypto = require('crypto');
const { z } = require('zod');
const passport = require('passport');
const { prisma } = require('../utils/prisma');
const { signToken } = require('../utils/jwt');
const { authMiddleware, invalidateUserAuthCache } = require('../middleware/auth');
const { sendOtp, verifyOtp } = require('../utils/otp');
const { formatPhoneNumber } = require('../utils/sms');
const { getPlatformConfig } = require('../utils/platformConfig');
const { authLimiter, loginRateLimiter, getClientIp } = require('../utils/rateLimiter');
const { verifyTurnstile } = require('../middleware/turnstile');
const { sendEmail, isEmailConfigured, sendWelcomeEmail, sendOtpEmail, sendPasswordResetEmail, isDeliverableEmailAddress } = require('../utils/email');
const { getFrontendUrl } = require('../utils/url');
const { getCache, setCache, clearCache } = require('../utils/redis');
const { RESERVED_USERNAMES, isValidUsername, generateUsername } = require('../utils/username');
const { isAfricanCountry } = require('../utils/africanCountries');
const { calculateTrialStatus, grantSignupTrialIfEligible } = require('../utils/trial');
const { computeOnboardingStatus, normalizeUserRoles } = require('../utils/onboarding');
const { calculateProfileCompletion } = require('../utils/profileCompletion');
const { trackEvent } = require('../services/trackingService');
const { asyncHandler } = require('../middleware/asyncHandler');
const { ok, fail } = require('../utils/response');

const router = express.Router();

const GENDER_VALUES = ['MALE', 'FEMALE', 'NON_BINARY', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;
const optionalGenderSchema = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.enum(GENDER_VALUES).optional()
);

const registerSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Password must contain at least one uppercase letter, one lowercase letter, and one number',
  }),
  username: z.string().optional(),
  name: z.string().max(200).optional(),
  phone: z.string().optional(),
  country: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  role: z.enum(['USER', 'DJ', 'EVENT_ORGANIZER']).optional(),
  gender: optionalGenderSchema,
  organizationName: z.string().max(150).optional(),
  bio: z.string().max(2000).optional(),
  eventTypes: z.array(z.string()).max(10).optional(),
  website: z.string().max(500).optional().nullable().or(z.literal('')),
  whatsappNumber: z.string().max(30).optional().nullable().or(z.literal('')),
  turnstileToken: z.string().optional(),
});

const loginSchema = z
  .object({
    email: z.string().trim().optional(),
    username: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    identifier: z.string().trim().optional(),
    password: z.string().min(1, 'Password is required'),
  })
  .refine(
    (data) => Boolean((data.email && data.email.length > 0) || (data.username && data.username.length > 0) || (data.phone && data.phone.length > 0) || (data.identifier && data.identifier.length > 0)),
    { message: 'Email, username, or phone is required' }
  );

const phoneSchema = z.object({
  phone: z.string().trim().min(8).max(20),
  channel: z.enum(['whatsapp', 'sms', 'sent']).optional(),
  intent: z.enum(['register', 'login']).optional(),
});

const phoneVerifySchema = z.object({
  phone: z.string().trim().min(8).max(20),
  code: z.string().trim().length(6),
  intent: z.enum(['register', 'login']).optional(),
  name: z.string().max(200).optional(),
  username: z.string().optional(),
  password: z.string().min(8).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Password must contain at least one uppercase letter, one lowercase letter, and one number',
  }).optional(),
  country: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  community: z.string().max(100).nullable().optional(),
  gender: z.enum(GENDER_VALUES).optional(),
  role: z.enum(['USER', 'DJ', 'EVENT_ORGANIZER']).optional(),
  stageName: z.string().max(100).optional(),
  organizationName: z.string().max(150).optional(),
  genres: z.array(z.string()).max(5).optional(),
  eventTypes: z.array(z.string()).max(10).optional(),
  startYear: z.number().int().min(1980).max(2099).optional(),
  bio: z.string().max(2000).optional(),
  website: z.string().max(500).optional().nullable().or(z.literal('')),
  whatsappNumber: z.string().max(30).optional().nullable().or(z.literal('')),
});

const emailOtpSchema = z.object({
  email: z.string().trim().email(),
});

const emailOtpVerifySchema = z.object({
  email: z.string().trim().email(),
  code: z.string().trim().length(6),
});

const passwordResetSchema = z.object({
  email: z.string().trim().email(),
});

const passwordResetConfirmSchema = z.object({
  token: z.string().trim(),
  newPassword: z.string().min(8).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Password must contain at least one uppercase letter, one lowercase letter, and one number',
  }),
});

// GET /api/auth/platform-config - Public platform registration & feature flags
router.get('/platform-config', asyncHandler(async (_req, res) => {
  const config = await getPlatformConfig();
  return ok(res, config);
}));

// POST /api/auth/register
router.post('/register', authLimiter, verifyTurnstile, asyncHandler(async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid input', { details: parsed.error.flatten() });
  }

  let {
    email,
    password,
    phone,
    role,
    gender,
    country,
    city,
    name,
    organizationName,
    bio,
    eventTypes,
    website,
    whatsappNumber,
  } = parsed.data;
  let { username } = parsed.data;

  email = email.toLowerCase();

  // Check if Event Organizer role is enabled when requested
  if (role === 'EVENT_ORGANIZER') {
    const platformConfig = await getPlatformConfig();
    if (!platformConfig.eventOrganizerEnabled) {
      return fail(res, 403, 'Event Organizer registration is currently disabled by the administrator.');
    }
  }

  const emailCheck = await isDeliverableEmailAddress(email);
  if (!emailCheck.deliverable) {
    return fail(res, 400, 'Please enter a valid, active email address.');
  }

  // Platform is open to African countries only
  if (country && !isAfricanCountry(country)) {
    return fail(res, 400, 'Deck Salone is currently available in Africa only.');
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return fail(res, 409, 'Email already registered');
  }

  const normalizedPhone = phone ? (formatPhoneNumber(phone) || phone.trim()) : null;
  if (normalizedPhone) {
    const existingPhone = await prisma.user.findFirst({
      where: { OR: [{ phone: normalizedPhone }, { phone: phone.trim() }] },
    });
    if (existingPhone) {
      return fail(res, 409, 'Phone number already registered');
    }
  }

  if (username) {
    username = username.toLowerCase();
    if (!isValidUsername(username)) {
      return fail(res, 400, 'Invalid or reserved username');
    }
    const existingUsername = await prisma.user.findUnique({ where: { username } });
    if (existingUsername) {
      return fail(res, 409, 'Username already taken');
    }
  } else {
    username = await generateUsername(email);
  }

  const hashedPassword = await hashPassword(password);
  const userRole =
    role === 'DJ'
      ? 'DJ'
      : role === 'EVENT_ORGANIZER'
      ? 'EVENT_ORGANIZER'
      : 'USER';

  const displayName = (name || organizationName || '').trim() || null;
  const initialRoles = userRole === 'USER' ? ['USER'] : ['USER', userRole];
  const regTimestamp = new Date();

  const user = await prisma.user.create({
    data: {
      email,
      username,
      name: displayName,
      password: hashedPassword,
      phone: normalizedPhone,
      role: userRole,
      roles: initialRoles,
      gender: gender || undefined,
      location: country || null,
      bio: bio || null,
      onboardingStartedAt: regTimestamp,
      onboardingState: {
        roleSelectedAt: regTimestamp.toISOString(),
        selectedRoles: initialRoles,
        activeOnboardingRole: userRole,
      },
    },
    select: { id: true, email: true, username: true, name: true, role: true, roles: true, gender: true, createdAt: true },
  });

  let djProfile = null;
  if (userRole === 'EVENT_ORGANIZER') {
    const orgBrandName = (organizationName || name || username).trim();
    const orgContactName = (name || organizationName || username).trim();
    djProfile = await prisma.djProfile.create({
      data: {
        userId: user.id,
        stageName: orgBrandName,
        fullName: orgContactName,
        country: country || 'Sierra Leone',
        city: city || 'Freetown',
        bio: bio || null,
        eventTypes: Array.isArray(eventTypes) ? eventTypes : [],
        whatsappNumber: (whatsappNumber || normalizedPhone || '').trim() || null,
        website: (website || '').trim() || null,
        isPublic: false, // Event Organizers do not appear in the public DJ directory
        canReceivePayments: true,
        canViewAnalytics: true,
      },
    }).catch((err: any) => {
      console.error('[Auth] Failed to create Event Organizer profile:', err);
      return null;
    });
  }

  // Grant automatic 1-calendar-month free trial to newly registered eligible Listeners & Event Organizers.
  // DJ accounts are explicitly skipped so their existing 14-day DJ trial stays untouched.
  if (userRole === 'USER' || userRole === 'EVENT_ORGANIZER') {
    await grantSignupTrialIfEligible(user.id, userRole);
  }

  // Send welcome email and in-app notification asynchronously — don't block the response
  sendWelcomeEmail({ to: user.email, username: user.username, role: user.role }).catch((err) => {
    console.error('[Auth] Failed to send welcome email:', err);
  });
  prisma.notification.create({
    data: {
      userId: user.id,
      type: 'SYSTEM',
      title: 'Welcome to Deck Salone!',
      body:
        userRole === 'EVENT_ORGANIZER'
          ? 'Your Event Organizer Studio is ready. Create events, sell tickets, and book DJs.'
          : 'Your account has been created. Explore mixes, follow DJs, and book events.',
    },
  }).catch((err) => {
    console.error('[Auth] Failed to create welcome notification:', err);
  });

  const token = signToken({ id: user.id, email: user.email, role: user.role, tokenVersion: (user as any).tokenVersion ?? 0 });
  trackEvent({
    userId: user.id,
    eventType: 'user_onboarding_started',
    entityType: 'ONBOARDING',
    metadata: { role: user.role, method: 'email' },
  }).catch(() => {});
  trackEvent({
    userId: user.id,
    eventType: 'user_role_selected',
    entityType: 'ONBOARDING',
    metadata: { role: user.role, roles: user.role === 'USER' ? ['USER'] : ['USER', user.role] },
  }).catch(() => {});
  return res.status(201).json({
    success: true,
    data: {
      user: djProfile ? { ...user, djProfile } : user,
      token,
    },
  });
}));

// GET /api/auth/login - Gracefully handle browser navigation or invalid GET calls
router.get('/login', (req, res) => {
  if (req.accepts('html')) {
    return res.redirect(302, '/login');
  }
  return res.status(405).json({
    success: false,
    error: 'Method Not Allowed. Use POST /api/auth/login with { email, password } to authenticate.',
    allowedMethods: ['POST'],
  });
});

// POST /api/auth/login
router.post('/login', loginRateLimiter, asyncHandler(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid input');
  }

  // Normalize identifier: strip zero-width spaces, BOM, fullwidth CJK symbols, and trim
  const rawIdentifier = (
    parsed.data.email ||
    parsed.data.username ||
    parsed.data.phone ||
    parsed.data.identifier ||
    ''
  )
    .toString()
    .replace(/[\u200B-\u200F\uFEFF\u00AD\u2060\u200E\u200F]/g, '')
    .normalize('NFKC')
    .trim();
  const { password } = parsed.data;
  const identifier = rawIdentifier.toLowerCase();
  // INFRA-16: use the rightmost-trusted XFF entry — req.ip is the spoofable
  // leftmost XFF entry when trusting proxies, which defeats the lockout.
  const clientIp = getClientIp(req);

  // Check account lockout / progressive delay
  const { isLocked, delayMs } = checkAccountLockout(identifier, clientIp);
  if (isLocked) {
    return fail(res, 429, 'Account temporarily locked due to too many failed attempts. Try again in 15 minutes.');
  }
  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  const cleanPhone = rawIdentifier.replace(/[\s\-\(\)\.\/\+]/g, '');
  const digitsOnly = cleanPhone.replace(/^0+/, '');
  const withPlus = `+${cleanPhone}`;
  const formattedPhone = cleanPhone.length >= 7 ? formatPhoneNumber(cleanPhone) : '';
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: { equals: identifier, mode: 'insensitive' } },
        { username: { equals: identifier, mode: 'insensitive' } },
        { username: { equals: `${identifier}_`, mode: 'insensitive' } },
        { djProfile: { stageName: { equals: rawIdentifier, mode: 'insensitive' } } },
        ...(cleanPhone.length >= 7
          ? [
              { phone: rawIdentifier },
              { phone: cleanPhone },
              { phone: withPlus },
              { phone: { endsWith: cleanPhone } },
              ...(digitsOnly.length >= 6 ? [{ phone: { endsWith: digitsOnly } }] : []),
              ...(formattedPhone ? [{ phone: formattedPhone }] : []),
            ]
          : []),
      ],
    },
    include: {
      djProfile: true,
    },
  });

  if (!user || !user.password) {
    await recordFailedAttempt(identifier, clientIp);
    return fail(res, 401, 'Invalid credentials');
  }

  const valid = await verifyAndMigratePassword(password, user);
  if (!valid) {
    await recordFailedAttempt(user.email || identifier, clientIp);
    return fail(res, 401, 'Invalid credentials');
  }

  if (user.status && user.status !== 'ACTIVE') {
    return fail(res, 403, 'Account suspended. Contact support.');
  }

  recordSuccessfulLogin(user.email || identifier, clientIp);

  const token = signToken({ id: user.id, email: user.email, role: user.role, tokenVersion: user.tokenVersion ?? 0 });
  return ok(res, {
      user: { id: user.id, email: user.email, username: user.username, role: user.role },
      token,
    });
}));

// POST /api/auth/phone/send-otp - Send OTP to phone via Sent.dm (WhatsApp / SMS)
router.post('/phone/send-otp', authLimiter, asyncHandler(async (req, res) => {
  const parsed = phoneSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid phone number');
  }

  const { phone, channel, intent } = parsed.data;
  const normalizedPhone = formatPhoneNumber(phone) || phone.trim();

  if (intent === 'register') {
    const platformConfig = await getPlatformConfig();
    if (!platformConfig.phoneOtpSignupEnabled) {
      return fail(res, 403, 'Mobile OTP sign-up is currently disabled.');
    }
    const existing = await prisma.user.findFirst({
      where: { OR: [{ phone: normalizedPhone }, { phone: phone.trim() }] },
      select: { id: true },
    });
    if (existing) {
      return fail(res, 409, 'Phone number is already registered. Please sign in instead.');
    }
  } else if (intent === 'login') {
    const existing = await prisma.user.findFirst({
      where: { OR: [{ phone: normalizedPhone }, { phone: phone.trim() }] },
      select: { id: true },
    });
    if (!existing) {
      return fail(res, 404, 'No account found with this phone number. Please sign up first.');
    }
  }

  const result = await sendOtp(normalizedPhone, { channel });

  return ok(res, {
    phone: result.phone,
    sent: result.sent,
    ...(result.devCode && { devCode: result.devCode }), // Only in development
  });
}));

// POST /api/auth/phone/verify - Verify OTP and login/register (supports full mobile sign-up without email)
router.post('/phone/verify', authLimiter, asyncHandler(async (req, res) => {
  const parsed = phoneVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid input', { details: parsed.error.flatten() });
  }

  const {
    phone,
    code,
    intent,
    name,
    username: requestedUsername,
    password,
    country,
    city,
    community,
    gender,
    role,
    stageName,
    organizationName,
    genres,
    eventTypes,
    startYear,
    bio,
    website,
    whatsappNumber,
  } = parsed.data;

  const normalizedPhone = formatPhoneNumber(phone) || phone.trim();
  const otpResult = await verifyOtp(normalizedPhone, code);

  if (!otpResult.valid) {
    return fail(res, 400, otpResult.error);
  }

  // Look up existing user by normalized or raw phone
  let user: any = prisma.user?.findFirst
    ? await prisma.user.findFirst({
        where: { OR: [{ phone: normalizedPhone }, { phone: phone.trim() }] },
        include: { djProfile: true },
      })
    : await prisma.user.findUnique({ where: { phone: normalizedPhone } });

  let isNewUser = false;

  if (!user) {
    if (intent === 'login') {
      return fail(res, 404, 'No account found with this phone number. Please sign up first.');
    }

    const platformConfig = await getPlatformConfig();
    if (!platformConfig.phoneOtpSignupEnabled) {
      return fail(res, 403, 'Mobile OTP sign-up is currently disabled.');
    }

    if (role === 'EVENT_ORGANIZER' && !platformConfig.eventOrganizerEnabled) {
      return fail(res, 403, 'Event Organizer registration is currently disabled by the administrator.');
    }

    if (country && !isAfricanCountry(country)) {
      return fail(res, 400, 'Deck Salone is currently available in Africa only.');
    }

    const userRole =
      role === 'DJ'
        ? 'DJ'
        : role === 'EVENT_ORGANIZER'
        ? 'EVENT_ORGANIZER'
        : 'USER';

    if (userRole === 'DJ' && !stageName?.trim()) {
      return fail(res, 400, 'DJ Stage Name is required for DJ accounts.');
    }

    const digits = normalizedPhone.replace(/\D/g, '') || String(Date.now());
    const syntheticEmail = `phone_${digits}_${Date.now().toString(36)}@phone.decksalone.com`;

    let finalUsername = requestedUsername ? requestedUsername.toLowerCase().trim() : '';
    if (finalUsername) {
      if (!isValidUsername(finalUsername)) {
        return fail(res, 400, 'Invalid or reserved username');
      }
      const existingUsername = await prisma.user.findUnique({ where: { username: finalUsername } });
      if (existingUsername) {
        return fail(res, 409, 'Username already taken');
      }
    } else {
      const baseSeed = stageName || organizationName || name || `user${digits.slice(-6)}`;
      finalUsername = await generateUsername(`${baseSeed}@decksalone.com`);
    }

    const hashedPassword = password
      ? await hashPassword(password)
      : await hashPassword(`OtpAuth!${crypto.randomBytes(12).toString('hex')}9aA`);

    const displayName = (name || stageName || organizationName || '').trim() || null;

    user = await prisma.user.create({
      data: {
        email: syntheticEmail,
        username: finalUsername,
        name: displayName,
        password: hashedPassword,
        phone: normalizedPhone,
        phoneVerified: true,
        emailVerified: true,
        role: userRole,
        gender: gender || undefined,
        location: country || 'Sierra Leone',
        bio: bio || null,
      },
    });

    if (userRole === 'DJ') {
      const djProfile = await prisma.djProfile.create({
        data: {
          userId: user.id,
          stageName: (stageName || displayName || finalUsername).trim(),
          fullName: (name || stageName || finalUsername).trim(),
          country: country || 'Sierra Leone',
          city: city || 'Freetown',
          community: community || null,
          genres: Array.isArray(genres) && genres.length > 0 ? genres : ['Afrobeats'],
          startYear: startYear || new Date().getFullYear(),
          bio: bio || null,
          whatsappNumber: (whatsappNumber || normalizedPhone).trim(),
          isPublic: true,
        },
      }).catch((err: any) => {
        console.error('[Auth] Failed to create DJ profile during phone signup:', err);
        return null;
      });
      user.djProfile = djProfile;
    } else if (userRole === 'EVENT_ORGANIZER') {
      const orgBrand = (organizationName || stageName || name || finalUsername).trim();
      const orgContact = (name || organizationName || finalUsername).trim();
      const djProfile = await prisma.djProfile.create({
        data: {
          userId: user.id,
          stageName: orgBrand,
          fullName: orgContact,
          country: country || 'Sierra Leone',
          city: city || 'Freetown',
          bio: bio || null,
          eventTypes: Array.isArray(eventTypes) ? eventTypes : [],
          whatsappNumber: (whatsappNumber || normalizedPhone).trim(),
          website: (website || '').trim() || null,
          isPublic: false,
          canReceivePayments: true,
          canViewAnalytics: true,
        },
      }).catch((err: any) => {
        console.error('[Auth] Failed to create Event Organizer profile during phone signup:', err);
        return null;
      });
      user.djProfile = djProfile;
    }

    // Automatic 1-calendar-month free trial for newly registered Listeners & Event Organizers (DJs keep 14-day trial)
    if (userRole === 'USER' || userRole === 'EVENT_ORGANIZER') {
      await grantSignupTrialIfEligible(user.id, userRole);
    }

    isNewUser = true;
    trackEvent({
      userId: user.id,
      eventType: 'user_onboarding_started',
      entityType: 'ONBOARDING',
      metadata: { role: user.role, method: 'phone_otp' },
    }).catch(() => {});
    trackEvent({
      userId: user.id,
      eventType: 'user_role_selected',
      entityType: 'ONBOARDING',
      metadata: { role: user.role, roles: user.role === 'USER' ? ['USER'] : ['USER', user.role] },
    }).catch(() => {});
  } else {
    if (user.status && user.status !== 'ACTIVE') {
      return fail(res, 403, 'Account suspended. Contact support.');
    }
    // Mark phone as verified & normalize
    user = await prisma.user.update({
      where: { id: user.id },
      data: { phoneVerified: true, phone: normalizedPhone },
      include: { djProfile: true },
    });
  }

  const token = signToken({ id: user.id, email: user.email, role: user.role, tokenVersion: user.tokenVersion ?? 0 });
  return ok(res, {
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      name: user.name,
      phone: user.phone,
      phoneVerified: true,
      role: user.role,
      djProfile: user.djProfile || null,
    },
    token,
    isNewUser,
  });
}));

// ═══════════════════════════════════════════════════════════════════════════════
// EMAIL OTP (for email verification & passwordless login)
// ═══════════════════════════════════════════════════════════════════════════════

const EMAIL_OTP_TTL_SECONDS = 10 * 60; // 10 minutes
const EMAIL_MAX_ATTEMPTS = 3;

function generateEmailOtp() {
  return crypto.randomInt(100000, 999999).toString();
}

function otpRedisKey(email: string) {
  return `email_otp:${email}`;
}

// Fallback in-memory store (used only when Redis is unavailable)
const emailOtpFallback = new Map<string, { code: string; expiry: number; attempts: number }>();

async function saveEmailOtp(email: string, code: string) {
  const record = { code, expiry: Date.now() + EMAIL_OTP_TTL_SECONDS * 1000, attempts: 0 };
  const stored = await setCache(otpRedisKey(email), record, EMAIL_OTP_TTL_SECONDS).then(() => true).catch(() => false);
  if (!stored) emailOtpFallback.set(email, record);
}

async function getEmailOtp(email: string) {
  const fromRedis = await getCache(otpRedisKey(email));
  if (fromRedis) return { record: fromRedis, source: 'redis' as const };
  const fallback = emailOtpFallback.get(email);
  return fallback ? { record: fallback, source: 'fallback' as const } : null;
}

async function deleteEmailOtp(email: string) {
  clearCache(otpRedisKey(email));
  emailOtpFallback.delete(email);
}

async function incrementOtpAttempts(email: string, record: any) {
  record.attempts += 1;
  // Re-save with remaining TTL so attempts persist
  const remainingTtl = Math.max(1, Math.floor((record.expiry - Date.now()) / 1000));
  const saved = await setCache(otpRedisKey(email), record, remainingTtl).then(() => true).catch(() => false);
  if (!saved) emailOtpFallback.set(email, record);
}

// POST /api/auth/email/send-otp - Send OTP to email
router.post('/email/send-otp', authLimiter, asyncHandler(async (req, res) => {
  const parsed = emailOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid email');
  }

  const { email } = parsed.data;
  const normalizedEmail = email.toLowerCase().trim();

  const emailCheck = await isDeliverableEmailAddress(normalizedEmail);
  if (!emailCheck.deliverable) {
    return fail(res, 400, 'Please enter a valid, active email address.');
  }

  const code = generateEmailOtp();

  await saveEmailOtp(normalizedEmail, code);

  // Send OTP via email
  if (isEmailConfigured()) {
    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    await sendOtpEmail({
      to: normalizedEmail,
      code,
      username: user?.username || user?.email?.split('@')[0],
    });
  } else if (process.env.NODE_ENV !== 'production') {
    console.log(`[Email OTP] Code for ${normalizedEmail}: ${code}`);
  }

  return ok(res, { email: normalizedEmail, sent: true });
}));

// POST /api/auth/email/verify - Verify email OTP
router.post('/email/verify', authLimiter, asyncHandler(async (req, res) => {
  const parsed = emailOtpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid input');
  }

  const { email, code } = parsed.data;
  const normalizedEmail = email.toLowerCase().trim();
  const result = await getEmailOtp(normalizedEmail);

  if (!result) {
    return fail(res, 400, 'OTP not found or expired. Request a new one.');
  }

  const { record } = result;

  if (Date.now() > record.expiry) {
    await deleteEmailOtp(normalizedEmail);
    return fail(res, 400, 'OTP expired. Request a new one.');
  }

  if (record.attempts >= EMAIL_MAX_ATTEMPTS) {
    await deleteEmailOtp(normalizedEmail);
    return fail(res, 400, 'Too many attempts. Request a new OTP.');
  }

  if (record.code !== code) {
    await incrementOtpAttempts(normalizedEmail, record);
    return fail(res, 400, 'Invalid OTP code.');
  }

  // OTP is valid — clean up
  await deleteEmailOtp(normalizedEmail);

  // Mark email as verified
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (user) {
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true },
    });
  }

  return ok(res, { message: 'Email verified successfully' });
}));

// POST /api/auth/forgot-password - Request password reset
router.post('/forgot-password', authLimiter, asyncHandler(async (req, res) => {
  const parsed = passwordResetSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid email');
  }

  const { email } = parsed.data;
  const normalizedEmail = email.toLowerCase().trim();

  // Always return the same response to prevent user enumeration
  const successResponse = { success: true, data: { message: 'If an account exists, a reset email has been sent.' } };

  const emailCheck = await isDeliverableEmailAddress(normalizedEmail);
  if (!emailCheck.deliverable) {
    return res.json(successResponse);
  }

  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

  if (!user) {
    return res.json(successResponse);
  }

  // Generate a secure, random single-use token
  const rawToken = crypto.randomBytes(32).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiry = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

  // Persist only the hash — raw token is sent to user and never stored
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordResetToken: hashedToken, passwordResetExpiry: expiry },
  });

  const frontendUrl = getFrontendUrl();
  const resetUrl = `${frontendUrl}/reset-password?token=${rawToken}`;

  // Send the reset email if SMTP is configured; otherwise log the URL in development
  if (isEmailConfigured()) {
    const emailResult = await sendPasswordResetEmail({
      to: email,
      username: user.username || 'User',
      resetUrl,
    });

    if (!emailResult.success) {
      // Don't expose email configuration issues to the client
      console.error('[Auth] Failed to send password reset email:', emailResult.error);
    }
  } else if (process.env.NODE_ENV === 'development') {
    console.log(`[Dev] Password reset URL for ${email}: ${resetUrl}`);
  } else {
    console.warn('[Auth] SMTP not configured; password reset email cannot be sent.');
  }

  return res.json(successResponse);
}));

// POST /api/auth/reset-password - Confirm password reset
router.post('/reset-password', authLimiter, asyncHandler(async (req, res) => {
  const parsed = passwordResetConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid input');
  }

  const { token, newPassword } = parsed.data;

  // Hash the incoming raw token to compare against stored hash
  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

  const user = await prisma.user.findFirst({
    where: {
      passwordResetToken: hashedToken,
      passwordResetExpiry: { gt: new Date() }, // Must not be expired
    },
  });

  if (!user) {
    return fail(res, 400, 'Invalid or expired reset token');
  }

  const hashedPassword = await hashPassword(newPassword);

  // Update password and immediately invalidate the reset token (single-use)
  // Bump tokenVersion to revoke all existing sessions — AUTH-1
  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashedPassword,
      passwordResetToken: null,
      passwordResetExpiry: null,
      tokenVersion: { increment: 1 },
    },
  });

  // Revoke cached auth sessions immediately (bypass the 30s auth cache)
  await invalidateUserAuthCache(user.id); // AUTH-1

  return ok(res, { message: 'Password updated successfully' });
}));

// Google OAuth Routes
// Build the OAuth callback URL from the incoming request host so it always matches
// the domain the user hit (important when the API is served from app.decksalone.com
// but BACKEND_URL might be configured differently).
const getOAuthCallbackUrl = (req: any) => {
  if (process.env.BACKEND_URL && !process.env.BACKEND_URL.includes('localhost')) {
    return `${process.env.BACKEND_URL.replace(/\/$/, '')}/api/v1/auth/google/callback`;
  }
  const host = req.get('host') || 'decksalone.com';
  const isLocal = host.includes('localhost') || host.includes('127.0.0.1');
  const protocol = isLocal ? (req.protocol === 'https' ? 'https' : 'http') : 'https';
  return `${protocol}://${host}/api/v1/auth/google/callback`;
};

// Set the OAuth state cookie on a shared parent domain so it is available on both
// the initiate domain (e.g. app.decksalone.com) and the callback domain (e.g. decksalone.com).
const getOAuthCookieOptions = (req: any): any => {
  const backendUrl = process.env.BACKEND_URL || '';
  const requestHost = req.get('host') || 'decksalone.com';
  const host = backendUrl ? backendUrl.replace(/^https?:\/\//, '').split(':')[0] : requestHost;
  const isProduction = process.env.NODE_ENV === 'production';
  const options: any = {
    path: '/',
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    maxAge: 10 * 60 * 1000,
  };
  // Share cookie across subdomains in production (e.g. .decksalone.com)
  if (isProduction && host && host.includes('.')) {
    const parts = host.split('.');
    if (parts.length >= 2) {
      options.domain = `.${parts.slice(-2).join('.')}`;
    }
  }
  return options;
};

// Google OAuth Routes
// GET /api/auth/google or /api/v1/auth/google - Initiate Google OAuth (web)
router.get('/google', (req, res, next) => {
  const state = crypto.randomBytes(32).toString('hex');
  // Store state in cookie with shared domain so it is accessible on both /api/auth and /api/v1/auth
  res.cookie('oauth_state', state, getOAuthCookieOptions(req));
  // Encode platform in state so the callback knows where to redirect
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    state: `web:${state}`,
    session: false,
    callbackURL: getOAuthCallbackUrl(req),
  })(req, res, next);
});

// GET /api/auth/google/mobile or /api/v1/auth/google/mobile - Initiate Google OAuth (native app)
router.get('/google/mobile', async (req, res, next) => {
  try {
    const state = crypto.randomBytes(32).toString('hex');
    const deviceId = String(req.query.device_id || '');

    // Native apps (Chrome Custom Tab / SFSafariViewController) don't always send the oauth_state
    // cookie back on the callback, so we also store the state in Redis keyed by a device_id passed
    // by the app. The callback can then verify the state without relying on cookies.
    if (deviceId) {
      await setCache(`oauth_state:${deviceId}`, state, 10 * 60);
    }

    res.cookie('oauth_state', state, getOAuthCookieOptions(req));
    passport.authenticate('google', {
      scope: ['profile', 'email'],
      state: `android:${deviceId}:${state}`,
      session: false,
      callbackURL: getOAuthCallbackUrl(req),
    })(req, res, next);
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/google/callback or /api/v1/auth/google/callback - Google OAuth callback
router.get('/google/callback', async (req, res, next) => {
  const FRONTEND_URL = getFrontendUrl();

  // Extract platform from state (format: platform:device_id:nonce for mobile, platform:nonce for web).
  // Defaults to web for backward compatibility.
  const rawState = String(req.query.state || '');
  const stateParts = rawState.includes(':') ? rawState.split(':') : ['web', rawState];
  const platform = stateParts[0];
  const isMobile = platform === 'android' || platform === 'ios';
  const deviceId = isMobile && stateParts.length >= 2 ? stateParts[1] : '';
  const state = isMobile && stateParts.length >= 3
    ? stateParts.slice(2).join(':')
    : (stateParts.length >= 2 ? stateParts[1] : rawState);

  const mobileErrorUrl = (error: string) => `decksalone://auth/callback?error=${encodeURIComponent(error)}`;
  const mobileSuccessUrl = (token: string) => `decksalone://auth/callback?token=${encodeURIComponent(token)}#token=${encodeURIComponent(token)}`;

  // Check if Google returned an error directly (e.g. user cancelled login)
  if (req.query.error) {
    console.warn('[Google OAuth] Google returned error:', req.query.error);
    if (isMobile) {
      return res.redirect(mobileErrorUrl(String(req.query.error)));
    }
    return res.redirect(`${FRONTEND_URL}/login?error=${encodeURIComponent(String(req.query.error))}`);
  }

  // Validate OAuth state parameter to prevent CSRF / session fixation.
  // For mobile we prefer a Redis-stored state keyed by device_id because Chrome Custom Tabs
  // don't reliably send the oauth_state cookie back. We fall back to the cookie for safety.
  let stateValid = false;
  const cookieState = req.cookies?.oauth_state;

  if (isMobile && deviceId) {
    try {
      const cachedState = await getCache(`oauth_state:${deviceId}`);
      if (cachedState && cachedState === state) {
        stateValid = true;
        clearCache(`oauth_state:${deviceId}`);
      }
    } catch (e) {
      console.warn('[Google OAuth] Failed to read mobile state from cache:', e);
    }
  }

  if (!stateValid && cookieState && state && cookieState === state) {
    stateValid = true;
  }

  if (!stateValid) {
    console.warn('[Google OAuth] Invalid or missing state parameter', {
      platform,
      isMobile,
      hasDeviceId: !!deviceId,
      hasCookieState: !!cookieState,
      hasQueryState: !!state,
    });
    res.clearCookie('oauth_state', getOAuthCookieOptions(req));
    if (deviceId) {
      clearCache(`oauth_state:${deviceId}`);
    }
    if (isMobile) {
      return res.redirect(mobileErrorUrl('invalid_state'));
    }
    return res.redirect(`${FRONTEND_URL}/login?error=invalid_state`);
  }

  // Clear the state cookie
  res.clearCookie('oauth_state', getOAuthCookieOptions(req));

  passport.authenticate('google', { session: false }, async (err: any, user: any, info: any) => {
    try {
      if (err) {
        console.error('[Google OAuth] Authentication error:', err);
        if (isMobile) {
          return res.redirect(mobileErrorUrl(err.message || 'google_auth_failed'));
        }
        return res.redirect(`${FRONTEND_URL}/login?error=${encodeURIComponent(err.message || 'google_auth_failed')}`);
      }

      if (!user) {
        const message = info?.message || 'google_auth_failed';
        console.warn('[Google OAuth] No user returned:', message);
        if (isMobile) {
          return res.redirect(mobileErrorUrl(message));
        }
        return res.redirect(`${FRONTEND_URL}/login?error=${encodeURIComponent(message)}`);
      }

      if (user.status && user.status !== 'ACTIVE') {
        const msg = 'account_suspended';
        if (isMobile) {
          return res.redirect(mobileErrorUrl(msg));
        }
        return res.redirect(`${FRONTEND_URL}/login?error=${msg}`);
      }

      console.log('[Google OAuth] User authenticated:', { id: user.id, email: user.email, role: user.role, isMobile });

      const token = signToken({ id: user.id, email: user.email, role: user.role, tokenVersion: user.tokenVersion ?? 0 });
      if (isMobile) {
        const mobileUrl = mobileSuccessUrl(token);
        console.log('[Google OAuth] Mobile redirect URL:', mobileUrl);
        return res.redirect(mobileUrl);
      }
      const redirectUrl = `${FRONTEND_URL}/auth/callback?token=${encodeURIComponent(token)}#token=${encodeURIComponent(token)}`;
      return res.redirect(redirectUrl);
    } catch (callbackErr: any) {
      console.error('[Google OAuth] Callback processing error:', callbackErr);
      if (isMobile) {
        return res.redirect(mobileErrorUrl('server_error'));
      }
      return res.redirect(`${FRONTEND_URL}/login?error=server_error`);
    }
  })(req, res, next);
});

// GET /api/auth/me

// GET /api/auth/me
router.get('/me', authMiddleware, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      avatar: true,
      bio: true,
      location: true,
      role: true,
      roles: true,
      emailVerified: true,
      phone: true,
      phoneVerified: true,
      gender: true,
      dateOfBirth: true,
      favoriteGenres: true,
      createdAt: true,
      subscriptionTier: true,
      subscriptionActivatedAt: true,
      subscriptionExpiresAt: true,
      notificationPreferences: true,
      privacyPreferences: true,
      onboardingVersion: true,
      onboardingState: true,
      onboardingStartedAt: true,
      onboardingCompletedAt: true,
      listenerActivatedAt: true,
      djFirstMixPublishedAt: true,
      organiserProfileCompletedAt: true,
      djProfile: {
        select: {
          id: true,
          stageName: true,
          fullName: true,
          avatar: true,
          coverBanner: true,
          bio: true,
          city: true,
          community: true,
          country: true,
          genres: true,
          eventTypes: true,
          website: true,
          socialLinks: true,
          verified: true,
          isPublic: true,
          isPro: true,
          subscriptionTier: true,
          subscriptionActivatedAt: true,
          subscriptionExpiresAt: true,
          totalFollowers: true,
          totalStreams: true,
          totalMixes: true,
          totalEvents: true,
          totalBookings: true,
          averageRating: true,
          rankingPosition: true,
          rankingScore: true,
          monthlyListeners: true,
          canReceivePayments: true,
          canViewAnalytics: true,
          whatsappNumber: true,
          user: { select: { username: true } },
        },
      },
    },
  });
  if (!user) {
    return fail(res, 404, 'User not found');
  }
  if (user.role === 'EVENT_ORGANIZER' && !user.djProfile && prisma.djProfile?.create) {
    try {
      const createdOrgProfile = await prisma.djProfile.create({
        data: {
          userId: user.id,
          stageName: (user.name || user.username || 'Event Organizer').trim(),
          fullName: (user.name || user.username || 'Event Organizer').trim(),
          country: user.location || 'Sierra Leone',
          city: 'Freetown',
          bio: user.bio || null,
          whatsappNumber: user.phone || null,
          isPublic: false,
          canReceivePayments: true,
          canViewAnalytics: true,
        },
      });
      (user as any).djProfile = createdOrgProfile;
    } catch {
      // Ignore if already created concurrently
    }
  }
  const trialStatus = calculateTrialStatus(user, user.djProfile);
  const mixCount = user.djProfile?.totalMixes || 0;
  const onboardingStatus = computeOnboardingStatus(user, user.djProfile, {
    publishedMixCount: mixCount,
  });
  const profileCompletion = calculateProfileCompletion(user, user.djProfile, mixCount);
  return ok(res, {
    ...user,
    roles: normalizeUserRoles(user, user.djProfile),
    trialStatus,
    onboardingStatus,
    profileCompletion,
  });
}));

const updateProfileSchema = z.object({
  username: z.string().min(3).max(30).optional(),
  email: z.string().email().optional(),
  gender: z.enum(GENDER_VALUES).optional().or(z.literal('')),
});

const updateMeSchema = z.object({
  username: z.string().trim().max(50).optional().nullable().or(z.literal('')),
  email: z.string().trim().max(254).optional().nullable().or(z.literal('')),
  gender: z.string().optional().nullable().or(z.literal('')),
  phone: z.string().trim().max(30).optional().nullable().or(z.literal('')),
  dateOfBirth: z.string().optional().nullable().or(z.literal('')),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Password must contain at least one uppercase letter, one lowercase letter, and one number',
  }),
});

const confirmEmailChangeSchema = z.object({
  code: z.string().length(6),
});

// PUT /api/auth/me - Update current user's profile (username, email, gender, phone, dateOfBirth)
router.put('/me', authMiddleware, asyncHandler(async (req, res) => {
  const parsed = updateMeSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid input', { details: parsed.error.flatten() });
  }

  const { username, email, gender, phone, dateOfBirth } = parsed.data;
  const updateData: any = {};

  if (gender !== undefined) {
    updateData.gender = gender === '' ? null : gender;
  }

  if (phone !== undefined) {
    const trimmedPhone = phone ? phone.trim() : null;
    if (trimmedPhone && prisma.user?.findFirst) {
      const existingPhone = await prisma.user.findFirst({
        where: { phone: trimmedPhone, NOT: { id: req.user.id } },
        select: { id: true },
      });
      if (existingPhone) {
        return fail(res, 409, 'Phone number already in use');
      }
    }
    updateData.phone = trimmedPhone;
    updateData.phoneVerified = false;
  }

  if (dateOfBirth !== undefined) {
    if (!dateOfBirth || dateOfBirth.trim() === '') {
      updateData.dateOfBirth = null;
    } else {
      const parsedDob = new Date(dateOfBirth);
      if (!Number.isNaN(parsedDob.getTime())) {
        updateData.dateOfBirth = parsedDob;
      }
    }
  }

  if (username && username.trim() !== '') {
    const normalized = username.toLowerCase().trim();
    if (!isValidUsername(normalized)) {
      return fail(res, 400, 'Username must be 3-30 characters with letters, numbers, hyphens, or underscores only and not reserved');
    }
    const existing = await prisma.user.findUnique({ where: { username: normalized } });
    if (existing && existing.id !== req.user.id) {
      return fail(res, 409, 'Username already taken');
    }
    updateData.username = normalized;
  }

  // Only initiate email verification flow if email actually CHANGED
  if (email && email.trim() !== '') {
    const normalizedEmail = email.toLowerCase().trim();
    if (normalizedEmail !== req.user.email?.toLowerCase()) {
      const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
      if (existing && existing.id !== req.user.id) {
        return fail(res, 409, 'Email already in use');
      }

      // Email changes must be verified before the new address is saved.
      // Send a one-time code to the new address and store the pending change.
      const code = crypto.randomInt(100000, 999999).toString();
      await setCache(`email_change:${req.user.id}`, { newEmail: normalizedEmail, code, expiry: Date.now() + 10 * 60 * 1000 }, 10 * 60);

      sendOtpEmail({
        to: normalizedEmail,
        code,
        username: req.user.email?.split('@')[0] || 'User',
      }).catch((err) => console.error('[Auth] Failed to send email change OTP:', err));

      // Save other non-email fields first if any were modified
      if (Object.keys(updateData).length > 0) {
        await prisma.user.update({
          where: { id: req.user.id },
          data: updateData,
        });
      }

      return res.status(202).json({
        success: true,
        data: {
          message: 'A verification code has been sent to the new email address. Use /confirm-email-change to apply the update.',
          pendingEmail: normalizedEmail,
        },
      });
    }
  }

  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: updateData,
    select: {
      id: true, email: true, username: true, role: true,
      name: true, avatar: true, bio: true, location: true,
      phone: true, phoneVerified: true, gender: true,
      dateOfBirth: true, createdAt: true, djProfile: true,
    },
  });

  return ok(res, user);
}));

// POST /api/auth/confirm-email-change - Verify and apply a pending email change
router.post('/confirm-email-change', authMiddleware, asyncHandler(async (req, res) => {
  const parsed = confirmEmailChangeSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid input');
  }

  const { code } = parsed.data;
  const cacheKey = `email_change:${req.user.id}`;
  const pending = await getCache(cacheKey);

  if (!pending || Date.now() > pending.expiry) {
    if (pending) await clearCache(cacheKey);
    return fail(res, 400, 'Invalid or expired verification code');
  }

  if (pending.code !== code) {
    const attempts = (pending.attempts || 0) + 1;
    if (attempts >= 3) {
      await clearCache(cacheKey);
      return fail(res, 400, 'Too many failed attempts. Please request a new verification code.');
    }
    await setCache(cacheKey, { ...pending, attempts }, Math.max(1, Math.ceil((pending.expiry - Date.now()) / 1000)));
    return fail(res, 400, 'Invalid or expired verification code');
  }

  const existing = await prisma.user.findUnique({ where: { email: pending.newEmail } });
  if (existing && existing.id !== req.user.id) {
    await clearCache(cacheKey);
    return fail(res, 409, 'Email already in use');
  }

  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: { email: pending.newEmail, emailVerified: true },
    select: { id: true, email: true, username: true, role: true, emailVerified: true },
  });

  await clearCache(cacheKey);
  await invalidateUserAuthCache(req.user.id); // AUTH-1

  return ok(res, user);
}));

// POST /api/auth/change-password - Change current user's password
router.post('/change-password', authMiddleware, asyncHandler(async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid input', { details: parsed.error.flatten() });
  }

  const { currentPassword, newPassword } = parsed.data;

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { id: true, password: true },
  });

  if (!user || !user.password) {
    return fail(res, 400, 'User not found or no password set');
  }

  const valid = await verifyAndMigratePassword(currentPassword, user);
  if (!valid) {
    return fail(res, 401, 'Current password is incorrect');
  }

  const hashedPassword = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: req.user.id },
    data: { password: hashedPassword, tokenVersion: { increment: 1 } },
  });

  // Revoke all existing sessions immediately (bypass the 30s auth cache) — AUTH-1
  await invalidateUserAuthCache(req.user.id); // AUTH-1

  return ok(res, { message: 'Password updated successfully' });
}));

module.exports = router;
