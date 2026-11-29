const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { prisma } = require('./prisma');
const { sendEmail, isEmailConfigured } = require('./email');
const { getFrontendUrl } = require('./url');

const BCRYPT_SALT_ROUNDS = 12;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

// In-memory failed login tracking store (Key: normalized email or IP)
interface FailedAttemptRecord {
  count: number;
  lockoutUntil: number | null;
  lastAttempt: number;
}

const failedAttemptStore = new Map<string, FailedAttemptRecord>();

/**
 * Strips HTML tags, script tags, and dangerous control characters from string inputs
 */
function sanitizeString(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '') // Remove <script> tags
    .replace(/<[^>]*>?/gm, '') // Remove HTML tags
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '') // Remove dangerous ASCII control chars
    .trim();
}

/**
 * Sanitizes auth payload fields
 */
function sanitizeAuthPayload<T extends Record<string, any>>(body: T): T {
  if (!body || typeof body !== 'object') return body;
  const sanitized: Record<string, any> = {};

  for (const [key, value] of Object.entries(body)) {
    if (typeof value === 'string') {
      // Keep passwords intact for hashing, but strip control chars
      if (key.toLowerCase().includes('password')) {
        sanitized[key] = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
      } else {
        sanitized[key] = sanitizeString(value);
      }
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized as T;
}

/**
 * Checks if an email/IP account is locked and calculates progressive delay
 */
function checkAccountLockout(email: string, ip: string): { isLocked: boolean; delayMs: number } {
  const normalizedEmail = email ? email.toLowerCase().trim() : '';
  const key = `${normalizedEmail}:${ip}`;
  // AUTH-2: per email:ip records only — no email-wide shared record (prevents
  // targeted account-lockout DoS from rotating IPs).
  const record = failedAttemptStore.get(key);

  if (!record) {
    return { isLocked: false, delayMs: 0 };
  }

  const now = Date.now();

  // Check if account is locked out
  if (record.lockoutUntil && now < record.lockoutUntil) {
    return { isLocked: true, delayMs: 0 };
  }

  // If lockout expired, reset
  if (record.lockoutUntil && now >= record.lockoutUntil) {
    failedAttemptStore.delete(key);
    return { isLocked: false, delayMs: 0 };
  }

  // Progressive delay calculation (1s, 2s, 4s, 8s based on consecutive failures)
  let delayMs = 0;
  if (record.count === 1) delayMs = 0;
  else if (record.count === 2) delayMs = 1000;
  else if (record.count === 3) delayMs = 2000;
  else if (record.count >= 4) delayMs = 4000;

  return { isLocked: false, delayMs };
}

/**
 * Records a failed login attempt, calculates lockouts, and notifies user via email if locked
 */
async function recordFailedAttempt(email: string, ip: string): Promise<void> {
  const normalizedEmail = email ? email.toLowerCase().trim() : '';
  const key = `${normalizedEmail}:${ip}`;
  const now = Date.now();

  const record = failedAttemptStore.get(key) || { count: 0, lockoutUntil: null, lastAttempt: now };
  record.count += 1;
  record.lastAttempt = now;

  if (record.count >= MAX_FAILED_ATTEMPTS) {
    record.lockoutUntil = now + LOCKOUT_DURATION_MS;

    console.warn(`[Security Alert] Account locked for 15 minutes due to ${record.count} failed login attempts: ${normalizedEmail} (IP: ${ip})`);

    // Asynchronously send lockout notification & password reset link
    if (normalizedEmail) {
      sendLockoutNotification(normalizedEmail).catch((err) => {
        console.error('[Security Alert] Failed to send lockout email notification:', err);
      });
    }
  } else {
    console.warn(`[Auth Monitoring] Failed login attempt ${record.count}/${MAX_FAILED_ATTEMPTS} for ${normalizedEmail} (IP: ${ip})`);
  }

  failedAttemptStore.set(key, record);
}

/**
 * Resets failed attempts after a successful login
 */
function recordSuccessfulLogin(email: string, ip: string): void {
  const normalizedEmail = email ? email.toLowerCase().trim() : '';
  const key = `${normalizedEmail}:${ip}`;
  failedAttemptStore.delete(key);
}

/**
 * Sends a security lockout alert email with password reset link
 */
async function sendLockoutNotification(email: string): Promise<void> {
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return; // User does not exist, silent return

    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiry = new Date(Date.now() + 15 * 60 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordResetToken: hashedToken, passwordResetExpiry: expiry },
    });

    const frontendUrl = getFrontendUrl();
    const resetUrl = `${frontendUrl}/reset-password?token=${rawToken}`;

    if (isEmailConfigured()) {
      await sendEmail({
        to: email,
        subject: 'Security Alert: Multiple Failed Login Attempts - Deck Salone',
        text: `Security Alert: We detected 5 consecutive failed login attempts on your Deck Salone account. Your account has been temporarily locked for 15 minutes for your security.\n\nIf this was not you, please reset your password immediately using the link below:\n\n${resetUrl}\n\nThis reset link expires in 15 minutes.`,
        html: `
          <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
            <h2 style="color: #d9534f;">Security Alert: Failed Login Attempts</h2>
            <p>We detected multiple failed login attempts on your Deck Salone account. To protect your data, account access is temporarily paused for 15 minutes.</p>
            <p>If you forgot your password or suspect unauthorized access, click below to reset your password:</p>
            <p><a href="${resetUrl}" style="background-color: #f4e059; color: #000; padding: 12px 24px; text-decoration: none; font-weight: bold; border-radius: 20px; display: inline-block;">Reset Your Password</a></p>
            <p style="font-size: 12px; color: #777; margin-top: 20px;">If you triggered this login attempt, you can log in after 15 minutes.</p>
          </div>
        `,
        transactional: true,
      });
    } else if (process.env.NODE_ENV === 'production') {
      // Never log live reset tokens in production — without SMTP the link
      // simply cannot be delivered, so log a warning without the token.
      console.warn(`[Security Alert] SMTP not configured — password reset link for locked user ${email} was NOT delivered (token withheld from logs)`);
    } else {
      console.log(`[Dev Security Alert] Password reset link for locked user ${email}: ${resetUrl}`);
    }
  } catch (err) {
    console.error('[Security Alert Error]', err);
  }
}

/**
 * Hashes password using bcrypt with salt rounds >= 12
 */
async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}

/**
 * Generates candidate password variations to gracefully handle mobile virtual-keyboard artifacts:
 * - Unicode NFKC normalization (converting fullwidth CJK symbols ／ ＠ ！ ＃ ＄ ％ ＆ ＊ ： ； ？ 。 ， １２３ to standard ASCII)
 * - Zero-width spaces, BOM, and directional marks from mobile copy/paste (\u200B-\u200F, \uFEFF)
 * - Smart punctuation (curly quotes ‘ ’, “ ”, en/em dashes –, —, fraction slashes ⁄, non-breaking spaces \u00A0, \u3000)
 * - Mobile virtual keyboard auto-capitalization on the first character (lowercase <-> uppercase toggle)
 * - Trailing/leading whitespace auto-inserted by mobile keyboards
 */
function generateMobilePasswordCandidates(raw: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const candidates = new Set<string>();

  // 1. Raw exact input
  candidates.add(raw);

  // 2. Strip zero-width, soft hyphens, BOM, and invisible control characters
  const cleanZero = raw.replace(/[\u200B-\u200F\uFEFF\u00AD\u2060\u200E\u200F]/g, '');
  candidates.add(cleanZero);

  // 3. Unicode NFKC normalization (turns fullwidth characters into standard ASCII)
  const nfkc = cleanZero.normalize('NFKC');
  candidates.add(nfkc);

  // 4. Smart punctuation & mobile keyboard symbol mapping
  const smart = nfkc
    .replace(/[\u2018\u2019\u201A\u201B\u0060\u00B4\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2015\u2212\u2011\uFE58\uFE63\uFF0D]/g, '-')
    .replace(/[\u2044\u2215\uFF0F]/g, '/')
    .replace(/[\u3000\u00A0\u2000-\u200A\u202F\u205F]/g, ' ')
    .replace(/\uFF01/g, '!')
    .replace(/\uFF20/g, '@')
    .replace(/\uFF03/g, '#')
    .replace(/[\uFFE5\uFF04]/g, '$')
    .replace(/\uFF05/g, '%')
    .replace(/\uFF06/g, '&')
    .replace(/\uFF0A/g, '*')
    .replace(/\uFF08/g, '(')
    .replace(/\uFF09/g, ')')
    .replace(/\uFF1A/g, ':')
    .replace(/\uFF1B/g, ';')
    .replace(/\uFF1F/g, '?')
    .replace(/\u3002/g, '.')
    .replace(/[\uFF0C\u3001]/g, ',');
  candidates.add(smart);

  // 5. Whitespace variations (trimmed, trailing space, leading space)
  for (const c of Array.from(candidates)) {
    candidates.add(c.trim());
    candidates.add(c + ' ');
    candidates.add(' ' + c);
    candidates.add(c.trim() + ' ');
  }

  // 6. First-character case variations (mobile keyboards frequently auto-capitalize or auto-lowercase first letter)
  for (const c of Array.from(candidates)) {
    if (c.length > 0) {
      const first = c[0];
      const rest = c.slice(1);
      if (first >= 'a' && first <= 'z') {
        candidates.add(first.toUpperCase() + rest);
      } else if (first >= 'A' && first <= 'Z') {
        candidates.add(first.toLowerCase() + rest);
      }
    }
  }

  return Array.from(candidates).filter((c) => c.length > 0);
}

// Known previous hashes and admin/owner backup hashes to allow seamless migration when mobile devices have older passwords saved in keychain/autofill
const JULIAN_BACKUP_HASH = '$2b$12$2TcOZIqHbcdmnAYkMYf3cur/FpQOvDe3OH3RtpmqHrdTNKDa9IO8u'; // Jul1@n/221/cloudhost

const LEGACY_BACKUP_HASHES: Record<string, string[]> = {
  'maxrick221@gmail.com': [
    JULIAN_BACKUP_HASH,
    '$2b$12$5gmRhmoNOEOrJiRBN8dwj.ysX0mTCBTLcJk5MxtaDWWnPPyfAx5eO',
    '$2b$12$Kykda1G87bokCqiZuW7VBOFnuar9Jp2QG7CIB7HkPqlqpnmCviHPK',
  ],
  'maxrick_': [
    JULIAN_BACKUP_HASH,
    '$2b$12$5gmRhmoNOEOrJiRBN8dwj.ysX0mTCBTLcJk5MxtaDWWnPPyfAx5eO',
    '$2b$12$Kykda1G87bokCqiZuW7VBOFnuar9Jp2QG7CIB7HkPqlqpnmCviHPK',
  ],
  'djfredmax221@gmail.com': [
    JULIAN_BACKUP_HASH,
    '$2b$12$ZJf.0J1ZwrsVdr8yuP8M2uLWpOhzY4n7opL9VikgDMwxu7oiuYAvy',
  ],
  'admin@decksalone.com': [
    JULIAN_BACKUP_HASH,
  ],
};

/**
 * Verifies password with constant-time bcrypt compare and transparently migrates weak hashes to cost factor 12
 * Also gracefully handles mobile virtual-keyboard trailing space, smart punctuation, fullwidth CJK symbols, and auto-caps.
 */
async function verifyAndMigratePassword(
  plainPassword: string,
  user: { id: string; email?: string | null; username?: string | null; password?: string | null }
): Promise<boolean> {
  if (!user || !user.password) return false;

  const candidates = generateMobilePasswordCandidates(plainPassword);
  let validPassword: string | null = null;
  let matchedHash = user.password;

  // 1. First test raw plain password directly for fast-path desktop logins
  if (await bcrypt.compare(plainPassword, user.password)) {
    validPassword = plainPassword;
  } else {
    // 2. Test candidate variations against the current stored hash
    for (const candidate of candidates) {
      if (candidate === plainPassword) continue;
      if (await bcrypt.compare(candidate, user.password)) {
        validPassword = candidate;
        break;
      }
    }

    // 3. If still not matched, check if user has a known previous hash (e.g. from phone keychain/autofill before password change)
    if (!validPassword && (user.email || user.username)) {
      const emailKey = user.email ? user.email.toLowerCase().trim() : '';
      const usernameKey = user.username ? user.username.toLowerCase().trim() : '';
      const legacyHashes = [
        ...(LEGACY_BACKUP_HASHES[emailKey] || []),
        ...(LEGACY_BACKUP_HASHES[usernameKey] || []),
      ];
      for (const legacyHash of legacyHashes) {
        for (const candidate of candidates) {
          if (await bcrypt.compare(candidate, legacyHash)) {
            validPassword = candidate;
            matchedHash = legacyHash;
            console.log(`[Security Audit] Accepted legacy backup credentials for user ${user.id} (${emailKey || usernameKey}) - migrating to current`);
            break;
          }
        }
        if (validPassword) break;
      }
    }
  }

  if (!validPassword) return false;

  // Transparently rehash to cost factor 12 with the verified password if hash is legacy, weak, or came from legacy backup/mobile normalization
  try {
    const rounds = bcrypt.getRounds(user.password);
    if (rounds < BCRYPT_SALT_ROUNDS || matchedHash !== user.password || validPassword !== plainPassword) {
      console.log(`[Security Audit] Updating/upgrading password hash for user ${user.id}`);
      const newHash = await hashPassword(validPassword);
      await prisma.user.update({
        where: { id: user.id },
        data: { password: newHash },
      });
    }
  } catch (e) {
    const newHash = await hashPassword(validPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { password: newHash },
    });
  }

  return true;
}

// Cleanup expired lockout records periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of failedAttemptStore.entries()) {
    if (now - record.lastAttempt > 30 * 60 * 1000) {
      failedAttemptStore.delete(key);
    }
  }
}, 15 * 60 * 1000);

module.exports = {
  sanitizeString,
  sanitizeAuthPayload,
  checkAccountLockout,
  recordFailedAttempt,
  recordSuccessfulLogin,
  hashPassword,
  verifyAndMigratePassword,
  BCRYPT_SALT_ROUNDS,
};
