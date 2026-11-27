const express = require('express');
const { prisma } = require('../utils/prisma');
const _loggerMod = require('../utils/logger');
const logger = _loggerMod.logger || _loggerMod.default || _loggerMod;
const { ok, fail } = require('../utils/response');
const { toPublicAudioUrl } = require('../utils/mixAudio');

const router = express.Router();

// GET /api/official-playlists - List published official playlists
router.get('/', async (req: any, res: any) => {
  try {
    const featuredOnly = req.query.featured === 'true';
    const where: any = { isPublished: true };
    if (featuredOnly) where.isFeatured = true;

    const playlists = await prisma.officialPlaylist.findMany({
      where,
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      include: {
        items: {
          where: {
            mix: { isPublic: true },
          },
          take: 4,
          orderBy: { position: 'asc' },
          include: {
            mix: {
              select: {
                id: true,
                title: true,
                coverImage: true,
                audioUrl: true,
                duration: true,
                genre: true,
                plays: true,
                likes: true,
                isPublic: true,
                dj: { select: { id: true, stageName: true, avatar: true } },
              },
            },
          },
        },
        _count: { select: { items: true } },
      },
    });

    return ok(res, playlists.map((pl: any) => ({
      ...pl,
      items: (pl.items || []).map((it: any) =>
        it?.mix ? { ...it, mix: toPublicAudioUrl(it.mix) } : it
      ),
    })));
  } catch (error: any) {
    logger.error('Error fetching official playlists:', error.message);
    return fail(res, 500, 'Failed to load official playlists');
  }
});

// GET /api/official-playlists/:slug - Get single official playlist by slug
router.get('/:slug', async (req: any, res: any) => {
  try {
    const { slug } = req.params;
    const playlist = await prisma.officialPlaylist.findFirst({
      where: {
        OR: [{ slug }, { id: slug }],
        isPublished: true,
      },
      include: {
        items: {
          where: {
            mix: { isPublic: true },
          },
          orderBy: { position: 'asc' },
          include: {
            mix: {
              include: {
                dj: {
                  select: {
                    id: true,
                    stageName: true,
                    avatar: true,
                    city: true,
                    verified: true,
                    user: { select: { username: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!playlist) {
      return fail(res, 404, 'Official playlist not found');
    }

    return ok(res, {
      ...playlist,
      items: (playlist.items || []).map((it: any) =>
        it?.mix ? { ...it, mix: toPublicAudioUrl(it.mix) } : it
      ),
    });
  } catch (error: any) {
    logger.error('Error fetching official playlist detail:', error.message);
    return fail(res, 500, 'Failed to load official playlist details');
  }
});

module.exports = router;
