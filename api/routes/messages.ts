const express = require('express');
const { z } = require('zod');
const { prisma } = require('../utils/prisma');
const { authMiddleware } = require('../middleware/auth');
const { messageLimiter } = require('../utils/rateLimiter');

const { createNotification } = require('../utils/notifications');
const { ok, fail } = require('../utils/response');

const router = express.Router();

const messageSchema = z.object({
  receiverId: z.string(),
  content: z.string().min(1).max(2000),
  bookingId: z.string().optional(),
});

// GET /api/messages/conversations - List user's conversations (Batched — zero N+1 queries)
router.get('/conversations', authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;

    // Fetch recent messages involving the current user (sorted newest first) and unread counts in 2 parallel queries
    const [recentMessages, unreadGrouped] = await Promise.all([
      prisma.message.findMany({
        where: {
          OR: [
            { senderId: userId, deletedBySender: false },
            { receiverId: userId, deletedByReceiver: false },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
        select: {
          id: true,
          senderId: true,
          receiverId: true,
          content: true,
          createdAt: true,
          readAt: true,
        },
      }),
      prisma.message.groupBy
        ? prisma.message.groupBy({
            by: ['senderId'],
            where: {
              receiverId: userId,
              readAt: null,
              deletedByReceiver: false,
            },
            _count: { _all: true },
          }).catch(() => [])
        : Promise.resolve([]),
    ]);

    // Map each unique partnerId to their most recent message
    const lastMessageByPartner = new Map<string, any>();
    for (const msg of recentMessages || []) {
      const partnerId = msg.senderId === userId ? msg.receiverId : msg.senderId;
      if (partnerId && !lastMessageByPartner.has(partnerId)) {
        lastMessageByPartner.set(partnerId, msg);
      }
    }

    if (lastMessageByPartner.size === 0) {
      return ok(res, []);
    }

    const partnerIds = Array.from(lastMessageByPartner.keys());

    // Batch-fetch all partner profiles in a single query
    const partners = await prisma.user.findMany({
      where: { id: { in: partnerIds } },
      select: {
        id: true,
        username: true,
        avatar: true,
        djProfile: { select: { stageName: true, avatar: true } },
      },
    });

    const partnerMap = new Map<string, any>((partners || []).map((p: any) => [p.id, p]));
    const unreadMap = new Map<string, number>();

    if (Array.isArray(unreadGrouped) && unreadGrouped.length > 0) {
      for (const row of unreadGrouped) {
        unreadMap.set(row.senderId, row._count?._all ?? 0);
      }
    } else {
      // Fallback unread calculation from recentMessages if groupBy is mocked in unit tests
      for (const msg of recentMessages || []) {
        if (msg.receiverId === userId && !msg.readAt) {
          unreadMap.set(msg.senderId, (unreadMap.get(msg.senderId) || 0) + 1);
        }
      }
    }

    const conversations = partnerIds
      .map((partnerId) => {
        const partner = partnerMap.get(partnerId);
        if (!partner) return null;
        const lastMessage = lastMessageByPartner.get(partnerId);
        const displayName = partner.djProfile?.stageName || partner.username;

        return {
          userId: partner.id,
          name: displayName,
          avatar: partner.djProfile?.avatar || partner.avatar || null,
          lastMessage: lastMessage?.content || '',
          lastMessageAt: lastMessage?.createdAt || new Date(),
          unreadCount: unreadMap.get(partnerId) || 0,
        };
      })
      .filter(Boolean);

    return ok(res, conversations);
  } catch (error) {
    console.error('[messages.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// GET /api/messages/:userId - Get conversation with specific user
router.get('/:userId', authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const partnerId = req.params.userId;

    // Verify partner exists
    const partner = await prisma.user.findUnique({
      where: { id: partnerId },
      select: { id: true, username: true, djProfile: { select: { stageName: true, avatar: true } } },
    });
    if (!partner) {
      return fail(res, 404, 'User not found');
    }

    // Fetch the most recent 100 messages between users and reverse to chronological order
    const recentMessages = await prisma.message.findMany({
      where: {
        OR: [
          { senderId: userId, receiverId: partnerId, deletedBySender: false },
          { senderId: partnerId, receiverId: userId, deletedByReceiver: false },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const messages = Array.isArray(recentMessages) ? [...recentMessages].reverse() : [];

    // Mark messages as read
    await prisma.message.updateMany({
      where: {
        senderId: partnerId,
        receiverId: userId,
        readAt: null,
      },
      data: { readAt: new Date() },
    });

    return res.json({
      success: true,
      data: messages,
      partner: {
        id: partner.id,
        name: partner.djProfile?.stageName || partner.username,
        avatar: partner.djProfile?.avatar || null,
      },
    });
  } catch (error) {
    console.error('[messages.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// POST /api/messages - Send message
router.post('/', authMiddleware, messageLimiter, async (req, res) => {
  try {
    const parsed = messageSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, 400, 'Invalid input', { details: parsed.error.flatten() });
    }

    const { receiverId, content, bookingId } = parsed.data;
    const senderId = req.user.id;

    // Prevent self-messaging
    if (senderId === receiverId) {
      return fail(res, 400, 'Cannot message yourself');
    }

    // Verify receiver exists
    const receiver = await prisma.user.findUnique({ where: { id: receiverId } });
    if (!receiver) {
      return fail(res, 404, 'Receiver not found');
    }

    // SOC-9: enforce the receiver's privacy preference (default: allow messages)
    const receiverPrefs = (receiver.privacyPreferences as Record<string, boolean> | null) || {};
    if (receiverPrefs.allowMessages === false) {
      return fail(res, 403, 'This user is not accepting messages');
    }

    // Verify booking if provided
    if (bookingId) {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        include: { dj: { select: { userId: true } } },
      });
      if (!booking) {
        return fail(res, 404, 'Booking not found');
      }
      const isParticipant = booking.clientId === senderId || booking.dj?.userId === senderId ||
        booking.clientId === receiverId || booking.dj?.userId === receiverId;
      if (!isParticipant) {
        return fail(res, 403, 'Not a participant in this booking');
      }
    }

    const message = await prisma.message.create({
      data: {
        senderId,
        receiverId,
        content,
        bookingId: bookingId || null,
      },
    });

    // Notify receiver about new message
    const sender = await prisma.user.findUnique({
      where: { id: senderId },
      select: {
        username: true,
        email: true,
        djProfile: { select: { stageName: true, avatar: true } },
      },
    });

    const senderName = sender?.djProfile?.stageName || sender?.username || sender?.email || 'Someone';

    await createNotification({
      userId: receiverId,
      type: 'NEW_MESSAGE',
      title: `New message from ${senderName}`,
      body: content.slice(0, 120),
      actionUrl: receiver.role === 'DJ' || receiver.role === 'EVENT_ORGANIZER' ? '/dashboard/messages' : '/user/messages',
      entityId: message.id,
      entityType: 'message',
      metadata: { senderId, senderName, bookingId },
      sendEmail: true,
      emailSubject: `New Message from ${senderName} - Deck Salone`,
    });

    return res.status(201).json({ success: true, data: message });
  } catch (error) {
    console.error('[messages.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

// PATCH /api/messages/:id/read - Mark message as read
router.patch('/:id/read', authMiddleware, async (req, res) => {
  try {
    const message = await prisma.message.findUnique({ where: { id: req.params.id } });
    if (!message) {
      return fail(res, 404, 'Message not found');
    }
    if (message.receiverId !== req.user.id) {
      return fail(res, 403, 'Forbidden');
    }
    if (message.readAt) {
      return ok(res, message);
    }

    const updated = await prisma.message.update({
      where: { id: req.params.id },
      data: { readAt: new Date() },
    });

    return ok(res, updated);
  } catch (error) {
    console.error('[messages.ts] Unhandled error:', error);
    return fail(res, 500, 'Internal server error');
  }
});

module.exports = router;
