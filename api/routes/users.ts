const express = require('express');
const { z } = require('zod');
const { prisma, DJ_PUBLIC_SELECT } = require('../utils/prisma');
const { authMiddleware, invalidateUserAuthCache } = require('../middleware/auth');
const { searchLimiter, purchaseLimiter, uploadLimiter } = require('../utils/rateLimiter');
const bcrypt = require('bcryptjs');
const { uploadAvatar, uploadCover, uploadDocument } = require('../utils/upload');
const { processAvatar, processCover } = require('../utils/imageProcessor');
const { uploadBuffer, deleteFile, isSafeUploadUrl } = require('../utils/storage');
const { sendAccountDeletionEmail } = require('../utils/email');
const {
  verifyUnsubscribeToken,
  maskEmail,
  applyUnsubscribePreferences,
  applyResubscribePreferences,
  ALL_EMAIL_PREF_KEYS,
} = require('../utils/emailUnsubscribe');
const { isValidUsername } = require('../utils/username');
const { parsePagination } = require('../utils/pagination');
const { toPublicAudioUrl } = require('../utils/mixAudio');
const { ok, fail } = require('../utils/response');
const { asyncHandler } = require('../middleware/asyncHandler');
const { signToken } = require('../utils/jwt');
const { getSubscriptionConfig, getExpectedPlanAmount } = require('../utils/subscriptionConfig');
const { getSubscriptionState, addMonths } = require('../utils/subscription');
const { activateSubscriptionFeatures, resetSubscriptionFeatures } = require('../middleware/permissions');

function extFromMime(mimetype, fallbackName = '') {
  const fromMime = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
  };
  if (fromMime[mimetype]) return fromMime[mimetype];
  const ext = fallbackName.split('.').pop();
  return ext && ext.length <= 5 ? ext : 'bin';
}

const router = express.Router();

const feedFilterSchema = z.object({
  page: z.string().optional(),
  limit: z.string().optional(),
  since: z.string().datetime().optional(),
});

// GET /api/users/liked-mixes - Mixes liked by the current user
router.get('/liked-mixes', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const likes = await prisma.mixLike.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: {
      mix: {
        include: {
          dj: {
            select: {
              id: true,
              stageName: true,
              avatar: true,
              city: true,
              country: true,
              verified: true,
              subscriptionTier: true,
              isPro: true,
            },
          },
          _count: {
            select: {
              mixLikes: true,
              reups: true,
              mixComments: true,
            },
          },
        },
      },
    },
  });

  const mixes = likes.map((l) => toPublicAudioUrl(l.mix)).filter(Boolean);
  return ok(res, mixes);
}));

// GET /api/users/activity - Current user's activity history
// Returns: mix likes, ratings given, battle votes, and saved events (when model exists)
router.get('/activity', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user.id;

  const [mixLikes, mixReposts, reviews, battleVotes] = await Promise.all([
    prisma.mixLike.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        mix: {
          select: {
            id: true,
            title: true,
            coverImage: true,
            genre: true,
            dj: { select: DJ_PUBLIC_SELECT },
          },
        },
      },
    }),
    prisma.mixRepost.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        mix: {
          select: {
            id: true,
            title: true,
            coverImage: true,
            genre: true,
            dj: { select: DJ_PUBLIC_SELECT },
          },
        },
      },
    }),
    prisma.review.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        dj: {
          select: DJ_PUBLIC_SELECT,
        },
      },
    }),
    prisma.battleVote.findMany({
      where: { userId },
      orderBy: { id: 'desc' },
      take: 50,
      include: {
        entry: {
          select: {
            id: true,
            dj: { select: DJ_PUBLIC_SELECT },
            battle: { select: { id: true, title: true, weekStart: true, status: true } },
          },
        },
      },
    }),
  ]);

  // Build flat activity array matching frontend ActivityItem type
  const activities = [
    ...mixLikes.map((like) => ({
      id: like.id,
      type: 'LIKE_MIX',
      title: like.mix.title,
      subtitle: like.mix.dj.stageName,
      thumbnail: like.mix.coverImage,
      createdAt: like.createdAt,
      meta: { mixId: like.mix.id, djId: like.mix.dj.id },
    })),
    ...mixReposts.map((repost) => ({
      id: repost.id,
      type: 'REPOST_MIX',
      title: repost.mix.title,
      subtitle: repost.mix.dj.stageName,
      thumbnail: repost.mix.coverImage,
      createdAt: repost.createdAt,
      meta: { mixId: repost.mix.id, djId: repost.mix.dj.id },
    })),
    ...reviews.map((review) => ({
      id: review.id,
      type: 'RATE_DJ',
      title: review.dj.stageName,
      subtitle: `Rated ${review.rating} stars`,
      thumbnail: review.dj.avatar,
      createdAt: review.createdAt,
      meta: { djId: review.dj.id, rating: review.rating },
    })),
    ...battleVotes.map((vote) => ({
      id: vote.id,
      type: 'BATTLE_VOTE',
      title: vote.entry.battle.title,
      subtitle: vote.entry.dj.stageName,
      thumbnail: vote.entry.dj.avatar,
      createdAt: vote.entry.battle.weekStart || new Date(),
      meta: { battleId: vote.entry.battle.id, entryId: vote.entry.id },
    })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return ok(res, activities);
}));

// GET /api/users/following-feed - New content from DJs the user follows
router.get('/following-feed', authMiddleware, asyncHandler(async (req, res) => {
  const parsed = feedFilterSchema.safeParse(req.query);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid filter parameters');
  }

  const { page, limit, since } = parsed.data;
  const userId = req.user.id;
  const { page: pageNum, limit: limitNum } = parsePagination({ page, limit });

  // Get IDs of DJs the user follows
  const follows = await prisma.follow.findMany({
    where: { userId },
    select: { djId: true },
  });
  const followedDjIds = follows.map((f) => f.djId);

  if (followedDjIds.length === 0) {
    return res.json({
      success: true,
      data: [],
      meta: { total: 0, page: pageNum, limit: limitNum, totalPages: 0 },
    });
  }

  const sinceDate = since ? new Date(since) : new Date(Date.now() - 30 * 86400000); // default 30 days
  const poolTake = Math.min(200, pageNum * limitNum);

  // Fetch new mixes and published events from followed DJs
  const [newMixes, newEvents] = await Promise.all([
    prisma.mix.findMany({
      where: {
        djId: { in: followedDjIds },
        isPublic: true,
        createdAt: { gte: sinceDate },
      },
      orderBy: { createdAt: 'desc' },
      take: poolTake,
      include: {
        dj: { select: DJ_PUBLIC_SELECT },
      },
    }),
    prisma.event.findMany({
      where: {
        djId: { in: followedDjIds },
        publishStatus: 'published',
        createdAt: { gte: sinceDate },
      },
      orderBy: { createdAt: 'desc' },
      take: poolTake,
      include: {
        dj: { select: DJ_PUBLIC_SELECT },
      },
    }),
  ]);

  // Merge and sort all feed items by createdAt desc
  const feedItems = [
    ...newMixes.map((m) => ({
      id: `mix_${m.id}`,
      type: 'mix',
      createdAt: m.createdAt,
      // UPL-1: route local audio through the authorized endpoint
      data: toPublicAudioUrl(m),
    })),
    ...newEvents.map((e) => ({
      id: `event_${e.id}`,
      type: 'event',
      createdAt: e.createdAt,
      data: e,
    })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Manual pagination after merging
  const total = feedItems.length;
  const start = (pageNum - 1) * limitNum;
  const paginated = feedItems.slice(start, start + limitNum);

  return res.json({
    success: true,
    data: paginated,
    meta: { total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) },
  });
}));

// GET /api/users/notifications - Synthetic notification feed
// Since there is no Notification table, this aggregates relevant recent activity
router.get('/notifications', authMiddleware, asyncHandler(async (req, res) => {
  const parsed = feedFilterSchema.safeParse(req.query);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid filter parameters');
  }

  const { page, limit } = parsed.data;
  const userId = req.user.id;
  const { page: pageNum, limit: limitNum } = parsePagination({ page, limit });

  const sinceDate = new Date(Date.now() - 30 * 86400000); // 30 days

  // Booking updates for this user
  const bookingUpdates = await prisma.booking.findMany({
    where: {
      clientId: userId,
      updatedAt: { gte: sinceDate },
    },
    orderBy: { updatedAt: 'desc' },
    take: 30,
    include: {
      dj: { select: DJ_PUBLIC_SELECT },
    },
  });

  // Unread messages
  const unreadMessages = await prisma.message.findMany({
    where: {
      receiverId: userId,
      readAt: null,
      createdAt: { gte: sinceDate },
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
    include: {
      sender: {
        // SOC-5: never expose the sender's email in the notification feed
        select: {
          id: true,
          username: true,
          djProfile: { select: { stageName: true, avatar: true } },
        },
      },
    },
  });

  // Followed DJs — get their recent mixes/events
  const follows = await prisma.follow.findMany({
    where: { userId },
    select: { djId: true },
  });
  const followedDjIds = follows.map((f) => f.djId);

  let newFollowedContent = [];
  if (followedDjIds.length > 0) {
    const [followedMixes, followedEvents] = await Promise.all([
      prisma.mix.findMany({
        where: {
          djId: { in: followedDjIds },
          isPublic: true,
          createdAt: { gte: sinceDate },
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
        include: {
          dj: { select: DJ_PUBLIC_SELECT },
        },
      }),
      prisma.event.findMany({
        where: {
          djId: { in: followedDjIds },
          createdAt: { gte: sinceDate },
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
        include: {
          dj: { select: DJ_PUBLIC_SELECT },
        },
      }),
    ]);

    newFollowedContent = [
      ...followedMixes.map((m) => ({
        id: `new_mix_${m.id}`,
        type: 'new_mix',
        createdAt: m.createdAt,
        read: true, // content notifications are implicitly "read"
        title: `New mix from ${m.dj.stageName}`,
        body: m.title,
        data: { mixId: m.id, djId: m.dj.id },
      })),
      ...followedEvents.map((e) => ({
        id: `new_event_${e.id}`,
        type: 'new_event',
        createdAt: e.createdAt,
        read: true,
        title: `New event from ${e.dj?.stageName || 'a DJ you follow'}`,
        body: e.title,
        data: { eventId: e.id, djId: e.djId },
      })),
    ];
  }

  // Build notification objects
  const bookingNotifications = bookingUpdates.map((b) => {
    const isNew = b.createdAt.getTime() === b.updatedAt.getTime();
    return {
      id: `booking_${b.id}`,
      type: isNew ? 'booking_created' : 'booking_updated',
      createdAt: b.updatedAt,
      read: false, // TODO: track read state with Notification model
      title: isNew ? 'Booking request sent' : `Booking ${b.status.toLowerCase()}`,
      body: isNew
        ? `You requested ${b.dj.stageName} for ${b.eventType}`
        : `Your booking with ${b.dj.stageName} is now ${b.status}`,
      data: { bookingId: b.id, djId: b.dj.id, status: b.status },
    };
  });

  const messageNotifications = unreadMessages.map((m) => ({
    id: `msg_${m.id}`,
    type: 'new_message',
    createdAt: m.createdAt,
    read: false,
    title: `New message from ${m.sender.djProfile?.stageName || m.sender.username}`,
    body: m.content.slice(0, 120),
    data: { messageId: m.id, senderId: m.sender.id },
  }));

  // Merge all notifications, newest first
  const allNotifications = [
    ...bookingNotifications,
    ...messageNotifications,
    ...newFollowedContent,
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const total = allNotifications.length;
  const start = (pageNum - 1) * limitNum;
  const paginated = allNotifications.slice(start, start + limitNum);

  return res.json({
    success: true,
    data: paginated,
    meta: { total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) },
  });
}));

/* ─────────────────── Profile Endpoints ─────────────────── */

const GENDER_VALUES = ['MALE', 'FEMALE', 'NON_BINARY', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;

const updateProfileSchema = z.object({
  username: z.string().max(50).optional().nullable().or(z.literal('')),
  name: z.string().max(100).optional().nullable().or(z.literal('')),
  bio: z.string().max(2000).optional().nullable().or(z.literal('')),
  location: z.string().max(100).optional().nullable().or(z.literal('')),
  gender: z.string().max(50).optional().nullable().or(z.literal('')),
  dateOfBirth: z.string().optional().nullable().or(z.literal('')),
  website: z.string().max(255).optional().nullable().or(z.literal('')),
  coverImage: z.string().optional().nullable().or(z.literal('')).refine(
    (v) => v === undefined || v === null || v === '' || (typeof isSafeUploadUrl === 'function' ? isSafeUploadUrl(v) : true),
    { message: 'Invalid cover image URL' }
  ),
  // UPL-3: avatar must be an http(s) URL or a contained /uploads/... path.
  avatar: z.string().optional().nullable().or(z.literal('')).refine(
    (v) => v === undefined || v === null || v === '' || isSafeUploadUrl(v),
    { message: 'Invalid avatar URL' }
  ),
  favoriteGenres: z.array(z.string()).optional().nullable(),
  social: z.object({
    instagram: z.string().max(500).optional().nullable().or(z.literal('')),
    twitter: z.string().max(500).optional().nullable().or(z.literal('')),
    facebook: z.string().max(500).optional().nullable().or(z.literal('')),
    tiktok: z.string().max(500).optional().nullable().or(z.literal('')),
    youtube: z.string().max(500).optional().nullable().or(z.literal('')),
    website: z.string().max(500).optional().nullable().or(z.literal('')),
    coverImage: z.string().optional().nullable().or(z.literal('')).refine(
      (v) => v === undefined || v === null || v === '' || (typeof isSafeUploadUrl === 'function' ? isSafeUploadUrl(v) : true),
      { message: 'Invalid cover image URL' }
    ),
  }).optional().nullable(),
});

// GET /api/users/profile - Current user's extended profile
router.get('/profile', authMiddleware, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      bio: true,
      location: true,
      gender: true,
      dateOfBirth: true,
      avatar: true,
      favoriteGenres: true,
      socialLinks: true,
      role: true,
    },
  });

  if (!user) {
    return fail(res, 404, 'User not found');
  }

  const socialObj = (user.socialLinks && typeof user.socialLinks === 'object') ? (user.socialLinks as any) : {};
  return ok(res, {
    ...user,
    coverImage: socialObj.coverImage || null,
    website: socialObj.website || null,
    social: socialObj,
  });
}));

// PUT /api/users/profile - Update current user's profile
router.put('/profile', authMiddleware, asyncHandler(async (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid input', { details: parsed.error.flatten() });
  }

  const { username, name, bio, location, gender, dateOfBirth, avatar, favoriteGenres, social } = parsed.data;
  const updateData: any = {};

  if (gender !== undefined) {
    updateData.gender = gender === '' ? null : gender;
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

  if (dateOfBirth !== undefined) {
    if (!dateOfBirth || dateOfBirth.trim() === '') {
      updateData.dateOfBirth = null;
    } else {
      const parsedDate = new Date(dateOfBirth);
      if (!Number.isNaN(parsedDate.getTime())) {
        updateData.dateOfBirth = parsedDate;
      }
    }
  }

  if (avatar !== undefined && avatar !== '') {
    updateData.avatar = avatar;
  }

  if (name !== undefined) updateData.name = name || null;
  if (bio !== undefined) updateData.bio = bio || null;
  if (location !== undefined) updateData.location = location || null;
  if (favoriteGenres !== undefined) updateData.favoriteGenres = favoriteGenres;
  const currentUser = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { socialLinks: true },
  });
  const currentSocial = (currentUser?.socialLinks && typeof currentUser.socialLinks === 'object') ? (currentUser.socialLinks as any) : {};
  const mergedSocial = {
    ...currentSocial,
    ...(social || {}),
  };
  if (parsed.data.coverImage !== undefined) mergedSocial.coverImage = parsed.data.coverImage;
  if (parsed.data.website !== undefined) mergedSocial.website = parsed.data.website;
  updateData.socialLinks = mergedSocial;

  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: updateData,
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      bio: true,
      location: true,
      gender: true,
      dateOfBirth: true,
      avatar: true,
      favoriteGenres: true,
      socialLinks: true,
      role: true,
    },
  });

  if (updateData.avatar) {
    await prisma.djProfile.updateMany({
      where: { userId: req.user.id },
      data: { avatar: updateData.avatar },
    }).catch(() => {});
  }

  return ok(res, { ...user, social: user.socialLinks || {} });
}));

// PUT /api/users/avatar - Upload user avatar
router.put('/avatar', authMiddleware, uploadLimiter, uploadAvatar.single('avatar'), asyncHandler(async (req, res) => {
  if (!req.file) {
    return fail(res, 400, 'No image file provided');
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { id: true, avatar: true },
  });

  if (!user) {
    return fail(res, 404, 'User not found');
  }

  // Process and resize avatar
  const { buffer, contentType, ext } = await processAvatar(req.file.buffer);

  // Upload to storage (S3 or local)
  const avatarUrl = await uploadBuffer(buffer, 'avatars', { ext, contentType });

  // Delete old avatar if exists
  if (user.avatar) {
    try {
      await deleteFile(user.avatar);
    } catch (err) {
      console.warn('Failed to delete old avatar:', err.message);
    }
  }

  // Update user record
  await prisma.user.update({
    where: { id: req.user.id },
    data: { avatar: avatarUrl },
  });

  // Sync to DjProfile if user is a DJ
  await prisma.djProfile.updateMany({
    where: { userId: req.user.id },
    data: { avatar: avatarUrl },
  }).catch(() => { });

  return ok(res, { avatar: avatarUrl });
}));

// PUT /api/users/cover - Upload user profile cover banner
router.put('/cover', authMiddleware, uploadLimiter, uploadCover.single('cover'), asyncHandler(async (req, res) => {
  if (!req.file) {
    return fail(res, 400, 'No image file provided');
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { id: true, socialLinks: true },
  });

  if (!user) {
    return fail(res, 404, 'User not found');
  }

  const { buffer, contentType, ext } = await processCover(req.file.buffer);
  const coverUrl = await uploadBuffer(buffer, 'covers', { ext, contentType });

  const existingSocial = (user.socialLinks && typeof user.socialLinks === 'object') ? (user.socialLinks as any) : {};
  const updatedSocial = { ...existingSocial, coverImage: coverUrl };

  await prisma.user.update({
    where: { id: req.user.id },
    data: { socialLinks: updatedSocial },
  });

  // Also sync to DjProfile if user is a DJ
  await prisma.djProfile.updateMany({
    where: { userId: req.user.id },
    data: { coverBanner: coverUrl },
  }).catch(() => {});

  return ok(res, { coverImage: coverUrl, coverBanner: coverUrl });
}));

// PUT /api/users/password - Change current user's password
router.put('/password', authMiddleware, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};

  if (
    !currentPassword ||
    typeof newPassword !== 'string' ||
    newPassword.length < 8 ||
    newPassword.length > 100 ||
    !/[A-Z]/.test(newPassword) ||
    !/[a-z]/.test(newPassword) ||
    !/[0-9]/.test(newPassword)
  ) {
    return fail(res, 400, 'Password must be at least 8 characters and include uppercase, lowercase, and a number');
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { id: true, password: true },
  });

  if (!user || !user.password) {
    return fail(res, 400, 'User not found or no password set');
  }

  const valid = await bcrypt.compare(currentPassword, user.password);
  if (!valid) {
    return fail(res, 401, 'Current password is incorrect');
  }

  const hashedPassword = await bcrypt.hash(newPassword, 12);
  const updated = await prisma.user.update({
    where: { id: req.user.id },
    data: { password: hashedPassword, tokenVersion: { increment: 1 } },
    select: { id: true, email: true, role: true, tokenVersion: true },
  });

  // Revoke all existing sessions immediately (bypass the 30s auth cache) — AUTH-1
  await invalidateUserAuthCache(req.user.id); // AUTH-1

  const token = signToken({
    id: updated.id,
    email: updated.email,
    role: updated.role,
    tokenVersion: updated.tokenVersion ?? 0,
  });

  return ok(res, { token, message: 'Password updated successfully' });
}));

// GET /api/users/following - DJs the user follows (with latest mix / event)
router.get('/following', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user.id;

  const follows = await prisma.follow.findMany({
    where: { userId },
    include: {
      dj: {
        select: {
          id: true,
          stageName: true,
          avatar: true,
          city: true,
          genres: true,
          _count: { select: { followers: true } },
          mixes: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { id: true, title: true, coverImage: true, createdAt: true },
          },
          events: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { id: true, title: true, date: true, city: true },
          },
        },
      },
    },
  });

  const data = follows.map((f) => ({
    id: f.dj.id,
    stageName: f.dj.stageName,
    avatar: f.dj.avatar,
    city: f.dj.city,
    genre: f.dj.genres,
    followerCount: f.dj._count.followers,
    latestMix: f.dj.mixes[0]
      ? {
        id: f.dj.mixes[0].id,
        title: f.dj.mixes[0].title,
        coverArt: f.dj.mixes[0].coverImage,
        createdAt: f.dj.mixes[0].createdAt,
      }
      : undefined,
    latestEvent: f.dj.events[0]
      ? {
        id: f.dj.events[0].id,
        title: f.dj.events[0].title,
        eventDate: f.dj.events[0].date,
        city: f.dj.events[0].city,
      }
      : undefined,
  }));

  return ok(res, data);
}));

// PATCH /api/users/notifications/:id/read - Mark notification as read
router.patch('/notifications/:id/read', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  // Notifications are synthetic; nothing to persist yet.
  return ok(res, { id, read: true });
}));

// PATCH /api/users/notifications/read-all - Mark all notifications as read
router.patch('/notifications/read-all', authMiddleware, asyncHandler(async (req, res) => {
  // Notifications are synthetic; nothing to persist yet.
  return ok(res, { read: true });
}));

// GET /api/users/search - Search for users by name/username/email (for DJs to find clients)
router.get('/search', authMiddleware, searchLimiter, asyncHandler(async (req, res) => {
  const { q, limit } = req.query;
  if (!q || typeof q !== 'string' || q.trim().length < 2) {
    return fail(res, 400, 'Search query must be at least 2 characters');
  }
  const searchTerm = q.trim();
  const { limit: take } = parsePagination({ limit }, { defaultLimit: 10, maxLimit: 20 });

  const users = await prisma.user.findMany({
    where: {
      AND: [
        { id: { not: req.user.id } }, // Exclude self
        {
          OR: [
            { username: { contains: searchTerm, mode: 'insensitive' } },
            { name: { contains: searchTerm, mode: 'insensitive' } },
          ],
        },
      ],
    },
    select: {
      id: true,
      username: true,
      name: true,
      avatar: true,
    },
    take,
    orderBy: { name: 'asc' },
  });

  return ok(res, users.map((u) => ({
      id: u.id,
      name: u.name || u.username || u.email,
      avatar: u.avatar || null,
    })));
}));

// DELETE /api/users/account - Schedule the authenticated user's account for deletion
router.delete('/account', authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { djProfile: true },
    });

    if (!user) {
      return fail(res, 404, 'User not found');
    }

    if (user.deletedAt) {
      return ok(res, { scheduled: true, deletionDate: user.deletedAt });
    }

    const deletionDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const anonymizedEmail = `deleted.${user.id}@decksalone.anon`;
    const anonymizedUsername = `deleted_${user.id.slice(-16)}`;

    await prisma.$transaction(async (tx) => {
      // Soft-delete: mark user as deleted (SUSPENDED is the valid non-ACTIVE UserStatus enum value;
      // deletedAt distinguishes self-deleted accounts for the 30-day purge scheduler),
      // anonymize identifiers, revoke all tokens, and clear profile/auth data.
      await tx.user.update({
        where: { id: userId },
        data: {
          deletedAt: deletionDate,
          deletionEmailSentAt: new Date(),
          email: anonymizedEmail,
          username: anonymizedUsername,
          name: 'Deleted User',
          avatar: null,
          bio: null,
          phone: null,
          phoneVerified: false,
          phoneOtp: null,
          phoneOtpExpiry: null,
          googleId: null,
          password: null,
          passwordResetToken: null,
          passwordResetExpiry: null,
          status: 'SUSPENDED',
          tokenVersion: { increment: 1 },
          subscriptionTier: 'free',
          subscriptionActivatedAt: null,
          subscriptionExpiresAt: null,
          socialLinks: {},
          notificationPreferences: { emailUnsubscribedAll: true, emailMarketing: false },
          privacyPreferences: {},
        },
      });

      // Remove push tokens so deleted accounts never receive push notifications
      if (tx.pushToken?.deleteMany) {
        await tx.pushToken.deleteMany({ where: { userId } });
      }

      // Hide DJ profile and public mixes if present
      if (user.djProfile) {
        await tx.djProfile.update({
          where: { id: user.djProfile.id },
          data: {
            isPublic: false,
            stageName: 'Deleted DJ',
            fullName: 'Deleted DJ',
            bio: null,
            avatar: null,
            coverBanner: null,
            whatsappNumber: null,
            website: null,
          },
        });

        if (tx.mix?.updateMany) {
          await tx.mix.updateMany({
            where: { djId: user.djProfile.id },
            data: { isPublic: false },
          });
        }
      }
    });

    await invalidateUserAuthCache(userId);

    // Send deletion confirmation email to the original email address
    sendAccountDeletionEmail({
      to: user.email,
      username: user.name || user.username || 'User',
      deletionDate,
    }).catch((err: any) => {
      console.error('[Account Deletion] Failed to send email:', err);
    });

    return ok(res, { scheduled: true, deletionDate }, 'Your account has been deleted and scheduled for permanent removal in 30 days.');
  } catch (error) {
    console.error('Delete account error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

/* ─────────────────── Settings Endpoints ─────────────────── */

const notificationPrefsSchema = z.object({
  emailUnsubscribedAll: z.boolean().optional(),
  emailBookings: z.boolean().optional(),
  emailMessages: z.boolean().optional(),
  emailMarketing: z.boolean().optional(),
  emailLikes: z.boolean().optional(),
  emailComments: z.boolean().optional(),
  emailFollows: z.boolean().optional(),
  emailReups: z.boolean().optional(),
  emailNewMixes: z.boolean().optional(),
  emailEvents: z.boolean().optional(),
  emailTickets: z.boolean().optional(),
  emailVerifications: z.boolean().optional(),
  emailSubscriptions: z.boolean().optional(),
  emailReviews: z.boolean().optional(),
  pushBookings: z.boolean().optional(),
  pushMessages: z.boolean().optional(),
  pushNewMixes: z.boolean().optional(),
  pushLikes: z.boolean().optional(),
  pushComments: z.boolean().optional(),
  pushFollows: z.boolean().optional(),
  pushReups: z.boolean().optional(),
  pushEvents: z.boolean().optional(),
  pushTickets: z.boolean().optional(),
  pushVerifications: z.boolean().optional(),
  pushSubscriptions: z.boolean().optional(),
  pushReviews: z.boolean().optional(),
  smsBookings: z.boolean().optional(),
  smsPayments: z.boolean().optional(),
  smsTickets: z.boolean().optional(),
});

const privacyPrefsSchema = z.object({
  profilePublic: z.boolean().optional(),
  allowMessages: z.boolean().optional(),
  showEarnings: z.boolean().optional(),
  showActivity: z.boolean().optional(),
});

const settingsSchema = z.object({
  notifications: notificationPrefsSchema.optional(),
  privacy: privacyPrefsSchema.optional(),
});

// GET /api/users/settings - Get current user's settings (notifications + privacy)
router.get('/settings', authMiddleware, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      notificationPreferences: true,
      privacyPreferences: true,
      djProfile: { select: { isPublic: true } },
    },
  });

  if (!user) {
    return fail(res, 404, 'User not found');
  }

  // Merge stored preferences with defaults
  const defaultNotifications = {
    emailUnsubscribedAll: false,
    emailBookings: true,
    emailMessages: true,
    emailMarketing: false,
    emailLikes: true,
    emailComments: true,
    emailFollows: true,
    emailReups: true,
    emailNewMixes: true,
    emailEvents: true,
    emailTickets: true,
    emailVerifications: true,
    emailSubscriptions: true,
    emailReviews: true,
    pushBookings: true,
    pushMessages: true,
    pushNewMixes: true,
    pushLikes: true,
    pushComments: true,
    pushFollows: true,
    pushReups: true,
    pushEvents: true,
    pushTickets: true,
    pushVerifications: true,
    pushSubscriptions: true,
    pushReviews: true,
    smsBookings: false,
    smsPayments: false,
    smsTickets: false,
  };

  const defaultPrivacy = {
    profilePublic: true,
    allowMessages: true,
    showEarnings: false,
    showActivity: false,
  };

  const notifications = user.notificationPreferences
    ? { ...defaultNotifications, ...(user.notificationPreferences as Record<string, boolean>) }
    : defaultNotifications;

  const privacy = user.privacyPreferences
    ? { ...defaultPrivacy, ...(user.privacyPreferences as Record<string, boolean>) }
    : defaultPrivacy;

  // Override profilePublic with DjProfile.isPublic if DJ
  if (user.djProfile) {
    privacy.profilePublic = user.djProfile.isPublic;
  }

  return ok(res, { notifications, privacy });
}));

// PUT /api/users/settings - Update current user's settings
router.put('/settings', authMiddleware, asyncHandler(async (req, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, 'Invalid input', { details: parsed.error.flatten() });
  }

  const { notifications, privacy } = parsed.data;
  const userId = req.user.id;

  // Fetch current user to merge preferences
  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { notificationPreferences: true, privacyPreferences: true, djProfile: { select: { id: true } } },
  });

  if (!currentUser) {
    return fail(res, 404, 'User not found');
  }

  const updateData: any = {};

  // Merge notification preferences
  if (notifications !== undefined) {
    const existing = (currentUser.notificationPreferences as Record<string, boolean>) || {};
    const merged: Record<string, boolean> = { ...existing, ...notifications };
    // If user re-enables any email notification toggle without explicitly setting emailUnsubscribedAll=true,
    // lift the global email unsubscribe flag so those opted-in emails are actually delivered.
    if (
      notifications.emailUnsubscribedAll === undefined &&
      ALL_EMAIL_PREF_KEYS.some((key: string) => (notifications as any)[key] === true)
    ) {
      merged.emailUnsubscribedAll = false;
    }
    updateData.notificationPreferences = merged;
  }

  // Merge privacy preferences (excluding profilePublic which is handled via DjProfile)
  if (privacy !== undefined) {
    const { profilePublic, ...restPrivacy } = privacy;
    const existing = (currentUser.privacyPreferences as Record<string, boolean>) || {};
    updateData.privacyPreferences = { ...existing, ...restPrivacy };

    // If profilePublic is provided and user has a DJ profile, update DjProfile.isPublic
    if (profilePublic !== undefined && currentUser.djProfile?.id) {
      await prisma.djProfile.update({
        where: { id: currentUser.djProfile.id },
        data: { isPublic: profilePublic },
      });
    }
  }

  // Update user preferences
  if (Object.keys(updateData).length > 0) {
    await prisma.user.update({
      where: { id: userId },
      data: updateData,
    });
  }

  return ok(res, { message: 'Settings updated' });
}));

/* ─────────────────── Email Unsubscribe Endpoints (Public, Token-Signed) ─────────────────── */

async function findUserByUnsubscribePayload(payload: { email: string; userId?: string }) {
  if (payload.userId) {
    const byId = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true, notificationPreferences: true },
    });
    if (byId) return byId;
  }
  return prisma.user.findFirst({
    where: { email: { equals: payload.email, mode: 'insensitive' } },
    select: { id: true, email: true, notificationPreferences: true },
  });
}

// GET /api/users/unsubscribe?token=... - Inspect unsubscribe status (safe GET, does not mutate)
router.get('/unsubscribe', asyncHandler(async (req, res) => {
  const token = String(req.query?.token || '').trim();
  const payload = verifyUnsubscribeToken(token);
  if (!payload) {
    return fail(res, 400, 'Invalid or expired unsubscribe link');
  }

  const user = await findUserByUnsubscribePayload(payload);
  const prefs: Record<string, any> = (user?.notificationPreferences as any) || {};

  return ok(res, {
    emailMasked: maskEmail(payload.email),
    category: payload.category,
    unsubscribedAll: prefs.emailUnsubscribedAll === true,
    marketingUnsubscribed: prefs.emailUnsubscribedAll === true || prefs.emailMarketing === false,
  });
}));

// POST /api/users/unsubscribe - One-click RFC 8058 & web unsubscribe via signed token
router.post('/unsubscribe', asyncHandler(async (req, res) => {
  const token = String(req.body?.token || req.query?.token || '').trim();
  const payload = verifyUnsubscribeToken(token);
  if (!payload) {
    return fail(res, 400, 'Invalid or expired unsubscribe link');
  }

  const rawScope = String(req.body?.scope || req.query?.scope || '').trim().toLowerCase();
  const scope: 'all' | 'marketing' = rawScope === 'marketing' ? 'marketing' : 'all';

  const user = await findUserByUnsubscribePayload(payload);
  if (user) {
    const nextPrefs = applyUnsubscribePreferences(user.notificationPreferences as any, scope);
    await prisma.user.update({
      where: { id: user.id },
      data: { notificationPreferences: nextPrefs },
    });
  }

  return ok(
    res,
    {
      unsubscribed: true,
      scope,
      emailMasked: maskEmail(payload.email),
    },
    scope === 'marketing'
      ? 'You have been unsubscribed from Deck Salone marketing and promotional emails.'
      : 'You have been unsubscribed from non-essential Deck Salone emails.'
  );
}));

// POST /api/users/resubscribe - Undo unsubscribe using the same signed email token
router.post('/resubscribe', asyncHandler(async (req, res) => {
  const token = String(req.body?.token || req.query?.token || '').trim();
  const payload = verifyUnsubscribeToken(token);
  if (!payload) {
    return fail(res, 400, 'Invalid or expired unsubscribe link');
  }

  const user = await findUserByUnsubscribePayload(payload);
  if (user) {
    const nextPrefs = applyResubscribePreferences(user.notificationPreferences as any);
    await prisma.user.update({
      where: { id: user.id },
      data: { notificationPreferences: nextPrefs },
    });
  }

  return ok(
    res,
    {
      unsubscribed: false,
      emailMasked: maskEmail(payload.email),
    },
    'You have been re-subscribed to Deck Salone emails.'
  );
}));

// GET /api/users/public/:username - Public user profile lookup (no auth required)
// NOTE: Also mounted at server-level as /api/users/public/:username
router.get('/public/:username', async (req, res) => {
  try {
    const username = (req.params.username || '').toLowerCase();
    const user = await prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        name: true,
        bio: true,
        location: true,
        avatar: true,
        favoriteGenres: true,
        role: true,
        createdAt: true,
        djProfile: {
          select: {
            id: true,
            stageName: true,
            bio: true,
            avatar: true,
            city: true,
            community: true,
            country: true,
            isPublic: true,
            subscriptionTier: true,
            verified: true,
            user: { select: { username: true } },
          },
        },
      },
    });

    if (!user) {
      return fail(res, 404, 'User not found');
    }

    return ok(res, {
        ...user,
        djProfile: user.role === 'DJ' && user.djProfile?.isPublic ? user.djProfile : null,
      });
  } catch (error) {
    console.error('[users.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// Valid platform subscription plan identifiers sent by the frontend
const VALID_PLANS = ['pro', 'pro_annual', 'legend', 'legend_annual'];

// GET /api/users/subscription/status - Current user's platform subscription status
router.get('/subscription/status', authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const [user, latestRequest] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          subscriptionTier: true,
          subscriptionActivatedAt: true,
          subscriptionExpiresAt: true,
        },
      }),
      prisma.proSubscriptionRequest.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          plan: true,
          amount: true,
          currency: true,
          status: true,
          adminNote: true,
          reviewedAt: true,
          createdAt: true,
        },
      }),
    ]);

    if (!user) {
      return fail(res, 404, 'User not found');
    }

    return ok(res, {
        tier: user.subscriptionTier || 'free',
        activatedAt: user.subscriptionActivatedAt,
        expiresAt: user.subscriptionExpiresAt,
        latestRequest,
      });
  } catch (error) {
    console.error('[User Subscription Status API] Error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// POST /api/users/subscription/request - Upgrade listener/user/DJ to Pro or Pro+
router.post('/subscription/request', authMiddleware, purchaseLimiter, uploadDocument.single('proof'), async (req, res) => {
  try {
    const userId = req.user.id;
    const { plan, amount, currency = 'SLE', paymentReference } = req.body;

    if (!plan || !VALID_PLANS.includes(plan)) {
      return fail(res, 400, `Plan is required and must be one of: ${VALID_PLANS.join(', ')}`);
    }

    // PAY-4: expected amount comes from the single subscription config
    // (previously hardcoded 100/150 monthly, 1000/1500 annual here).
    const subscriptionConfig = await getSubscriptionConfig();
    const expectedAmount = getExpectedPlanAmount(subscriptionConfig, plan);

    const parsedAmount = parseFloat(amount);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      return fail(res, 400, 'Valid amount is required');
    }

    if (parsedAmount !== expectedAmount) {
      return fail(res, 400, `Amount does not match selected plan. Expected SLE ${expectedAmount} for ${plan}`);
    }

    if (!paymentReference && !req.file) {
      return fail(res, 400, 'Please provide a payment screenshot or transaction reference');
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { djProfile: true },
    });

    if (!user) {
      return fail(res, 404, 'User not found');
    }

    // Platform subscriptions are only for DJs. Fans and listeners are always free.
    if (user.role !== 'DJ') {
      return fail(res, 403, 'Subscriptions are only available for DJ accounts. Fans can stream and download for free.');
    }

    // PAY-8: check for a duplicate pending request BEFORE uploading the proof
    // file so a 409 does not orphan the uploaded storage object.
    const existingPending = await prisma.proSubscriptionRequest.findFirst({
      where: { userId: user.id, status: 'pending' },
    });
    if (existingPending) {
      return fail(res, 409, 'You already have a pending subscription request. Please wait for admin approval.', { data: existingPending });
    }

    let proofUrl = req.body.paymentProofUrl || '';
    if (req.file) {
      proofUrl = await uploadBuffer(req.file.buffer, 'subscription-proofs', {
        ext: extFromMime(req.file.mimetype, req.file.originalname),
        contentType: req.file.mimetype,
      });
    } else if (proofUrl && typeof isSafeUploadUrl === 'function' && !isSafeUploadUrl(proofUrl)) {
      return fail(res, 400, 'Invalid payment proof URL');
    }

    const djId = user.djProfile?.id || null;

    const subRequest = await prisma.proSubscriptionRequest.create({
      data: {
        djId,
        userId: user.id,
        plan,
        amount: parsedAmount,
        currency,
        proofUrl: proofUrl || 'manual_reference_attached',
        status: 'pending',
        adminNote: paymentReference ? `Reference: ${paymentReference}` : null,
      },
    });

    return ok(res, subRequest, 'Upgrade request submitted successfully! Your subscription is pending admin confirmation.');
  } catch (error) {
    console.error('[User Subscription Request API] Error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// POST /api/users/subscription/cancel - Cancel active subscription or pending upgrade request
router.post('/subscription/cancel', authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const cancelPendingOnly = Boolean(req.body?.cancelPendingOnly);

    const [user, dj] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          subscriptionTier: true,
          subscriptionActivatedAt: true,
          subscriptionExpiresAt: true,
        },
      }),
      prisma.djProfile.findUnique({
        where: { userId },
        select: {
          id: true,
          stageName: true,
          isPro: true,
          subscriptionTier: true,
          subscriptionActivatedAt: true,
          subscriptionExpiresAt: true,
        },
      }),
    ]);

    if (!user) {
      return fail(res, 404, 'User not found');
    }

    const requestOwnerFilter = dj ? { OR: [{ userId }, { djId: dj.id }] } : { userId };

    const pendingRequests = await prisma.proSubscriptionRequest.findMany({
      where: {
        ...requestOwnerFilter,
        status: 'pending',
      },
      orderBy: { createdAt: 'desc' },
    });

    if (cancelPendingOnly) {
      if (pendingRequests.length === 0) {
        return fail(res, 400, 'No pending subscription request to cancel');
      }

      await prisma.proSubscriptionRequest.updateMany({
        where: {
          id: { in: pendingRequests.map((r: any) => r.id) },
          status: 'pending',
        },
        data: {
          status: 'cancelled',
          adminNote: 'Cancelled by user',
          reviewedAt: new Date(),
        },
      });

      const subState = getSubscriptionState(dj || user);
      const paidActive = subState === 'active' || subState === 'grace';
      const latestRequest = await prisma.proSubscriptionRequest.findFirst({
        where: { ...requestOwnerFilter, NOT: { proofUrl: 'restorable_snapshot' } },
        orderBy: { createdAt: 'desc' },
      });

      return ok(
        res,
        {
          cancelled: true,
          cancelledPendingOnly: true,
          isPro: paidActive ? Boolean(dj?.isPro || dj?.subscriptionTier === 'pro' || dj?.subscriptionTier === 'legend') : false,
          tier: paidActive ? (dj?.subscriptionTier || user.subscriptionTier || 'free') : 'free',
          subscriptionState: subState,
          activatedAt: dj?.subscriptionActivatedAt || user.subscriptionActivatedAt || null,
          expiresAt: dj?.subscriptionExpiresAt || user.subscriptionExpiresAt || null,
          latestRequest: latestRequest || null,
        },
        'Pending subscription request cancelled.'
      );
    }

    const djSubState = getSubscriptionState(dj);
    const userSubState = getSubscriptionState(user);
    const hasActivePaid =
      djSubState === 'active' ||
      djSubState === 'grace' ||
      userSubState === 'active' ||
      userSubState === 'grace';

    if (!hasActivePaid && pendingRequests.length === 0) {
      return fail(res, 400, 'You do not have an active subscription or pending request to cancel');
    }

    if (pendingRequests.length > 0) {
      await prisma.proSubscriptionRequest.updateMany({
        where: {
          id: { in: pendingRequests.map((r: any) => r.id) },
          status: 'pending',
        },
        data: {
          status: 'cancelled',
          adminNote: 'Cancelled by user',
          reviewedAt: new Date(),
        },
      });
    }

    if (hasActivePaid) {
      const activeTier =
        dj?.subscriptionTier && dj.subscriptionTier !== 'free'
          ? dj.subscriptionTier
          : user.subscriptionTier && user.subscriptionTier !== 'free'
          ? user.subscriptionTier
          : 'pro';
      const currentActivatedAt =
        dj?.subscriptionActivatedAt || user.subscriptionActivatedAt || new Date();
      const currentExpiresAt =
        dj?.subscriptionExpiresAt !== undefined
          ? dj.subscriptionExpiresAt
          : user.subscriptionExpiresAt !== undefined
          ? user.subscriptionExpiresAt
          : addMonths(new Date(currentActivatedAt), 1);

      const existingApproved = await prisma.proSubscriptionRequest.findFirst({
        where: {
          ...requestOwnerFilter,
          status: 'approved',
        },
        orderBy: { createdAt: 'desc' },
      });

      const snapshotMeta = JSON.stringify({
        originalExpiresAt: currentExpiresAt ? new Date(currentExpiresAt).toISOString() : null,
        originalActivatedAt: new Date(currentActivatedAt).toISOString(),
        cancelledAt: new Date().toISOString(),
      });

      if (existingApproved) {
        try {
          await prisma.proSubscriptionRequest.update({
            where: { id: existingApproved.id },
            data: { adminNote: snapshotMeta },
          });
        } catch {}
      } else {
        try {
          await prisma.proSubscriptionRequest.create({
            data: {
              djId: dj?.id || null,
              userId,
              plan: activeTier,
              amount: 0,
              currency: 'SLE',
              paymentMethod: 'Restorable Plan',
              proofUrl: 'restorable_snapshot',
              status: 'approved',
              reviewedAt: new Date(currentActivatedAt),
              adminNote: snapshotMeta,
            },
          });
        } catch {}
      }

      await resetSubscriptionFeatures(userId);
      await invalidateUserAuthCache(userId);

      try {
        await prisma.notification.create({
          data: {
            userId,
            type: 'SUBSCRIPTION_STATUS',
            title: 'Subscription Cancelled',
            body: 'Your subscription has been cancelled and your account is now on the Free plan. You can restore an active purchase or upgrade again anytime.',
            actionUrl: '/dashboard/subscription',
          },
        });
      } catch {}
    }

    const latestRequest = await prisma.proSubscriptionRequest.findFirst({
      where: { ...requestOwnerFilter, NOT: { proofUrl: 'restorable_snapshot' } },
      orderBy: { createdAt: 'desc' },
    });

    return ok(
      res,
      {
        cancelled: true,
        isPro: false,
        tier: 'free',
        subscriptionState: 'none',
        activatedAt: null,
        expiresAt: null,
        latestRequest: latestRequest || null,
      },
      hasActivePaid
        ? 'Your subscription has been cancelled.'
        : 'Your pending subscription request has been cancelled.'
    );
  } catch (error) {
    console.error('[users.ts] Cancel subscription error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// POST /api/users/subscription/restore - Restore an active subscription purchase
router.post('/subscription/restore', authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const now = new Date();

    const [user, dj] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          subscriptionTier: true,
          subscriptionActivatedAt: true,
          subscriptionExpiresAt: true,
        },
      }),
      prisma.djProfile.findUnique({
        where: { userId },
        select: {
          id: true,
          stageName: true,
          isPro: true,
          subscriptionTier: true,
          subscriptionActivatedAt: true,
          subscriptionExpiresAt: true,
        },
      }),
    ]);

    if (!user) {
      return fail(res, 404, 'User not found');
    }

    const requestOwnerFilter = dj ? { OR: [{ userId }, { djId: dj.id }] } : { userId };

    const [latestPayPal, latestApprovedRequest, latestVisibleRequest] = await Promise.all([
      prisma.payPalPayment.findFirst({
        where: {
          userId,
          purpose: 'SUBSCRIPTION',
          status: 'CAPTURED',
        },
        orderBy: [{ capturedAt: 'desc' }, { createdAt: 'desc' }],
      }),
      prisma.proSubscriptionRequest.findFirst({
        where: {
          ...requestOwnerFilter,
          status: 'approved',
        },
        orderBy: [{ reviewedAt: 'desc' }, { createdAt: 'desc' }],
      }),
      prisma.proSubscriptionRequest.findFirst({
        where: {
          ...requestOwnerFilter,
          NOT: { proofUrl: 'restorable_snapshot' },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    type CandidatePurchase = {
      plan: string;
      activatedAt: Date;
      expiresAt: Date | null;
      source: string;
    };

    const candidates: CandidatePurchase[] = [];

    // 1. Check if User or DJ profile already has an active subscription
    const djState = getSubscriptionState(dj, now);
    if ((djState === 'active' || djState === 'grace') && dj) {
      candidates.push({
        plan: dj.subscriptionTier && dj.subscriptionTier !== 'free' ? dj.subscriptionTier : 'pro',
        activatedAt: dj.subscriptionActivatedAt ? new Date(dj.subscriptionActivatedAt) : now,
        expiresAt: dj.subscriptionExpiresAt ? new Date(dj.subscriptionExpiresAt) : null,
        source: 'profile',
      });
    }

    const userState = getSubscriptionState(user, now);
    if (userState === 'active' || userState === 'grace') {
      candidates.push({
        plan: user.subscriptionTier && user.subscriptionTier !== 'free' ? user.subscriptionTier : 'pro',
        activatedAt: user.subscriptionActivatedAt ? new Date(user.subscriptionActivatedAt) : now,
        expiresAt: user.subscriptionExpiresAt ? new Date(user.subscriptionExpiresAt) : null,
        source: 'user',
      });
    }

    // 2. Check latest captured PayPal subscription payment
    if (latestPayPal && latestPayPal.plan) {
      const activatedAt = new Date(latestPayPal.capturedAt || latestPayPal.createdAt);
      const months = String(latestPayPal.plan).includes('annual') ? 12 : 1;
      const expiresAt = addMonths(activatedAt, months);
      if (expiresAt.getTime() > now.getTime()) {
        candidates.push({
          plan: latestPayPal.plan,
          activatedAt,
          expiresAt,
          source: 'paypal',
        });
      }
    }

    // 3. Check latest approved ProSubscriptionRequest
    if (latestApprovedRequest && latestApprovedRequest.plan) {
      let activatedAt = new Date(latestApprovedRequest.reviewedAt || latestApprovedRequest.createdAt);
      const months = String(latestApprovedRequest.plan).includes('annual') ? 12 : 1;
      let expiresAt: Date | null = addMonths(activatedAt, months);
      let hasExplicitLifetime = false;

      if (latestApprovedRequest.adminNote && latestApprovedRequest.adminNote.startsWith('{')) {
        try {
          const parsedNote = JSON.parse(latestApprovedRequest.adminNote);
          if (parsedNote.originalActivatedAt) {
            activatedAt = new Date(parsedNote.originalActivatedAt);
          }
          if (parsedNote.originalExpiresAt === null) {
            expiresAt = null;
            hasExplicitLifetime = true;
          } else if (parsedNote.originalExpiresAt) {
            expiresAt = new Date(parsedNote.originalExpiresAt);
          }
        } catch {
          // Ignore parse errors
        }
      }

      if (hasExplicitLifetime || (expiresAt && expiresAt.getTime() > now.getTime())) {
        candidates.push({
          plan: latestApprovedRequest.plan,
          activatedAt,
          expiresAt,
          source: 'request',
        });
      }
    }

    if (candidates.length === 0) {
      const hasPendingRequest = latestVisibleRequest?.status === 'pending';
      return ok(
        res,
        {
          restored: false,
          hasPendingRequest,
          isPro: false,
          tier: 'free',
          subscriptionState: 'none',
          activatedAt: null,
          expiresAt: null,
          latestRequest: latestVisibleRequest || null,
        },
        hasPendingRequest
          ? 'Your subscription request is currently pending admin verification.'
          : 'No active subscription purchases found to restore.'
      );
    }

    candidates.sort((a, b) => {
      const aTime = a.expiresAt === null ? Number.MAX_SAFE_INTEGER : a.expiresAt.getTime();
      const bTime = b.expiresAt === null ? Number.MAX_SAFE_INTEGER : b.expiresAt.getTime();
      return bTime - aTime;
    });

    const best = candidates[0];
    const normalizedPlan = String(best.plan).includes('legend') ? 'legend' : 'pro';
    const wasAlreadyActive =
      (djState === 'active' || djState === 'grace') &&
      dj?.subscriptionTier === normalizedPlan &&
      dj?.isPro === true;

    await activateSubscriptionFeatures(userId, best.plan, {
      activatedAt: best.activatedAt,
      expiresAt: best.expiresAt,
    });
    await invalidateUserAuthCache(userId);

    if (!wasAlreadyActive) {
      await prisma.notification.create({
        data: {
          userId,
          type: 'SUBSCRIPTION_STATUS',
          title: 'Subscription Restored',
          body: `Your ${normalizedPlan === 'legend' ? 'Pro+ VIP' : 'Pro'} subscription has been restored!`,
          actionUrl: '/dashboard/subscription',
        },
      }).catch(() => {});
    }

    const updatedDj = dj
      ? await prisma.djProfile.findUnique({
          where: { userId },
          select: {
            id: true,
            isPro: true,
            subscriptionTier: true,
            subscriptionActivatedAt: true,
            subscriptionExpiresAt: true,
          },
        })
      : null;

    const updatedState = getSubscriptionState(updatedDj || { subscriptionTier: normalizedPlan, subscriptionExpiresAt: best.expiresAt, isPro: true });

    return ok(
      res,
      {
        restored: true,
        alreadyActive: wasAlreadyActive,
        isPro: true,
        tier: normalizedPlan,
        subscriptionState: updatedState,
        activatedAt: best.activatedAt,
        expiresAt: best.expiresAt,
        latestRequest: latestVisibleRequest || null,
      },
      wasAlreadyActive
        ? 'Your subscription is active and all features are synced.'
        : `Your ${normalizedPlan === 'legend' ? 'Pro+ VIP' : 'Pro'} subscription has been restored!`
    );
  } catch (error) {
    console.error('[users.ts] Restore subscription error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// GET /api/users/:username - Public user profile by username (MUST be last GET route)
router.get('/:username', asyncHandler(async (req, res) => {
  const username = req.params.username.toLowerCase();
  const user = await prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      name: true,
      bio: true,
      location: true,
      avatar: true,
      favoriteGenres: true,
      role: true,
      createdAt: true,
      djProfile: {
        select: {
          id: true,
          stageName: true,
          bio: true,
          avatar: true,
          city: true,
          community: true,
          country: true,
          isPublic: true,
          subscriptionTier: true,
          verified: true,
          user: { select: { username: true } },
        },
      },
    },
  });

  if (!user) {
    return fail(res, 404, 'User not found');
  }

  const publicUser = {
    ...user,
    djProfile: user.role === 'DJ' && user.djProfile?.isPublic ? user.djProfile : null,
  };

  return ok(res, publicUser);
}));

module.exports = router;
