/**
 * Lightweight in-process API telemetry & diagnostics aggregator for the
 * Admin Dashboard API Monitoring & Diagnostics module.
 *
 * Groups all observed/registered API routes into the 17 Deck Salone platform
 * modules, tracks response times, status codes, error rates, auth failures,
 * and redacts sensitive fields from stack traces.
 */

export const API_MODULES = [
  'Authentication',
  'User Management',
  'DJs',
  'Mixes',
  'Playlists',
  'Music',
  'Bookings',
  'Events',
  'Ticketing',
  'Messaging',
  'Notifications',
  'Subscriptions',
  'Payments',
  'Search',
  'Feed',
  'Admin',
  'Analytics',
] as const;

export type ApiModuleName = (typeof API_MODULES)[number];

interface EndpointMetric {
  key: string;
  method: string;
  route: string;
  module: ApiModuleName;
  totalRequests: number;
  successCount: number;
  clientErrorCount: number;
  serverErrorCount: number;
  authFailureCount: number;
  totalDurationMs: number;
  maxDurationMs: number;
  lastStatusCode: number | null;
  lastLatencyMs: number | null;
  lastSeenAt: string | null;
  lastErrorAt: string | null;
  lastErrorMessage: string | null;
  statusCodes: Record<string, number>;
}

const endpointRegistry = new Map<string, EndpointMetric>();
const startedAt = Date.now();

// Baseline catalog of core endpoints per module so Admin visibility shows full API surface immediately
const BASELINE_ENDPOINTS: Array<{ method: string; route: string; module: ApiModuleName }> = [
  { method: 'POST', route: '/api/auth/login', module: 'Authentication' },
  { method: 'POST', route: '/api/auth/register', module: 'Authentication' },
  { method: 'GET', route: '/api/auth/me', module: 'Authentication' },
  { method: 'GET', route: '/api/auth/platform-config', module: 'Authentication' },
  { method: 'GET', route: '/api/users/settings', module: 'User Management' },
  { method: 'PUT', route: '/api/users/settings', module: 'User Management' },
  { method: 'DELETE', route: '/api/users/account', module: 'User Management' },
  { method: 'GET', route: '/api/djs', module: 'DJs' },
  { method: 'GET', route: '/api/dashboard', module: 'DJs' },
  { method: 'GET', route: '/api/sets', module: 'DJs' },
  { method: 'GET', route: '/api/photos/me', module: 'DJs' },
  { method: 'GET', route: '/api/mixes', module: 'Mixes' },
  { method: 'GET', route: '/api/mixes/trending', module: 'Mixes' },
  { method: 'GET', route: '/api/mixes/categories', module: 'Mixes' },
  { method: 'GET', route: '/api/official-playlists', module: 'Playlists' },
  { method: 'GET', route: '/api/smart-playlists', module: 'Playlists' },
  { method: 'GET', route: '/api/rankings', module: 'Music' },
  { method: 'GET', route: '/api/hall-of-fame', module: 'Music' },
  { method: 'GET', route: '/api/battles/current', module: 'Music' },
  { method: 'GET', route: '/api/bookings', module: 'Bookings' },
  { method: 'GET', route: '/api/gigs', module: 'Bookings' },
  { method: 'GET', route: '/api/events', module: 'Events' },
  { method: 'GET', route: '/api/user/tickets', module: 'Ticketing' },
  { method: 'GET', route: '/api/messages', module: 'Messaging' },
  { method: 'GET', route: '/api/support', module: 'Messaging' },
  { method: 'GET', route: '/api/notifications', module: 'Notifications' },
  { method: 'GET', route: '/api/notifications/preferences', module: 'Notifications' },
  { method: 'GET', route: '/api/notifications/badges', module: 'Notifications' },
  { method: 'GET', route: '/api/trials/status', module: 'Subscriptions' },
  { method: 'POST', route: '/api/trials/activate', module: 'Subscriptions' },
  { method: 'GET', route: '/api/payments/paypal/config', module: 'Payments' },
  { method: 'GET', route: '/api/discover/djs', module: 'Search' },
  { method: 'GET', route: '/api/discover/djs/recommended', module: 'Search' },
  { method: 'GET', route: '/api/campaigns/home-board', module: 'Feed' },
  { method: 'GET', route: '/api/popups/active', module: 'Feed' },
  { method: 'GET', route: '/api/blog', module: 'Feed' },
  { method: 'GET', route: '/api/admin/system', module: 'Admin' },
  { method: 'GET', route: '/api/admin/api-monitoring', module: 'Admin' },
  { method: 'GET', route: '/api/admin/system-errors', module: 'Admin' },
  { method: 'GET', route: '/api/admin/trial-campaign', module: 'Admin' },
  { method: 'POST', route: '/api/analytics/visit', module: 'Analytics' },
  { method: 'POST', route: '/api/tracking/events', module: 'Analytics' },
];

function ensureMetric(method: string, route: string, moduleName: ApiModuleName): EndpointMetric {
  const key = `${method} ${route}`;
  let entry = endpointRegistry.get(key);
  if (!entry) {
    entry = {
      key,
      method,
      route,
      module: moduleName,
      totalRequests: 0,
      successCount: 0,
      clientErrorCount: 0,
      serverErrorCount: 0,
      authFailureCount: 0,
      totalDurationMs: 0,
      maxDurationMs: 0,
      lastStatusCode: null,
      lastLatencyMs: null,
      lastSeenAt: null,
      lastErrorAt: null,
      lastErrorMessage: null,
      statusCodes: {},
    };
    if (endpointRegistry.size < 400) {
      endpointRegistry.set(key, entry);
    }
  }
  return entry;
}

for (const b of BASELINE_ENDPOINTS) {
  ensureMetric(b.method, b.route, b.module);
}

/** Normalize dynamic path parameters (cuid/uuid/numeric IDs) to :id */
export function normalizeApiPath(rawUrl: string): string {
  const pathOnly = (rawUrl || '/').split('?')[0].replace(/\/+$/, '') || '/';
  return pathOnly
    .split('/')
    .map((seg, idx) => {
      if (idx <= 2) return seg;
      if (/^[0-9]+$/.test(seg)) return ':id';
      if (/^[a-f0-9-]{20,}$/i.test(seg)) return ':id';
      if (/^c[a-z0-9]{18,}$/i.test(seg)) return ':id';
      return seg;
    })
    .join('/');
}

export function classifyApiModule(route: string): ApiModuleName {
  if (route.startsWith('/api/auth') || route.startsWith('/api/onboarding')) return 'Authentication';
  if (route.startsWith('/api/users')) return 'User Management';
  if (
    route.startsWith('/api/djs') ||
    route.startsWith('/api/dashboard') ||
    route.startsWith('/api/sets') ||
    route.startsWith('/api/photos') ||
    route.startsWith('/api/opportunities')
  ) {
    return 'DJs';
  }
  if (route.startsWith('/api/mixes')) return 'Mixes';
  if (route.startsWith('/api/official-playlists') || route.startsWith('/api/smart-playlists')) return 'Playlists';
  if (
    route.startsWith('/api/rankings') ||
    route.startsWith('/api/hall-of-fame') ||
    route.startsWith('/api/battles')
  ) {
    return 'Music';
  }
  if (route.startsWith('/api/bookings') || route.startsWith('/api/gigs')) return 'Bookings';
  if (route.includes('/ticket') || route.startsWith('/api/user/tickets')) return 'Ticketing';
  if (route.startsWith('/api/events')) return 'Events';
  if (route.startsWith('/api/messages') || route.startsWith('/api/support')) return 'Messaging';
  if (route.startsWith('/api/notifications') || route.startsWith('/api/admin/notification')) return 'Notifications';
  if (route.startsWith('/api/trials') || route.includes('subscription')) return 'Subscriptions';
  if (route.startsWith('/api/payments')) return 'Payments';
  if (route.startsWith('/api/discover') || route.startsWith('/api/search')) return 'Search';
  if (route.startsWith('/api/campaigns') || route.startsWith('/api/popups') || route.startsWith('/api/blog')) {
    return 'Feed';
  }
  if (route.startsWith('/api/admin') || route.startsWith('/api/moderator') || route.startsWith('/api/reports')) {
    return 'Admin';
  }
  if (route.startsWith('/api/analytics') || route.startsWith('/api/tracking')) return 'Analytics';
  return 'Music';
}

/** Redact secrets, tokens, passwords, and auth headers from stack traces before exposing to Admin UI */
export function redactSensitiveStack(text?: string | null): string | null {
  if (!text) return null;
  return String(text)
    .replace(/(bearer\s+)[a-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_JWT]')
    .replace(/(password|secret|token|apikey|api_key|authorization)\s*[:=]\s*["']?[^\s"',;]+["']?/gi, '$1=[REDACTED]')
    .replace(/((?:postgres(?:ql)?|rediss?|mongodb(?:\+srv)?|mysql|amqps?|https?):\/\/[^:\s/]+:)[^@\s]+(@)/gi, '$1[REDACTED]$2');
}

export function apiMonitorMiddleware(req: any, res: any, next: any) {
  const url = req.originalUrl || req.url || '';
  if (!url.startsWith('/api/')) {
    return next();
  }

  const start = Date.now();
  res.on('finish', () => {
    try {
      const durationMs = Math.max(0, Date.now() - start);
      const method = String(req.method || 'GET').toUpperCase();
      const route = normalizeApiPath(url);
      const mod = classifyApiModule(route);
      const metric = ensureMetric(method, route, mod);
      const code = Number(res.statusCode || 200);
      const nowIso = new Date().toISOString();

      metric.totalRequests += 1;
      metric.totalDurationMs += durationMs;
      if (durationMs > metric.maxDurationMs) metric.maxDurationMs = durationMs;
      metric.lastStatusCode = code;
      metric.lastLatencyMs = durationMs;
      metric.lastSeenAt = nowIso;
      metric.statusCodes[String(code)] = (metric.statusCodes[String(code)] || 0) + 1;

      if (code >= 500) {
        metric.serverErrorCount += 1;
        metric.lastErrorAt = nowIso;
        metric.lastErrorMessage = `HTTP ${code}`;
      } else if (code === 401 || code === 403) {
        metric.authFailureCount += 1;
        metric.clientErrorCount += 1;
      } else if (code >= 400) {
        metric.clientErrorCount += 1;
      } else {
        metric.successCount += 1;
      }
    } catch {
      // Telemetry must never break request lifecycle
    }
  });

  next();
}

export function getApiMonitoringSnapshot() {
  const endpoints = Array.from(endpointRegistry.values()).map((m) => {
    const avgMs = m.totalRequests > 0 ? Math.round(m.totalDurationMs / m.totalRequests) : 0;
    const errorRate =
      m.totalRequests > 0
        ? Number(((m.serverErrorCount / m.totalRequests) * 100).toFixed(2))
        : 0;
    const health: 'operational' | 'degraded' | 'failed' =
      m.lastStatusCode !== null && m.lastStatusCode >= 500
        ? 'failed'
        : m.serverErrorCount > 0 || avgMs > 1500
        ? 'degraded'
        : 'operational';

    return {
      key: m.key,
      method: m.method,
      route: m.route,
      module: m.module,
      health,
      totalRequests: m.totalRequests,
      successCount: m.successCount,
      clientErrorCount: m.clientErrorCount,
      serverErrorCount: m.serverErrorCount,
      authFailureCount: m.authFailureCount,
      avgResponseTimeMs: avgMs,
      maxResponseTimeMs: m.maxDurationMs,
      lastStatusCode: m.lastStatusCode,
      lastLatencyMs: m.lastLatencyMs,
      errorRatePercent: errorRate,
      lastSeenAt: m.lastSeenAt,
      lastErrorAt: m.lastErrorAt,
      statusCodes: m.statusCodes,
    };
  });

  const failedEndpoints = endpoints.filter((e) => e.health === 'failed');
  const degradedEndpoints = endpoints.filter((e) => e.health === 'degraded');
  const operationalEndpoints = endpoints.filter((e) => e.health === 'operational');
  const totalRequests = endpoints.reduce((acc, e) => acc + e.totalRequests, 0);
  const totalServerErrors = endpoints.reduce((acc, e) => acc + e.serverErrorCount, 0);
  const totalAuthFailures = endpoints.reduce((acc, e) => acc + e.authFailureCount, 0);
  const avgResponseTimeMs =
    totalRequests > 0
      ? Math.round(
          Array.from(endpointRegistry.values()).reduce((acc, e) => acc + e.totalDurationMs, 0) /
            totalRequests
        )
      : 0;

  const byModule = API_MODULES.map((mod) => {
    const items = endpoints.filter((e) => e.module === mod);
    const failed = items.filter((e) => e.health === 'failed').length;
    const degraded = items.filter((e) => e.health === 'degraded').length;
    const reqs = items.reduce((a, b) => a + b.totalRequests, 0);
    const errs = items.reduce((a, b) => a + b.serverErrorCount, 0);
    return {
      module: mod,
      totalEndpoints: items.length,
      operational: items.length - failed - degraded,
      degraded,
      failed,
      totalRequests: reqs,
      errorRatePercent: reqs > 0 ? Number(((errs / reqs) * 100).toFixed(2)) : 0,
      endpoints: items,
    };
  });

  return {
    summary: {
      totalEndpoints: endpoints.length,
      operationalEndpoints: operationalEndpoints.length,
      degradedEndpoints: degradedEndpoints.length,
      failedEndpoints: failedEndpoints.length,
      totalRequests,
      totalServerErrors,
      totalAuthFailures,
      errorRatePercent:
        totalRequests > 0 ? Number(((totalServerErrors / totalRequests) * 100).toFixed(2)) : 0,
      avgResponseTimeMs,
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    },
    modules: byModule,
  };
}

module.exports = {
  API_MODULES,
  normalizeApiPath,
  classifyApiModule,
  redactSensitiveStack,
  apiMonitorMiddleware,
  getApiMonitoringSnapshot,
};
