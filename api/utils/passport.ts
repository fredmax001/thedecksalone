const passport = require('passport');
const crypto = require('crypto');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const { prisma } = require('./prisma');
const { signToken } = require('./jwt');
const { sendWelcomeEmail } = require('./email');

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const BACKEND_URL = process.env.BACKEND_URL || 'https://decksalone.com';

if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
  console.warn('[Auth] GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET not set. Google OAuth will not work.');
}

const { RESERVED_USERNAMES, isValidUsername, generateUsername } = require('./username');

passport.use(
  new GoogleStrategy(
    {
      clientID: GOOGLE_CLIENT_ID || 'dummy',
      clientSecret: GOOGLE_CLIENT_SECRET || 'dummy',
      callbackURL: `${BACKEND_URL}/api/v1/auth/google/callback`,
      scope: ['profile', 'email'],
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        const rawEmail = profile.emails?.[0]?.value;
        const email = rawEmail ? String(rawEmail).toLowerCase().trim() : null;
        const emailVerified = profile.emails?.[0]?.verified !== false && profile._json?.email_verified !== false;
        const googleId = profile.id;
        const displayName = profile.displayName || email?.split('@')[0];
        const avatar = profile.photos?.[0]?.value || null;

        if (!email || !emailVerified) {
          return done(null, false, { message: 'Google account has no verified email.' });
        }

        // Check if user exists by Google ID or email
        let user = await prisma.user.findUnique({ where: { googleId } });
        let isNewUser = false;

        if (!user) {
          // Check by email for account linking
          const existingByEmail = await prisma.user.findUnique({ where: { email } });
          if (existingByEmail) {
            if (existingByEmail.status && existingByEmail.status !== 'ACTIVE') {
              return done(null, false, { message: 'Account suspended. Contact support.' });
            }
            // Link Google to existing account
            user = await prisma.user.update({
              where: { id: existingByEmail.id },
              data: { googleId, avatar: avatar || existingByEmail.avatar },
            });
          } else {
            // Create new user with generated username and name
            isNewUser = true;
            const username = await generateUsername(email);
            user = await prisma.user.create({
              data: {
                email,
                username,
                name: displayName || null,
                googleId,
                avatar,
                role: 'USER',
              },
            });

            // Send welcome email and in-app notification asynchronously — don't block the OAuth flow
            sendWelcomeEmail({ to: user.email, username: user.username, role: user.role }).catch((err) => {
              console.error('[Auth] Failed to send welcome email:', err);
            });
            prisma.notification.create({
              data: {
                userId: user.id,
                type: 'SYSTEM',
                title: 'Welcome to Deck Salone!',
                body: 'Your Google account is connected. Explore mixes, follow DJs, and book events.',
              },
            }).catch((err) => {
              console.error('[Auth] Failed to create welcome notification:', err);
            });
          }
        }

        if (user && user.status && user.status !== 'ACTIVE') {
          return done(null, false, { message: 'Account suspended. Contact support.' });
        }

        return done(null, user);
      } catch (error) {
        console.error('[Google OAuth Strategy Error]:', error);
        return done(error, false);
      }
    }
  )
);

passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id, done) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true },
    });
    done(null, user);
  } catch (error) {
    done(error, null);
  }
});

module.exports = passport;
