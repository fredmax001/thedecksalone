import { Capacitor } from '@capacitor/core';

/**
 * Canonical public web origin for Deck Salone.
 * Never emit localhost, 127.0.0.1, or capacitor:// in shared links.
 */
export const CANONICAL_PUBLIC_ORIGIN = 'https://decksalone.com';

const DISALLOWED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '[::1]',
]);

function isPrivateIpv4(hostname: string): boolean {
  return (
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname)
  );
}

/**
 * Returns true when a URL or origin points to a local WebView / dev host
 * that external recipients cannot open.
 */
export function isLocalOrNativeOrigin(candidate: string | null | undefined): boolean {
  if (!candidate) return true;
  const trimmed = candidate.trim();
  if (!trimmed) return true;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('capacitor://') ||
    lower.startsWith('ionic://') ||
    lower.startsWith('file://') ||
    lower.startsWith('about:') ||
    lower === 'null'
  ) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      DISALLOWED_HOSTNAMES.has(host) ||
      host.endsWith('.local') ||
      host.endsWith('.localhost') ||
      isPrivateIpv4(host)
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

function getConfiguredPublicOrigin(): string | null {
  try {
    const g = globalThis as unknown as {
      __DECK_PUBLIC_URL__?: string;
      process?: { env?: Record<string, string | undefined> };
    };
    const globalOrigin = g?.__DECK_PUBLIC_URL__;
    if (globalOrigin && !isLocalOrNativeOrigin(globalOrigin)) {
      return normalizeOrigin(globalOrigin);
    }
    const envOrigin = g?.process?.env?.VITE_PUBLIC_URL;
    if (envOrigin && !isLocalOrNativeOrigin(envOrigin)) {
      return normalizeOrigin(envOrigin);
    }
  } catch {
    // Ignore unavailable env
  }
  return null;
}

/**
 * Resolves the canonical public web origin for shareable URLs.
 *
 * Priority:
 * 1. Explicit valid public origin (if provided and not localhost/capacitor)
 * 2. Configured VITE_PUBLIC_URL (staging / custom deployment)
 * 3. Native Capacitor runtime -> always CANONICAL_PUBLIC_ORIGIN
 * 4. Current browser window.location.origin ONLY if it is a public web host
 * 5. Fallback -> CANONICAL_PUBLIC_ORIGIN (https://decksalone.com)
 */
export function getPublicOrigin(explicitOrigin?: string): string {
  if (explicitOrigin && !isLocalOrNativeOrigin(explicitOrigin)) {
    return normalizeOrigin(explicitOrigin);
  }

  const configured = getConfiguredPublicOrigin();
  if (configured) {
    return configured;
  }

  try {
    if (Capacitor.isNativePlatform()) {
      return CANONICAL_PUBLIC_ORIGIN;
    }
  } catch {
    // Capacitor unavailable in SSR/tests
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    if (!isLocalOrNativeOrigin(window.location.origin)) {
      return normalizeOrigin(window.location.origin);
    }
  }

  return CANONICAL_PUBLIC_ORIGIN;
}

/**
 * Builds an absolute, publicly shareable URL from a route path.
 * Example: buildPublicUrl('/fred-max/best-of-3-step-2026')
 *   -> 'https://decksalone.com/fred-max/best-of-3-step-2026'
 */
export function buildPublicUrl(path: string, explicitOrigin?: string): string {
  const origin = getPublicOrigin(explicitOrigin);
  if (!path || path === '/') {
    return origin;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${normalizedPath}`;
}

/**
 * Normalizes any URL or relative path into a valid public share URL.
 * If a Capacitor WebView or dev origin (e.g. https://localhost/... or capacitor://localhost/...)
 * is passed in, its origin is replaced with the canonical public domain while keeping path/query/hash.
 */
export function ensurePublicShareUrl(urlOrPath: string, explicitOrigin?: string): string {
  if (!urlOrPath) {
    return getPublicOrigin(explicitOrigin);
  }
  const trimmed = urlOrPath.trim();
  if (trimmed.startsWith('/')) {
    return buildPublicUrl(trimmed, explicitOrigin);
  }

  try {
    const parsed = new URL(trimmed);
    if (isLocalOrNativeOrigin(parsed.origin)) {
      const origin = getPublicOrigin(explicitOrigin);
      const suffix = `${parsed.pathname || ''}${parsed.search || ''}${parsed.hash || ''}`;
      if (!suffix || suffix === '/') {
        return origin;
      }
      return `${origin}${suffix.startsWith('/') ? suffix : `/${suffix}`}`;
    }
    return trimmed;
  } catch {
    return buildPublicUrl(trimmed, explicitOrigin);
  }
}

/**
 * Returns the canonical public URL corresponding to the current page route.
 */
export function getCurrentPublicPageUrl(explicitOrigin?: string): string {
  if (typeof window === 'undefined' || !window.location) {
    return getPublicOrigin(explicitOrigin);
  }
  const pathname = window.location.pathname || '/';
  const search = window.location.search || '';
  return buildPublicUrl(`${pathname}${search}`, explicitOrigin);
}

export function getDjShareUrl(identifier: string, explicitOrigin?: string): string {
  return buildPublicUrl(`/dj/${identifier}`, explicitOrigin);
}

export function getEventShareUrl(eventId: string, explicitOrigin?: string): string {
  return buildPublicUrl(`/events/${eventId}`, explicitOrigin);
}

export function getEventOnsiteUrl(eventId: string, explicitOrigin?: string): string {
  return buildPublicUrl(`/events/${eventId}/onsite`, explicitOrigin);
}

export function getEmbedMixUrl(mixId: string, explicitOrigin?: string): string {
  return buildPublicUrl(`/embed/mix/${mixId}`, explicitOrigin);
}
