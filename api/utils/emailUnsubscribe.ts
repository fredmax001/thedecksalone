import crypto from 'crypto';
const { getFrontendUrl } = require('./url');

export type UnsubscribeCategory = 'all' | 'marketing' | 'notifications' | 'rankings' | 'digest';

export const ALL_EMAIL_PREF_KEYS = [
  'emailBookings',
  'emailMessages',
  'emailMarketing',
  'emailLikes',
  'emailComments',
  'emailFollows',
  'emailReups',
  'emailNewMixes',
  'emailEvents',
  'emailTickets',
  'emailVerifications',
  'emailSubscriptions',
  'emailReviews',
] as const;

const VALID_CATEGORIES = new Set<UnsubscribeCategory>([
  'all',
  'marketing',
  'notifications',
  'rankings',
  'digest',
]);

function getUnsubscribeSecret(): string {
  const secret = process.env.EMAIL_UNSUBSCRIBE_SECRET || process.env.JWT_SECRET;
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('EMAIL_UNSUBSCRIBE_SECRET or JWT_SECRET must be configured in production');
  }
  return 'decksalone-dev-unsubscribe-signing-key';
}

export interface UnsubscribePayload {
  email: string;
  userId?: string;
  category: UnsubscribeCategory;
}

export function createUnsubscribeToken(options: {
  email: string;
  userId?: string;
  category?: UnsubscribeCategory;
}): string {
  const normalizedEmail = String(options.email || '').trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new Error('Valid email is required to generate an unsubscribe token');
  }

  const category: UnsubscribeCategory =
    options.category && VALID_CATEGORIES.has(options.category) ? options.category : 'all';

  const body: Record<string, any> = {
    e: normalizedEmail,
    c: category,
    v: 1,
  };
  if (options.userId) {
    body.u = String(options.userId);
  }

  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getUnsubscribeSecret())
    .update(encoded)
    .digest('base64url');

  return `${encoded}.${sig}`;
}

export function verifyUnsubscribeToken(token: string): UnsubscribePayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getUnsubscribeSecret())
      .update(encoded)
      .digest('base64url');

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || parsed.v !== 1 || typeof parsed.e !== 'string' || !parsed.e.includes('@')) {
      return null;
    }

    const category: UnsubscribeCategory = VALID_CATEGORIES.has(parsed.c) ? parsed.c : 'all';
    return {
      email: parsed.e.trim().toLowerCase(),
      ...(typeof parsed.u === 'string' && parsed.u ? { userId: parsed.u } : {}),
      category,
    };
  } catch {
    return null;
  }
}

export function maskEmail(email: string): string {
  const normalized = String(email || '').trim().toLowerCase();
  const atIndex = normalized.indexOf('@');
  if (atIndex <= 0) return '***';

  const local = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);

  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

export function buildUnsubscribeUrl(options: {
  email: string;
  userId?: string;
  category?: UnsubscribeCategory;
}): string {
  const frontendUrl = String(getFrontendUrl() || 'https://decksalone.com').replace(/\/+$/, '');
  const token = createUnsubscribeToken(options);
  return `${frontendUrl}/unsubscribe?token=${encodeURIComponent(token)}`;
}

export function buildOneClickUnsubscribeApiUrl(options: {
  email: string;
  userId?: string;
  category?: UnsubscribeCategory;
}): string {
  const rawBase =
    process.env.API_URL || getFrontendUrl() || 'https://decksalone.com';
  const base = String(rawBase).replace(/\/+$/, '').replace(/\/api$/i, '');
  const token = createUnsubscribeToken(options);
  return `${base}/api/users/unsubscribe?token=${encodeURIComponent(token)}`;
}

export function isEmailSuppressedByPreferences(
  prefs: Record<string, any> | null | undefined,
  category?: UnsubscribeCategory
): boolean {
  if (!prefs || typeof prefs !== 'object') return false;
  if (prefs.emailUnsubscribedAll === true) return true;
  if (category === 'marketing' && prefs.emailMarketing === false) return true;
  return false;
}

export function applyUnsubscribePreferences(
  existingPrefs: Record<string, any> | null | undefined,
  scope: 'all' | 'marketing' = 'all'
): Record<string, any> {
  const next: Record<string, any> =
    existingPrefs && typeof existingPrefs === 'object' ? { ...existingPrefs } : {};

  if (scope === 'marketing') {
    next.emailMarketing = false;
    return next;
  }

  next.emailUnsubscribedAll = true;
  for (const key of ALL_EMAIL_PREF_KEYS) {
    next[key] = false;
  }
  return next;
}

export function applyResubscribePreferences(
  existingPrefs: Record<string, any> | null | undefined
): Record<string, any> {
  const next: Record<string, any> =
    existingPrefs && typeof existingPrefs === 'object' ? { ...existingPrefs } : {};

  next.emailUnsubscribedAll = false;
  for (const key of ALL_EMAIL_PREF_KEYS) {
    next[key] = true;
  }
  return next;
}

export function appendUnsubscribeToText(text: string, webUrl: string): string {
  const safeText = typeof text === 'string' ? text : '';
  if (safeText.includes('/unsubscribe?token=')) return safeText;
  return `${safeText}\n\n---\nDon't want to receive these emails? Unsubscribe here: ${webUrl}`;
}

export function appendUnsubscribeToHtml(
  html: string,
  webUrl: string,
  settingsUrl: string
): string {
  const safeHtml = typeof html === 'string' ? html : '';
  if (!safeHtml || safeHtml.includes('/unsubscribe?token=')) return safeHtml;

  const footer = `<div style="text-align:center;padding:16px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;line-height:1.5;color:#888888;">
  Don't want to receive these emails?
  <a href="${webUrl}" style="color:#d4af37;text-decoration:underline;">Unsubscribe</a>
  &nbsp;&middot;&nbsp;
  <a href="${settingsUrl}" style="color:#888888;text-decoration:underline;">Manage preferences</a>
</div>`;

  if (/<\/body>/i.test(safeHtml)) {
    return safeHtml.replace(/<\/body>/i, `${footer}\n</body>`);
  }
  return `${safeHtml}\n${footer}`;
}

module.exports = {
  ALL_EMAIL_PREF_KEYS,
  createUnsubscribeToken,
  verifyUnsubscribeToken,
  maskEmail,
  buildUnsubscribeUrl,
  buildOneClickUnsubscribeApiUrl,
  isEmailSuppressedByPreferences,
  applyUnsubscribePreferences,
  applyResubscribePreferences,
  appendUnsubscribeToText,
  appendUnsubscribeToHtml,
};
