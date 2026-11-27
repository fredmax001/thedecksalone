import express from 'express';
import { z } from 'zod';
import { prisma } from '../utils/prisma';
import { authMiddleware, invalidateUserAuthCache } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { ok, fail } from '../utils/response';
import { getPlatformConfig } from '../utils/platformConfig';
const { isAfricanCountry } = require('../utils/africanCountries');
const { uploadAvatar } = require('../utils/upload');
const { processAvatar } = require('../utils/imageProcessor');
const { uploadBuffer, isSafeUploadUrl } = require('../utils/storage');
import {
  SupportedOnboardingRole,
  normalizeUserRoles,
  validateOrganiserProfileCompleteness,
  validateDjProfileCompleteness,
  computeOnboardingStatus,
  loadUserOnboardingStatus,
} from '../utils/onboarding';
import { trackEvent } from '../services/trackingService';

const router = express.Router();

router.use(authMiddleware);

function parseStringArray(val: unknown): string[] | undefined {
  if (val === undefined) return undefined;
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((v) => String(v).trim()).filter(Boolean);
      } catch {
        // fall through
      }
    }
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
}

// GET /api/onboarding/status — Fetch authenticated user's multi-role onboarding status & checklists
router.get(
  '/status',
  asyncHandler(async (req: any, res: any) => {
    const userId = req.user.id;
    let user = await prisma.user.findUnique({
      where: { id: userId },
      include: { djProfile: true },
    });

    if (!user) {
      return fail(res, 404, 'User not found');
    }

    if (!user.onboardingStartedAt && prisma.user?.update) {
      try {
        user = await prisma.user.update({
          where: { id: userId },
          data: { onboardingStartedAt: new Date() },
          include: { djProfile: true },
        });
      } catch {
        // Non-fatal if mocked in unit test
      }
      trackEvent({
        userId,
        eventType: 'user_onboarding_started',
        entityType: 'ONBOARDING',
        metadata: { primaryRole: user.role, roles: normalizeUserRoles(user, user.djProfile) },
      }).catch(() => {});
    }

    const status = await loadUserOnboardingStatus(userId);
    return ok(res, status);
  })
);

const selectRolesSchema = z.object({
  roles: z
    .array(z.enum(['USER', 'DJ', 'EVENT_ORGANIZER']))
    .min(1, 'Select at least one role'),
  primaryRole: z.enum(['USER', 'DJ', 'EVENT_ORGANIZER']).optional(),
  stageName: z.string().max(100).optional(),
  organizationName: z.string().max(120).optional(),
});

// POST /api/onboarding/roles — Save selected roles (supports multi-role on one account without duplicate accounts)
router.post(
  '/roles',
  asyncHandler(async (req: any, res: any) => {
    const parsed = selectRolesSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, 400, 'Invalid role selection', parsed.error.issues);
    }

    const userId = req.user.id;
    const existingUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { djProfile: true },
    });
    if (!existingUser) {
      return fail(res, 404, 'User not found');
    }

    const requestedRoles = new Set<SupportedOnboardingRole>(['USER', ...parsed.data.roles]);
    for (const existingRole of normalizeUserRoles(existingUser, existingUser.djProfile)) {
      requestedRoles.add(existingRole);
    }

    // Check platform feature toggle if user is newly requesting EVENT_ORGANIZER
    const alreadyOrganiser =
      existingUser.role === 'EVENT_ORGANIZER' ||
      (Array.isArray(existingUser.roles) && existingUser.roles.includes('EVENT_ORGANIZER'));
    if (requestedRoles.has('EVENT_ORGANIZER') && !alreadyOrganiser) {
      const platformConfig = await getPlatformConfig();
      if (!platformConfig.eventOrganizerEnabled) {
        return fail(res, 403, 'Event Organiser registration is currently disabled by administrator');
      }
    }

    // Determine primary active role (preserve staff roles if an admin tests onboarding)
    const isStaffRole = !['USER', 'DJ', 'EVENT_ORGANIZER'].includes(existingUser.role);
    let nextPrimaryRole: SupportedOnboardingRole = 'USER';
    if (parsed.data.primaryRole && requestedRoles.has(parsed.data.primaryRole)) {
      nextPrimaryRole = parsed.data.primaryRole;
    } else if (parsed.data.roles.includes('EVENT_ORGANIZER')) {
      nextPrimaryRole = 'EVENT_ORGANIZER';
    } else if (parsed.data.roles.includes('DJ')) {
      nextPrimaryRole = 'DJ';
    }

    const rolesArray = Array.from(requestedRoles);
    const prevState =
      existingUser.onboardingState && typeof existingUser.onboardingState === 'object'
        ? (existingUser.onboardingState as Record<string, any>)
        : {};

    const nextState = {
      ...prevState,
      roleSelectedAt: new Date().toISOString(),
      selectedRoles: rolesArray,
      activeOnboardingRole: nextPrimaryRole,
    };

    const runUpdate = async (tx: any) => {
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          role: isStaffRole ? existingUser.role : nextPrimaryRole,
          roles: rolesArray,
          onboardingStartedAt: existingUser.onboardingStartedAt || new Date(),
          onboardingState: nextState,
        },
      });

      // Provision DjProfile if DJ or EVENT_ORGANIZER is selected and none exists yet
      let djProfile = existingUser.djProfile;
      if ((requestedRoles.has('DJ') || requestedRoles.has('EVENT_ORGANIZER')) && !djProfile && tx.djProfile?.create) {
        const isOnlyOrganiser = requestedRoles.has('EVENT_ORGANIZER') && !requestedRoles.has('DJ');
        const defaultStageName = (
          parsed.data.stageName ||
          parsed.data.organizationName ||
          existingUser.name ||
          existingUser.username ||
          (isOnlyOrganiser ? 'Event Organiser' : 'DJ')
        ).trim();

        djProfile = await tx.djProfile.create({
          data: {
            userId,
            stageName: defaultStageName,
            fullName: (existingUser.name || defaultStageName).trim(),
            country: 'Sierra Leone',
            city: existingUser.location || 'Freetown',
            genres: Array.isArray(existingUser.favoriteGenres) ? existingUser.favoriteGenres : [],
            isPublic: !isOnlyOrganiser,
            canReceivePayments: true,
            canViewAnalytics: true,
          },
        });
      } else if (djProfile && requestedRoles.has('DJ') && !djProfile.isPublic && tx.djProfile?.update) {
        // User who was previously an organiser also enabled DJ role — make their DJ profile public
        djProfile = await tx.djProfile.update({
          where: { id: djProfile.id },
          data: { isPublic: true },
        });
      }

      return { updatedUser, djProfile };
    };

    if (typeof prisma.$transaction === 'function') {
      await prisma.$transaction(runUpdate);
    } else {
      await runUpdate(prisma);
    }

    await invalidateUserAuthCache(userId);

    trackEvent({
      userId,
      eventType: 'user_role_selected',
      entityType: 'ONBOARDING',
      metadata: { roles: rolesArray, primaryRole: nextPrimaryRole },
    }).catch(() => {});

    const status = await loadUserOnboardingStatus(userId);
    return ok(res, status);
  })
);

const listenerPreferencesSchema = z.object({
  favoriteGenres: z.array(z.string().min(1).max(60)).min(1, 'Select at least one music genre'),
  followDjIds: z.array(z.string().min(1)).optional(),
});

// POST /api/onboarding/listener/preferences — Save listener genres/interests & optional followed DJs
router.post(
  '/listener/preferences',
  asyncHandler(async (req: any, res: any) => {
    const parsed = listenerPreferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, 400, 'Please select at least one music genre', parsed.error.issues);
    }

    const userId = req.user.id;
    const { favoriteGenres, followDjIds = [] } = parsed.data;
    const cleanGenres = Array.from(new Set(favoriteGenres.map((g) => g.trim()).filter(Boolean)));

    const existingUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!existingUser) {
      return fail(res, 404, 'User not found');
    }

    const prevState =
      existingUser.onboardingState && typeof existingUser.onboardingState === 'object'
        ? (existingUser.onboardingState as Record<string, any>)
        : {};

    await prisma.user.update({
      where: { id: userId },
      data: {
        favoriteGenres: cleanGenres,
        onboardingStartedAt: existingUser.onboardingStartedAt || new Date(),
        onboardingState: {
          ...prevState,
          listenerInterestsCompletedAt: new Date().toISOString(),
          listenerStep: 'discover',
        },
      },
    });

    if (prisma.userEngagementProfile?.upsert) {
      await prisma.userEngagementProfile
        .upsert({
          where: { userId },
          create: {
            userId,
            favoriteGenres: cleanGenres,
            topDjIds: followDjIds.slice(0, 10),
          },
          update: {
            favoriteGenres: cleanGenres,
          },
        })
        .catch(() => {});
    }

    // Bulk follow selected DJs idempotently
    if (followDjIds.length > 0 && prisma.follow?.findUnique && prisma.follow?.create) {
      for (const djId of followDjIds.slice(0, 25)) {
        try {
          const alreadyFollowing = await prisma.follow.findUnique({
            where: { userId_djId: { userId, djId } },
          });
          if (!alreadyFollowing) {
            await prisma.follow.create({ data: { userId, djId } });
            if (prisma.djProfile?.update) {
              await prisma.djProfile
                .update({
                  where: { id: djId },
                  data: { totalFollowers: { increment: 1 } },
                })
                .catch(() => {});
            }
          }
        } catch {
          // Ignore individual follow errors
        }
      }
    }

    trackEvent({
      userId,
      eventType: 'listener_interests_completed',
      entityType: 'ONBOARDING',
      metadata: { genresCount: cleanGenres.length, followedDjsCount: followDjIds.length, genres: cleanGenres },
    }).catch(() => {});

    const status = await loadUserOnboardingStatus(userId);
    return ok(res, status);
  })
);

// POST /api/onboarding/activate-listener — Mark listener first-mix activation ONLY when a mix actually starts playing
router.post(
  '/activate-listener',
  asyncHandler(async (req: any, res: any) => {
    const userId = req.user.id;
    const mixId = typeof req.body?.mixId === 'string' ? req.body.mixId.trim() : '';

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { djProfile: true },
    });
    if (!user) {
      return fail(res, 404, 'User not found');
    }

    // Verify actual mix playback condition: either valid mixId that exists in DB, or existing MixPlay row for user
    let verifiedMix: any = null;
    if (mixId && prisma.mix?.findUnique) {
      verifiedMix = await prisma.mix.findUnique({
        where: { id: mixId },
        select: { id: true, djId: true, title: true, genre: true },
      });
    }

    const existingPlayCount = prisma.mixPlay?.count
      ? await prisma.mixPlay.count({ where: { userId } }).catch(() => 0)
      : 0;

    if (!verifiedMix && existingPlayCount === 0) {
      return fail(res, 400, 'Play a DJ mix first to complete listener activation');
    }

    // Record MixPlay if verifiedMix was started and user has no play record yet
    if (verifiedMix && existingPlayCount === 0 && prisma.mixPlay?.create) {
      await prisma.mixPlay
        .create({
          data: {
            mixId: verifiedMix.id,
            djId: verifiedMix.djId,
            userId,
          },
        })
        .catch(() => {});
    }

    const now = new Date();
    const prevState =
      user.onboardingState && typeof user.onboardingState === 'object'
        ? (user.onboardingState as Record<string, any>)
        : {};

    if (!user.listenerActivatedAt) {
      await prisma.user.update({
        where: { id: userId },
        data: {
          listenerActivatedAt: now,
          onboardingStartedAt: user.onboardingStartedAt || now,
          onboardingCompletedAt: user.role === 'USER' ? (user.onboardingCompletedAt || now) : user.onboardingCompletedAt,
          onboardingState: {
            ...prevState,
            firstMixPlayedId: verifiedMix?.id || prevState.firstMixPlayedId || null,
            listenerActivatedAt: now.toISOString(),
          },
        },
      });
    }

    trackEvent({
      userId,
      eventType: 'listener_first_mix_played',
      entityId: verifiedMix?.id || mixId || null,
      entityType: 'MIX',
      metadata: {
        mixId: verifiedMix?.id || mixId || null,
        title: verifiedMix?.title || null,
        genre: verifiedMix?.genre || null,
      },
    }).catch(() => {});

    const status = await loadUserOnboardingStatus(userId);
    return ok(res, status);
  })
);

// PUT /api/onboarding/dj/profile — Step-by-step DJ profile wizard (auto-save or final save)
router.put(
  '/dj/profile',
  uploadAvatar.single('avatar'),
  asyncHandler(async (req: any, res: any) => {
    const userId = req.user.id;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { djProfile: true },
    });
    if (!user) {
      return fail(res, 404, 'User not found');
    }

    const body = req.body || {};
    const isDraft = body.draft === true || body.draft === 'true';

    let avatarUrl: string | undefined;
    if (req.file?.buffer) {
      const processed = await processAvatar(req.file.buffer);
      avatarUrl = await uploadBuffer(processed.buffer, 'avatars', {
        contentType: processed.contentType,
        ext: processed.ext,
      });
    } else if (typeof body.avatar === 'string' && body.avatar.trim() && isSafeUploadUrl(body.avatar.trim())) {
      avatarUrl = body.avatar.trim();
    }

    const stageName = typeof body.stageName === 'string' ? body.stageName.trim() : undefined;
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : undefined;
    const bio = typeof body.bio === 'string' ? body.bio.trim() : undefined;
    const country = typeof body.country === 'string' ? body.country.trim() : undefined;
    const city = typeof body.city === 'string' ? body.city.trim() : undefined;
    const whatsappNumber = typeof body.whatsappNumber === 'string' ? body.whatsappNumber.trim() : undefined;
    const website = typeof body.website === 'string' ? body.website.trim() : undefined;
    const genres = parseStringArray(body.genres);

    if (country && !isAfricanCountry(country)) {
      return fail(res, 400, 'Please select a valid African country');
    }

    let socialLinks: Record<string, any> | undefined;
    if (body.socialLinks) {
      if (typeof body.socialLinks === 'string') {
        try {
          socialLinks = JSON.parse(body.socialLinks);
        } catch {
          socialLinks = undefined;
        }
      } else if (typeof body.socialLinks === 'object') {
        socialLinks = body.socialLinks;
      }
    }

    const roles = normalizeUserRoles(user, user.djProfile);
    if (!roles.includes('DJ')) roles.push('DJ');

    const prevState =
      user.onboardingState && typeof user.onboardingState === 'object'
        ? (user.onboardingState as Record<string, any>)
        : {};

    const djDraft = {
      ...(prevState.djDraft || {}),
      ...(stageName !== undefined ? { stageName } : {}),
      ...(fullName !== undefined ? { fullName } : {}),
      ...(bio !== undefined ? { bio } : {}),
      ...(country !== undefined ? { country } : {}),
      ...(city !== undefined ? { city } : {}),
      ...(whatsappNumber !== undefined ? { whatsappNumber } : {}),
      ...(website !== undefined ? { website } : {}),
      ...(genres !== undefined ? { genres } : {}),
      ...(avatarUrl !== undefined ? { avatar: avatarUrl } : {}),
      ...(socialLinks !== undefined ? { socialLinks } : {}),
      updatedAt: new Date().toISOString(),
    };

    const isStaffRole = !['USER', 'DJ', 'EVENT_ORGANIZER'].includes(user.role);

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        role: isStaffRole ? user.role : (user.role === 'USER' ? 'DJ' : user.role),
        roles,
        ...(fullName ? { name: fullName } : {}),
        ...(avatarUrl ? { avatar: avatarUrl } : {}),
        ...(bio !== undefined ? { bio } : {}),
        ...(city ? { location: city } : {}),
        ...(genres && genres.length > 0 ? { favoriteGenres: genres } : {}),
        onboardingStartedAt: user.onboardingStartedAt || new Date(),
        onboardingState: {
          ...prevState,
          djDraft,
          djWizardStep: body.step || prevState.djWizardStep || 'profile',
        },
      },
    });

    const parsedBookingFeeMin =
      body.bookingFeeMin !== undefined && body.bookingFeeMin !== ''
        ? Number(body.bookingFeeMin)
        : undefined;
    const validBookingFeeMin =
      typeof parsedBookingFeeMin === 'number' && !isNaN(parsedBookingFeeMin) && parsedBookingFeeMin >= 0
        ? parsedBookingFeeMin
        : undefined;

    let djProfile = user.djProfile;
    if (!djProfile) {
      djProfile = await prisma.djProfile.create({
        data: {
          userId,
          stageName: stageName || user.name || user.username || 'DJ',
          fullName: fullName || user.name || stageName || user.username || 'DJ',
          bio: bio || null,
          avatar: avatarUrl || user.avatar || null,
          country: country || 'Sierra Leone',
          city: city || user.location || 'Freetown',
          genres: genres || [],
          whatsappNumber: whatsappNumber || user.phone || null,
          ...(validBookingFeeMin !== undefined ? { bookingFeeMin: validBookingFeeMin } : {}),
          website: website || null,
          socialLinks: socialLinks || {},
          isPublic: true,
        },
      });
    } else {
      djProfile = await prisma.djProfile.update({
        where: { id: djProfile.id },
        data: {
          ...(stageName ? { stageName } : {}),
          ...(fullName ? { fullName } : {}),
          ...(bio !== undefined ? { bio } : {}),
          ...(avatarUrl ? { avatar: avatarUrl } : {}),
          ...(country ? { country } : {}),
          ...(city ? { city } : {}),
          ...(genres ? { genres } : {}),
          ...(whatsappNumber !== undefined ? { whatsappNumber } : {}),
          ...(validBookingFeeMin !== undefined ? { bookingFeeMin: validBookingFeeMin } : {}),
          ...(website !== undefined ? { website } : {}),
          ...(socialLinks !== undefined ? { socialLinks } : {}),
          isPublic: true,
        },
      });
    }

    await invalidateUserAuthCache(userId);

    const validation = validateDjProfileCompleteness(updatedUser, djProfile);
    if (!isDraft && !validation.isComplete) {
      return res.status(400).json({
        success: false,
        error: `Please complete all required DJ profile fields: ${validation.missingFieldLabels.join(', ')}`,
        missingFields: validation.missingFields,
        missingFieldLabels: validation.missingFieldLabels,
        validation,
      });
    }

    if (validation.isComplete) {
      trackEvent({
        userId,
        eventType: 'dj_profile_completed',
        entityId: djProfile.id,
        entityType: 'DJ',
        metadata: { stageName: djProfile.stageName, city: djProfile.city, genres: djProfile.genres },
      }).catch(() => {});
    }

    const status = await loadUserOnboardingStatus(userId);
    return ok(res, status);
  })
);

// PUT /api/onboarding/organiser/profile — Event Organiser Setup Wizard (auto-save progress + strict completion validation)
router.put(
  '/organiser/profile',
  uploadAvatar.single('logo'),
  asyncHandler(async (req: any, res: any) => {
    const userId = req.user.id;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { djProfile: true },
    });
    if (!user) {
      return fail(res, 404, 'User not found');
    }

    const alreadyOrganiser =
      user.role === 'EVENT_ORGANIZER' ||
      (Array.isArray(user.roles) && user.roles.includes('EVENT_ORGANIZER'));
    if (!alreadyOrganiser) {
      const platformConfig = await getPlatformConfig();
      if (!platformConfig.eventOrganizerEnabled) {
        return fail(res, 403, 'Event Organiser registration is currently disabled by administrator');
      }
    }

    const body = req.body || {};
    const isDraft = body.draft === true || body.draft === 'true';

    trackEvent({
      userId,
      eventType: 'organiser_profile_started',
      entityType: 'ONBOARDING',
      metadata: { step: body.step || 'details' },
    }).catch(() => {});

    let logoUrl: string | undefined;
    if (req.file?.buffer) {
      const processed = await processAvatar(req.file.buffer);
      logoUrl = await uploadBuffer(processed.buffer, 'avatars', {
        contentType: processed.contentType,
        ext: processed.ext,
      });
    } else if (typeof body.logoUrl === 'string' && body.logoUrl.trim() && isSafeUploadUrl(body.logoUrl.trim())) {
      logoUrl = body.logoUrl.trim();
    } else if (typeof body.avatar === 'string' && body.avatar.trim() && isSafeUploadUrl(body.avatar.trim())) {
      logoUrl = body.avatar.trim();
    }

    const organizationName =
      typeof body.organizationName === 'string'
        ? body.organizationName.trim()
        : typeof body.stageName === 'string'
        ? body.stageName.trim()
        : undefined;
    const contactPersonName =
      typeof body.contactPersonName === 'string'
        ? body.contactPersonName.trim()
        : typeof body.fullName === 'string'
        ? body.fullName.trim()
        : undefined;
    const contactEmail = typeof body.email === 'string' ? body.email.trim() : undefined;
    const phone =
      typeof body.phone === 'string'
        ? body.phone.trim()
        : typeof body.whatsappNumber === 'string'
        ? body.whatsappNumber.trim()
        : undefined;
    const country = typeof body.country === 'string' ? body.country.trim() : undefined;
    const city = typeof body.city === 'string' ? body.city.trim() : undefined;
    const description =
      typeof body.description === 'string'
        ? body.description.trim()
        : typeof body.bio === 'string'
        ? body.bio.trim()
        : undefined;
    const website = typeof body.website === 'string' ? body.website.trim() : undefined;
    const eventTypes = parseStringArray(body.eventTypes);

    if (country && !isAfricanCountry(country)) {
      return fail(res, 400, 'Please select a valid African country');
    }

    let socialLinks: Record<string, any> | undefined;
    if (body.socialLinks) {
      if (typeof body.socialLinks === 'string') {
        try {
          socialLinks = JSON.parse(body.socialLinks);
        } catch {
          socialLinks = undefined;
        }
      } else if (typeof body.socialLinks === 'object') {
        socialLinks = body.socialLinks;
      }
    }

    const roles = normalizeUserRoles(user, user.djProfile);
    if (!roles.includes('EVENT_ORGANIZER')) roles.push('EVENT_ORGANIZER');

    const prevState =
      user.onboardingState && typeof user.onboardingState === 'object'
        ? (user.onboardingState as Record<string, any>)
        : {};

    const organiserDraft = {
      ...(prevState.organiserDraft || {}),
      ...(organizationName !== undefined ? { organizationName } : {}),
      ...(contactPersonName !== undefined ? { contactPersonName } : {}),
      ...(contactEmail !== undefined ? { contactEmail } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(country !== undefined ? { country } : {}),
      ...(city !== undefined ? { city } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(website !== undefined ? { website } : {}),
      ...(eventTypes !== undefined ? { eventTypes } : {}),
      ...(logoUrl !== undefined ? { logoUrl } : {}),
      ...(socialLinks !== undefined ? { socialLinks } : {}),
      ...(body.contactVerified !== undefined
        ? { contactVerified: body.contactVerified === true || body.contactVerified === 'true' }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    const isStaffRole = !['USER', 'DJ', 'EVENT_ORGANIZER'].includes(user.role);

    // Save progress automatically so the organiser can leave and resume later
    let djProfile = user.djProfile;
    if (!djProfile) {
      djProfile = await prisma.djProfile.create({
        data: {
          userId,
          stageName: organizationName || user.name || user.username || 'Event Organizer',
          fullName: contactPersonName || user.name || organizationName || user.username || 'Event Organizer',
          bio: description || null,
          avatar: logoUrl || user.avatar || null,
          country: country || 'Sierra Leone',
          city: city || user.location || 'Freetown',
          whatsappNumber: phone || user.phone || null,
          website: website || null,
          eventTypes: eventTypes || [],
          socialLinks: socialLinks || {},
          isPublic: roles.includes('DJ'),
          canReceivePayments: true,
          canViewAnalytics: true,
        },
      });
    } else {
      djProfile = await prisma.djProfile.update({
        where: { id: djProfile.id },
        data: {
          ...(organizationName ? { stageName: organizationName } : {}),
          ...(contactPersonName ? { fullName: contactPersonName } : {}),
          ...(description !== undefined ? { bio: description } : {}),
          ...(logoUrl ? { avatar: logoUrl } : {}),
          ...(country ? { country } : {}),
          ...(city ? { city } : {}),
          ...(phone !== undefined ? { whatsappNumber: phone } : {}),
          ...(website !== undefined ? { website } : {}),
          ...(eventTypes !== undefined ? { eventTypes } : {}),
          ...(socialLinks !== undefined ? { socialLinks } : {}),
          canReceivePayments: true,
          canViewAnalytics: true,
        },
      });
    }

    let updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        role: isStaffRole ? user.role : (user.role === 'USER' ? 'EVENT_ORGANIZER' : user.role),
        roles,
        ...(contactPersonName ? { name: contactPersonName } : {}),
        ...(logoUrl ? { avatar: logoUrl } : {}),
        ...(description !== undefined ? { bio: description } : {}),
        ...(city ? { location: city } : {}),
        onboardingStartedAt: user.onboardingStartedAt || new Date(),
        onboardingState: {
          ...prevState,
          organiserDraft,
          organiserWizardStep: body.step || prevState.organiserWizardStep || 'details',
        },
      },
      include: { djProfile: true },
    });

    await invalidateUserAuthCache(userId);

    const validation = validateOrganiserProfileCompleteness(updatedUser, djProfile);

    if (!isDraft && !validation.isComplete) {
      return res.status(400).json({
        success: false,
        code: 'ORGANISER_ONBOARDING_INCOMPLETE',
        error: `Please complete all mandatory organiser details: ${validation.missingFieldLabels.join(', ')}`,
        missingFields: validation.missingFields,
        missingFieldLabels: validation.missingFieldLabels,
        validation,
      });
    }

    if (validation.isComplete && !updatedUser.organiserProfileCompletedAt) {
      const now = new Date();
      updatedUser = await prisma.user.update({
        where: { id: userId },
        data: {
          organiserProfileCompletedAt: now,
          onboardingCompletedAt: updatedUser.onboardingCompletedAt || now,
          onboardingState: {
            ...(updatedUser.onboardingState as Record<string, any>),
            organiserProfileCompletedAt: now.toISOString(),
            organiserEventCreationUnlocked: true,
          },
        },
        include: { djProfile: true },
      });

      trackEvent({
        userId,
        eventType: 'organiser_profile_completed',
        entityId: djProfile.id,
        entityType: 'ONBOARDING',
        metadata: {
          organizationName: djProfile.stageName,
          city: djProfile.city,
          country: djProfile.country,
        },
      }).catch(() => {});

      trackEvent({
        userId,
        eventType: 'organiser_event_creation_unlocked',
        entityId: djProfile.id,
        entityType: 'ONBOARDING',
        metadata: { organizationName: djProfile.stageName },
      }).catch(() => {});
    }

    const status = await loadUserOnboardingStatus(userId);
    return ok(res, status);
  })
);

const updateStateSchema = z.object({
  currentStep: z.string().max(80).optional(),
  activeRole: z.enum(['USER', 'DJ', 'EVENT_ORGANIZER']).optional(),
  tourCompleted: z.boolean().optional(),
  coachMarksDismissed: z.array(z.string().max(80)).optional(),
  checklistDismissedRole: z.enum(['USER', 'DJ', 'EVENT_ORGANIZER']).optional(),
  completeRoleOnboarding: z.enum(['USER', 'DJ', 'EVENT_ORGANIZER']).optional(),
  permissionPrimed: z.boolean().optional(),
  mixUploadDraft: z.record(z.string(), z.any()).nullable().optional(),
  skippedStep: z.string().max(80).optional(),
  abandonedStep: z.string().max(80).optional(),
  firstMixUploadStarted: z.boolean().optional(),
});

// POST /api/onboarding/state — Save persistent onboarding UI state & track step skips / abandonment / upload start
router.post(
  '/state',
  asyncHandler(async (req: any, res: any) => {
    const parsed = updateStateSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, 400, 'Invalid onboarding state payload', parsed.error.issues);
    }

    const userId = req.user.id;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return fail(res, 404, 'User not found');
    }

    const prevState =
      user.onboardingState && typeof user.onboardingState === 'object'
        ? (user.onboardingState as Record<string, any>)
        : {};

    const nextCoachMarks = parsed.data.coachMarksDismissed
      ? Array.from(new Set([...(prevState.coachMarksDismissed || []), ...parsed.data.coachMarksDismissed]))
      : prevState.coachMarksDismissed || [];

    const now = new Date();
    const nowIso = now.toISOString();

    const nextChecklistDismissedByRole = parsed.data.checklistDismissedRole
      ? {
          ...(prevState.checklistDismissedByRole || {}),
          [parsed.data.checklistDismissedRole]: nowIso,
        }
      : prevState.checklistDismissedByRole;

    const nextCompletedRoles = parsed.data.completeRoleOnboarding
      ? {
          ...(prevState.completedRoles || {}),
          [parsed.data.completeRoleOnboarding]: true,
        }
      : prevState.completedRoles;

    const nextState: Record<string, any> = {
      ...prevState,
      ...(parsed.data.currentStep !== undefined ? { currentStep: parsed.data.currentStep } : {}),
      ...(parsed.data.activeRole !== undefined ? { activeOnboardingRole: parsed.data.activeRole } : {}),
      ...(parsed.data.tourCompleted !== undefined ? { tourCompleted: parsed.data.tourCompleted } : {}),
      coachMarksDismissed: nextCoachMarks,
      ...(nextChecklistDismissedByRole !== undefined
        ? { checklistDismissedByRole: nextChecklistDismissedByRole }
        : {}),
      ...(nextCompletedRoles !== undefined ? { completedRoles: nextCompletedRoles } : {}),
      ...(parsed.data.completeRoleOnboarding === 'USER'
        ? { listenerOnboardingCompletedAt: prevState.listenerOnboardingCompletedAt || nowIso }
        : {}),
      ...(parsed.data.completeRoleOnboarding === 'DJ'
        ? { djOnboardingCompletedAt: prevState.djOnboardingCompletedAt || nowIso }
        : {}),
      ...(parsed.data.permissionPrimed !== undefined ? { permissionPrimed: parsed.data.permissionPrimed } : {}),
      ...(parsed.data.mixUploadDraft !== undefined ? { mixUploadDraft: parsed.data.mixUploadDraft } : {}),
      updatedAt: nowIso,
    };

    await prisma.user.update({
      where: { id: userId },
      data: {
        onboardingStartedAt: user.onboardingStartedAt || now,
        ...(parsed.data.completeRoleOnboarding
          ? { onboardingCompletedAt: user.onboardingCompletedAt || now }
          : {}),
        ...(parsed.data.completeRoleOnboarding === 'USER'
          ? { listenerActivatedAt: user.listenerActivatedAt || now }
          : {}),
        onboardingState: nextState,
      },
    });

    if (parsed.data.skippedStep) {
      trackEvent({
        userId,
        eventType: 'onboarding_step_skipped',
        entityType: 'ONBOARDING',
        metadata: { step: parsed.data.skippedStep, role: parsed.data.activeRole || user.role },
      }).catch(() => {});
    }

    if (parsed.data.abandonedStep) {
      trackEvent({
        userId,
        eventType: 'onboarding_abandoned',
        entityType: 'ONBOARDING',
        metadata: { step: parsed.data.abandonedStep, role: parsed.data.activeRole || user.role },
      }).catch(() => {});
    }

    if (parsed.data.firstMixUploadStarted) {
      trackEvent({
        userId,
        eventType: 'dj_first_mix_upload_started',
        entityType: 'ONBOARDING',
        metadata: { role: 'DJ' },
      }).catch(() => {});
    }

    const status = await loadUserOnboardingStatus(userId);
    return ok(res, status);
  })
);

export default router;
module.exports = router;
