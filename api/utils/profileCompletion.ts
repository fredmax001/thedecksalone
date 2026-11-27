import { sendEmail } from './email';
import { prisma } from './prisma';


export interface CompletionStep {
  id: number;
  title: string;
  description: string;
  completed: boolean;
  actionUrl: string;
  actionLabel: string;
}

export interface ProfileCompletionResult {
  percentage: number;
  completedCount: number;
  totalSteps: number;
  isComplete: boolean;
  steps: CompletionStep[];
}

export function calculateProfileCompletion(user: any, djProfile?: any, mixCount: number = 0): ProfileCompletionResult {
  const isOrganizer = user?.role === 'EVENT_ORGANIZER';
  const isDj = !isOrganizer && (user?.role === 'DJ' || !!djProfile);

  // Step 1: Profile Photo / Logo
  const hasPhoto = !!(user?.avatar || djProfile?.avatar);

  // Step 2: Complete Profile Details
  let hasDetails = false;
  if (isOrganizer && djProfile) {
    const hasBio = !!(djProfile.bio && djProfile.bio.trim().length >= 10);
    const hasLocation = !!(djProfile.country && djProfile.city);
    const hasContact = !!(djProfile.fullName && (user?.phone || djProfile.whatsappNumber));
    hasDetails = hasBio && hasLocation && hasContact;
  } else if (isDj && djProfile) {
    const hasBio = !!(djProfile.bio && djProfile.bio.trim().length >= 10);
    const hasLocation = !!(djProfile.location || djProfile.city);
    const hasGenres = Array.isArray(djProfile.genres) && djProfile.genres.length > 0;
    const social = djProfile.socialLinks || {};
    const hasSocial = !!(social.instagram || social.facebook || social.twitter || social.youtube || social.mixcloud || social.audiomack || social.soundcloud);
    hasDetails = (hasBio && hasLocation && hasGenres) || (hasBio && hasSocial);
  } else {
    const hasName = !!(user?.name || user?.username);
    const hasGenres = Array.isArray(user?.favoriteGenres) && user.favoriteGenres.length > 0;
    hasDetails = hasName && hasGenres;
  }

  // Step 3: Core Activation (Mix Upload for DJ, Organiser Profile Verified for Organiser, First Mix Played for Listener)
  const hasContent = isOrganizer
    ? !!(user?.organiserProfileCompletedAt || (hasPhoto && hasDetails))
    : isDj
    ? !!(user?.djFirstMixPublishedAt || mixCount > 0)
    : !!(user?.listenerActivatedAt || (Array.isArray(user?.favoriteGenres) && user.favoriteGenres.length > 0));

  // Step 4: Email / Phone Verification
  const isVerified = !!(user?.emailVerified || user?.phoneVerified || user?.phone || djProfile?.whatsappNumber);

  // Step 5: Share Profile / Referral Link
  const hasShareCode = !!(user?.referralCode || djProfile?.stageName || user?.username);

  const steps: CompletionStep[] = isOrganizer
    ? [
        {
          id: 1,
          title: '1. Add Organisation Logo',
          description: 'Upload a clear logo or profile image for your event brand.',
          completed: hasPhoto,
          actionUrl: '/onboarding/setup?role=EVENT_ORGANIZER&step=details',
          actionLabel: 'Upload Logo',
        },
        {
          id: 2,
          title: '2. Complete Organiser Profile',
          description: 'Add your organisation description, operating location, and contact person details.',
          completed: hasDetails,
          actionUrl: '/onboarding/setup?role=EVENT_ORGANIZER&step=details',
          actionLabel: 'Complete Details',
        },
        {
          id: 3,
          title: '3. Verify Contact Information',
          description: 'Confirm your email address and phone number for attendee and DJ enquiries.',
          completed: isVerified,
          actionUrl: '/onboarding/setup?role=EVENT_ORGANIZER&step=contact',
          actionLabel: 'Verify Contact',
        },
        {
          id: 4,
          title: '4. Unlock Event Creation',
          description: 'Finish your mandatory organiser setup to unlock event publishing and ticketing.',
          completed: hasContent,
          actionUrl: '/onboarding/setup?role=EVENT_ORGANIZER&step=review',
          actionLabel: 'Unlock Events',
        },
        {
          id: 5,
          title: '5. Visit Organiser Studio',
          description: 'Access your organiser dashboard and create events whenever you are ready.',
          completed: hasShareCode && hasContent,
          actionUrl: '/dashboard/events',
          actionLabel: 'Open Studio',
        },
      ]
    : [
        {
          id: 1,
          title: '1. Add a Profile Photo',
          description: isDj
            ? 'Upload a clear photo that represents your DJ brand or profile.'
            : 'Add a profile picture so DJs and friends recognise you.',
          completed: hasPhoto,
          actionUrl: isDj ? '/dashboard/profile' : '/user/profile',
          actionLabel: 'Upload Photo',
        },
        {
          id: 2,
          title: isDj ? '2. Complete Your DJ Profile' : '2. Select Your Music Interests',
          description: isDj
            ? 'Fill in your bio, location, genres, experience, and social media links.'
            : 'Pick your favourite genres to personalise your music discovery feed.',
          completed: hasDetails,
          actionUrl: isDj ? '/dashboard/profile' : '/onboarding/setup?role=USER&step=interests',
          actionLabel: isDj ? 'Edit Profile' : 'Choose Genres',
        },
        {
          id: 3,
          title: isDj ? '3. Publish Your First DJ Mix' : '3. Play Your First DJ Mix',
          description: isDj
            ? 'Showcase your sound by uploading and publishing your first DJ mix.'
            : 'Start streaming any DJ mix to activate your personalized feed.',
          completed: hasContent,
          actionUrl: isDj ? '/dashboard/mixes' : '/discover',
          actionLabel: isDj ? 'Upload Mix' : 'Listen Now',
        },
        {
          id: 4,
          title: '4. Verify Contact Information',
          description: 'Confirm your email or phone number to secure your account and receive updates.',
          completed: isVerified,
          actionUrl: isDj ? '/dashboard/settings' : '/user/settings',
          actionLabel: 'Check Status',
        },
        {
          id: 5,
          title: '5. Share Your Profile',
          description: 'Share Deck Salone with fans and friends.',
          completed: hasShareCode,
          actionUrl: isDj ? '/dashboard' : '/user/dashboard',
          actionLabel: 'Share Link',
        },
      ];

  const completedCount = steps.filter(s => s.completed).length;
  const totalSteps = steps.length;
  const percentage = Math.round((completedCount / totalSteps) * 100);

  return {
    percentage,
    completedCount,
    totalSteps,
    isComplete: percentage === 100,
    steps,
  };
}

/**
 * Send automated profile completion nudge email
 */
export async function sendProfileNudgeEmail(user: any, djProfile?: any, mixCount: number = 0) {
  const completion = calculateProfileCompletion(user, djProfile, mixCount);
  const frontendUrl = process.env.FRONTEND_URL?.split(',')[0] || 'https://decksalone.com';
  const name = djProfile?.stageName || user.name || user.username;

  const stepsHtml = completion.steps.map(step => `
    <div style="background:${step.completed ? '#112211' : '#1a1a1a'}; border:1px solid ${step.completed ? '#22c55e44' : '#333'}; border-radius:10px; padding:14px; margin-bottom:10px;">
      <div style="display:flex; align-items:center; justify-content:space-between;">
        <span style="font-weight:700; color:${step.completed ? '#22c55e' : '#f4e059'}; font-size:14px;">
          ${step.title}
        </span>
        <span style="font-size:11px; padding:2px 8px; border-radius:4px; background:${step.completed ? '#22c55e22' : '#f4e05922'}; color:${step.completed ? '#22c55e' : '#f4e059'};">
          ${step.completed ? 'Completed' : 'Pending'}
        </span>
      </div>
      <p style="color:#aaa; font-size:12px; margin:6px 0 0; line-height:1.4;">${step.description}</p>
    </div>
  `).join('');

  const result = await sendEmail({
    to: user.email,
    userId: user.id,
    category: 'marketing',
    subject: `Welcome to Deck Salone! Complete your profile (${completion.percentage}% Done)`,
    text: `Hi ${name}, welcome to Deck Salone! Your profile is ${completion.percentage}% complete. Log in to complete your remaining steps: ${frontendUrl}/dashboard`,
    html: `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Complete Your Profile</title></head>
<body style="margin:0;padding:0;background:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0a0a0a;padding:30px 15px;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;background:#111;border-radius:16px;overflow:hidden;border:1px solid #222;">
        <tr><td style="background:linear-gradient(135deg,#1f1a0a,#0a0a0a);padding:32px;text-align:center;border-bottom:1px solid #333;">
          <h1 style="color:#f4e059;margin:0;font-size:24px;font-weight:800;letter-spacing:1px;">DECK SALONE</h1>
          <p style="color:#888;margin:6px 0 0;font-size:11px;letter-spacing:2px;text-transform:uppercase;">Sierra Leone's #1 DJ Platform</p>
        </td></tr>
        <tr><td style="padding:32px;">
          <h2 style="color:#fff;margin:0 0 8px;font-size:20px;font-weight:700;">Welcome, ${name}!</h2>
          <p style="color:#aaa;font-size:14px;line-height:1.6;margin:0 0 20px;">
            Complete these 5 simple steps to activate your profile and help fans, promoters, and event organizers discover you.
          </p>

          <!-- Progress Bar -->
          <div style="background:#1a1a1a;border-radius:12px;padding:16px;border:1px solid #2a2a2a;margin-bottom:24px;text-align:center;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <span style="color:#fff;font-weight:700;font-size:13px;">Profile Strength</span>
              <span style="color:#f4e059;font-weight:800;font-size:16px;">${completion.percentage}%</span>
            </div>
            <div style="background:#222;border-radius:6px;height:10px;overflow:hidden;width:100%;">
              <div style="background:linear-gradient(90deg,#f4e059,#ceb100);height:100%;width:${completion.percentage}%;border-radius:6px;"></div>
            </div>
            <p style="color:#888;font-size:11px;margin:8px 0 0;">${completion.completedCount} of ${completion.totalSteps} steps completed</p>
          </div>

          <!-- 5 Steps Checklist -->
          <h3 style="color:#fff;font-size:14px;margin:0 0 12px;text-transform:uppercase;letter-spacing:1px;">Your 5 Action Steps</h3>
          ${stepsHtml}

          <div style="text-align:center;margin-top:28px;">
            <a href="${frontendUrl}/dashboard" style="display:inline-block;background:linear-gradient(135deg,#f4e059,#ceb100);color:#000;font-weight:800;font-size:14px;padding:14px 32px;border-radius:30px;text-decoration:none;">
              Complete My Profile Now →
            </a>
          </div>
        </td></tr>
        <tr><td style="background:#0a0a0a;padding:20px;text-align:center;border-top:1px solid #222;">
          <p style="color:#444;margin:0;font-size:11px;">Deck Salone — Freetown, Sierra Leone</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
  });

  // Track nudge timestamp
  await prisma.user.update({
    where: { id: user.id },
    data: { lastProfileNudgeSentAt: new Date() },
  }).catch(() => {});

  return result;
}

/**
 * Automated batch or single user nudge function
 */
export async function nudgeIncompleteProfiles(userId?: string) {
  if (userId) {
    let user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        djProfile: {
          include: {
            _count: { select: { mixes: true } },
          },
        },
      },
    });

    if (!user) {
      const dj = await prisma.djProfile.findUnique({
        where: { id: userId },
        include: {
          user: true,
          _count: { select: { mixes: true } },
        },
      });
      if (dj && dj.user) {
        user = { ...dj.user, djProfile: dj } as any;
      }
    }

    if (!user) {
      throw new Error('User not found');
    }

    const mixCount = user.djProfile?._count?.mixes || 0;
    const result = await sendProfileNudgeEmail(user, user.djProfile, mixCount);
    return {
      success: result.success,
      totalMatched: 1,
      emailsSent: result.success ? 1 : 0,
      message: result.success ? `Nudge email sent to ${user.email}!` : (result.error || 'Failed to send email'),
    };
  }

  const djs = await prisma.djProfile.findMany({
    include: {
      user: true,
      _count: { select: { mixes: true } },
    },
  });

  let sent = 0;
  for (const dj of djs) {
    if (!dj.user) continue;
    const completion = calculateProfileCompletion(dj.user, dj, dj._count.mixes);
    if (!completion.isComplete) {
      const res = await sendProfileNudgeEmail(dj.user, dj, dj._count.mixes).catch(() => ({ success: false }));
      if (res && res.success) {
        sent++;
      }
    }
  }

  return {
    success: true,
    totalMatched: djs.length,
    emailsSent: sent,
    message: `${sent} profile nudge emails dispatched!`,
  };
}
