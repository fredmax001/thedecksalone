const path = require('path');
const dotenv = require('dotenv');
const isCompiledServer = __dirname.endsWith('/dist') || __dirname.endsWith('\\dist');
const projectRoot = path.join(__dirname, isCompiledServer ? '../..' : '..');
dotenv.config({ path: path.join(projectRoot, '.env') });
dotenv.config({ path: path.join(projectRoot, 'api', '.env'), override: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const passport = require('passport');
const cookieParser = require('cookie-parser');
const { prisma } = require('./utils/prisma');
const { authMiddleware } = require('./middleware/auth');
const { generalLimiter } = require('./utils/rateLimiter');
const { serveUploads, getUploadErrorResponse } = require('./utils/upload');
require('./utils/passport'); // Initialize passport strategies

// NEW: Import compression and logger
const compression = require('compression');
const { logger, redactUrlToken } = require('./utils/logger');
const promClient = require('prom-client');
const { randomUUID: uuidv4 } = require('crypto');

// Configure Prometheus default metrics
promClient.collectDefaultMetrics();
const httpRequestDurationMicroseconds = new promClient.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'code'],
  buckets: [0.1, 0.3, 0.5, 0.7, 1, 3, 5, 7, 10]
});

const authRoutes = require('./routes/auth');
const djRoutes = require('./routes/djs');
const mixRoutes = require('./routes/mixes');
const rankingRoutes = require('./routes/rankings');
const bookingRoutes = require('./routes/bookings');
const eventRoutes = require('./routes/events');
const reviewRoutes = require('./routes/reviews');
const battleRoutes = require('./routes/battles');
const popupRoutes = require('./routes/popups');
const dashboardRoutes = require('./routes/dashboard');
const adminRoutes = require('./routes/admin');
const paymentRoutes = require('./routes/payments');
const paypalRoutes = require('./routes/paypal');
const messageRoutes = require('./routes/messages');
const ogRoutes = require('./routes/og');
const userRoutes = require('./routes/users');
const discoverRoutes = require('./routes/discover');
const campaignRoutes = require('./routes/campaigns');
const gigRoutes = require('./routes/gigs');
const photoRoutes = require('./routes/photos');
const opportunityRoutes = require('./routes/opportunities');
const setRoutes = require('./routes/sets');

const notificationRoutes = require('./routes/notifications');
const onboardingRoutes = require('./routes/onboarding');
const trackingRoutes = require('./routes/tracking');
const adminNotificationsRoutes = require('./routes/adminNotifications');
const analyticsRoutes = require('./routes/analytics');
const ticketRoutes = require('./routes/tickets');
const eventTicketingRoutes = require('./routes/eventTicketing');
const userTicketRoutes = require('./routes/userTickets');
const sitemapRoutes = require('./routes/sitemap');
const reportRoutes = require('./routes/reports');
const supportRoutes = require('./routes/support');
const moderatorRoutes = require('./routes/moderator');
const officialPlaylistRoutes = require('./routes/officialPlaylists');
const smartPlaylistRoutes = require('./routes/smartPlaylists');
const developerRoutes = require('./routes/developers');
const hallOfFameRoutes = require('./routes/hallOfFame');
const appVersionRoutes = require('./routes/appVersion');
const blogRoutes = require('./routes/blog');
const trialRoutes = require('./routes/trials');
const { apiMonitorMiddleware } = require('./utils/apiMonitor');

const app = express();
// Trust exactly one reverse proxy hop (nginx) — INFRA-16: `true` trusts every
// XFF entry, making req.ip the client-spoofable leftmost entry.
app.set('trust proxy', 1);
const PORT = process.env.PORT || 5000;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const ALLOWED_ORIGINS = FRONTEND_URL.split(',').map((u) => u.trim()).filter(Boolean);
// Ensure official HTTPS domains, subdomains, and Capacitor native origins are allowed
[
  'https://decksalone.com',
  'https://www.decksalone.com',
  'https://app.decksalone.com',
  'https://localhost',
  'capacitor://localhost',
  'ionic://localhost',
].forEach((origin) => {
  if (!ALLOWED_ORIGINS.includes(origin)) ALLOWED_ORIGINS.push(origin);
});
// Add common dev server origins for local development only
if (process.env.NODE_ENV !== 'production') {
  [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:3001',
    'http://127.0.0.1:5173',
  ].forEach((origin) => {
    if (!ALLOWED_ORIGINS.includes(origin)) ALLOWED_ORIGINS.push(origin);
  });
}


// Security headers hardened for production
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  contentSecurityPolicy: false, // API returns JSON; CSP is enforced by nginx/frontend
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xssFilter: true,
  noSniff: true,
}));

// User & Auth Cache-Control isolation: Prevent any shared, proxy, browser, or SW caching of authenticated or user-specific API data
app.use((req, res, next) => {
  if (req.headers.authorization || req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

function isAllowedOrigin(origin: string | undefined) {
  // Allow requests without an Origin header (native apps, server-to-server, healthchecks).
  // Explicitly reject literal 'null' origins (sandboxed iframe CORS bypass with credentials).
  if (!origin) return true;
  if (origin === 'null') return false;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  // Allow HTTPS decksalone.com subdomains only in production
  if (/^https:\/\/([a-zA-Z0-9-]+\.)?decksalone\.com$/.test(origin)) return true;
  // Allow exact Capacitor native WebView origins in production
  if (
    origin === 'https://localhost' ||
    origin === 'capacitor://localhost' ||
    origin === 'ionic://localhost'
  ) return true;
  return process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

// Middleware - restrict browser origins in production.
app.use(cors({
  origin: (origin: string | undefined, callback?: (err: Error | null, allow?: boolean) => void) => {
    const allowed = isAllowedOrigin(origin);
    if (!allowed) {
      logger.warn('CORS origin rejected', { origin });
    }
    if (typeof callback === 'function') {
      return callback(null, allowed);
    }
    return allowed;
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Body parsers — strict 1 MB limit for JSON (DoS prevention).
// File uploads use multer directly on routes and bypass this limit.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Add compression middleware to scale network throughput
app.use(compression());

// Request tracing middleware
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || uuidv4();
  res.setHeader('X-Request-Id', req.id);
  
  // Start timer for Prometheus metrics
  res.locals.startEpoch = Date.now();
  
  res.on('finish', () => {
    const responseTimeInMs = Date.now() - res.locals.startEpoch;
    httpRequestDurationMicroseconds
      .labels(req.method, req.route ? req.route.path : req.path, res.statusCode)
      .observe(responseTimeInMs / 1000);
      
    // Log request completion (D2: token= JWTs in gated media URLs must not hit logs)
    logger.info('HTTP Request', {
      requestId: req.id,
      method: req.method,
      url: redactUrlToken(req.originalUrl),
      status: res.statusCode,
      duration: responseTimeInMs
    });
  });
  
  next();
});

// Cookie parser — required for Google OAuth state cookie validation
app.use(cookieParser());

// Passport initialization
app.use(passport.initialize());

// Serve uploaded files statically
serveUploads(app);

// Health check
app.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    return res.status(503).json({ success: false, error: 'Database unreachable' });
  }
  const { getCacheStats } = require('./utils/redis');
  res.json({
    success: true,
    message: 'Deck Salone API is running',
    database: 'up',
    cache: getCacheStats(),
    timestamp: new Date().toISOString(),
  });
});

// Readiness check (D4/3b): DB + Redis, used by the compose healthcheck.
// Kept separate from /health above, which compose already references.
app.get('/health/readiness', require('./utils/readiness').readinessHandler);

// Expose Prometheus metrics endpoint (restricted to internal IPs or bearer token)
app.get('/metrics', async (req, res) => {
  const allowedIps = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
  const forwarded = req.headers['x-forwarded-for'];
  const clientIp = forwarded
    ? String(forwarded).split(',').map((p) => p.trim()).filter(Boolean).pop()
    : (req.ip || req.socket?.remoteAddress || '');
  const token = req.headers.authorization?.replace('Bearer ', '');
  const expectedToken = process.env.METRICS_TOKEN;

  const isInternal = allowedIps.includes(clientIp);
  const hasValidToken = expectedToken && token === expectedToken;

  if (!isInternal && !hasValidToken) {
    return res.status(403).json({ success: false, error: 'Forbidden' });
  }

  res.set('Content-Type', promClient.register.contentType);
  res.end(await promClient.register.metrics());
});

// Rate limit API traffic only. Static frontend assets should not consume API quota.
app.use('/api', apiMonitorMiddleware);
app.use('/api', generalLimiter);

app.use('/api/auth', authRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/djs', djRoutes);
app.use('/api/mixes', mixRoutes);
app.use('/api/rankings', rankingRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/events/:id/tickets', ticketRoutes);
app.use('/api/events/:id/ticketing', eventTicketingRoutes);
app.use('/api/user/tickets', userTicketRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/battles', battleRoutes);
app.use('/api/popups', popupRoutes);
app.use('/api/dashboard', authMiddleware, dashboardRoutes);
app.use('/api/admin', authMiddleware, adminRoutes);
app.use('/api/moderator', moderatorRoutes);
app.use('/api/official-playlists', officialPlaylistRoutes);
app.use('/api/smart-playlists', smartPlaylistRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/payments/paypal', paypalRoutes);
app.use('/api/messages', authMiddleware, messageRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/support', authMiddleware, supportRoutes);
app.use('/api/users', userRoutes);

app.use('/api/discover', discoverRoutes);
app.use('/api/campaigns', campaignRoutes);
app.use('/api/gigs', gigRoutes);
app.use('/api/opportunities', authMiddleware, opportunityRoutes);
app.use('/api/photos', photoRoutes);
app.use('/api/sets', setRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/tracking', trackingRoutes);
app.use('/api/admin/notification-intelligence', adminNotificationsRoutes);
app.use('/api/developers', developerRoutes);
app.use('/api/hall-of-fame', hallOfFameRoutes);
app.use('/api/blog', blogRoutes);
app.use('/api/app', appVersionRoutes);
app.use('/api/trials', trialRoutes);

// Safe image proxy endpoint to allow Canvas export without CORS/tainting issues.
// Hardened against SSRF (UPL-4 / INFRA-5): host allowlist, private-IP block after
// DNS resolution, no redirect following, 5 MB cap, image content-types only.
app.get('/api/proxy-image', async (req, res) => {
  const { assertSafeProxyUrl, ProxyUrlError, PROXY_ALLOWED_CONTENT_TYPES } = require('./utils/imageProxy');
  try {
    const imageUrl = req.query.url;
    if (!imageUrl || typeof imageUrl !== 'string') {
      return res.status(400).send('Invalid image URL');
    }

    const parsed = await assertSafeProxyUrl(imageUrl);

    const axios = require('axios');
    // maxRedirects: 0 — a 3xx is rejected by validateStatus, so redirect-to-internal
    // bypasses are impossible; each hop would re-validate the allowlist anyway.
    const response = await axios.get(parsed.toString(), {
      responseType: 'arraybuffer',
      timeout: 10000,
      maxContentLength: 5 * 1024 * 1024,
      maxRedirects: 0,
      validateStatus: (s: number) => s >= 200 && s < 300,
      headers: {
        'User-Agent': 'DeckSalone/1.0 ImageProxy',
      },
    });

    const contentType = String(response.headers['content-type'] || '')
      .split(';')[0].trim().toLowerCase();
    if (!PROXY_ALLOWED_CONTENT_TYPES.has(contentType)) {
      return res.status(502).send('Upstream returned an unsupported content type');
    }
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(Buffer.from(response.data));
  } catch (error) {
    if (error instanceof ProxyUrlError || (error && error.statusCode === 400)) {
      return res.status(400).send((error && error.message) || 'Invalid image URL');
    }
    return res.status(502).send('Failed to proxy image');
  }
});

// OG Meta routes for social media sharing (own file)
app.use('/og', ogRoutes);
app.use('/sitemap.xml', sitemapRoutes);

// Android App Links domain verification (Digital Asset Links).
// Must be served before express.static, which ignores dot-directories.
app.get('/.well-known/assetlinks.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.status(200).send(JSON.stringify([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'decksalone.com',
        sha256_cert_fingerprints: [
          '9C:BC:6D:60:69:6C:30:04:1B:CB:C1:FC:43:0E:12:CC:57:4B:BA:7A:FE:FD:A4:A0:A7:5F:74:BE:F7:12:6C:F7',
        ],
      },
    },
  ]));
});

// Serve built frontend static files (production build) with cache-busting
// Handle both ts-node (runs from api/) and compiled dist (runs from api/dist/)
const isCompiled = __dirname.endsWith('/dist') || __dirname.endsWith('\\dist');
const distDir = path.join(__dirname, isCompiled ? '../../dist' : '../dist');
app.use(express.static(distDir, {
  setHeaders: (res, filePath) => {
    // No cache for HTML (always fresh)
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    // Long cache for hashed assets (JS/CSS with content hash)
    else if (filePath.match(/\.[a-f0-9]{8,}\.(js|css)$/)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));

const fs = require('fs');

// Cache index.html template in memory to eliminate blocking fs.readFileSync on every SPA navigation
let cachedIndexHtml: string | null = null;
let cachedIndexMtimeMs = 0;

function getIndexHtmlTemplate(indexPath: string): string | null {
  try {
    if (process.env.NODE_ENV === 'production' && cachedIndexHtml) {
      return cachedIndexHtml;
    }
    if (!fs.existsSync(indexPath)) return null;
    const stat = fs.statSync(indexPath);
    if (!cachedIndexHtml || stat.mtimeMs !== cachedIndexMtimeMs) {
      cachedIndexHtml = fs.readFileSync(indexPath, 'utf8');
      cachedIndexMtimeMs = stat.mtimeMs;
    }
    return cachedIndexHtml;
  } catch {
    return null;
  }
}

// Simple in-memory LRU cache for SSR meta tags (30s TTL) to avoid DB hits on every page load
const META_CACHE_TTL_MS = 30_000;
const metaCache = new Map();
function getCachedMeta(path) {
  const entry = metaCache.get(path);
  if (!entry) return null;
  if (Date.now() - entry.ts > META_CACHE_TTL_MS) {
    metaCache.delete(path);
    return null;
  }
  return entry.data;
}
function setCachedMeta(path, data) {
  metaCache.set(path, { ts: Date.now(), data });
  // Simple LRU: cap at 200 entries
  if (metaCache.size > 200) {
    const firstKey = metaCache.keys().next().value;
    metaCache.delete(firstKey);
  }
}

// Dynamic Open Graph & Meta Tag SSR handler for social media previews (WhatsApp, Instagram, Twitter, FB, etc.)
async function serveAppWithMeta(req, res) {
  if (req.path.startsWith('/assets/') || req.path.match(/\.(js|css|png|jpg|jpeg|gif|ico|svg|json|woff2?|ttf|eot)$/)) {
    return res.status(404).send('Asset Not Found');
  }

  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const indexPath = path.join(distDir, 'index.html');
  let html = getIndexHtmlTemplate(indexPath);
  if (!html) {
    return res.status(404).send('App not built yet');
  }

  const makeAbsoluteUrl = (u) => {
    if (!u) return 'https://decksalone.com/logo-web.png';
    if (u.startsWith('http://') || u.startsWith('https://')) return u;
    return `https://decksalone.com${u.startsWith('/') ? '' : '/'}${u}`;
  };

  // Static route titles mapping
  const staticRouteTitles: Record<string, string> = {
    '/': 'Deck Salone',
    '/discover': 'Deck Salone | Discover',
    '/rankings': 'Deck Salone | Rankings',
    '/mixes': 'Deck Salone | Mixes',
    '/events': 'Deck Salone | Events',
    '/playlists': 'Deck Salone | Playlists',
    '/library': 'Deck Salone | My Library',
    '/feed': 'Deck Salone | Feed',
    '/pricing': 'Deck Salone | Pricing',
    '/booking': 'Deck Salone | Book a DJ',
    '/request-dj': 'Deck Salone | Request DJ',
    '/hall-of-fame': 'Deck Salone | Hall of Fame',
    '/account': 'Deck Salone | Account',
    '/terms': 'Deck Salone | Terms of Service',
    '/privacy': 'Deck Salone | Privacy Policy',
    '/login': 'Deck Salone | Sign In',
    '/register': 'Deck Salone | Create Account',
    '/reset-password': 'Deck Salone | Reset Password',
  };

  // Default site metadata fallback
  let cleanPath = req.path || '/';
  if (cleanPath.length > 1 && cleanPath.endsWith('/')) {
    cleanPath = cleanPath.slice(0, -1);
  }
  let pageUrl = `https://decksalone.com${cleanPath === '/' ? '' : cleanPath}`;
  if (cleanPath === '/') {
    pageUrl = 'https://decksalone.com/';
  }

  let title = staticRouteTitles[cleanPath] || (cleanPath === '/' ? 'Deck Salone' : 'Deck Salone');
  let description = "Discover top DJs, listen to exclusive Sierra Leonean mixes, book DJs for events, and experience live DJ battles on Deck Salone.";
  let image = "https://decksalone.com/logo-web.png";

  // Check cache first to avoid DB queries on every page load
  const cached = getCachedMeta(req.path);
  if (cached) {
    title = cached.title;
    description = cached.description;
    image = cached.image;
    pageUrl = cached.pageUrl;
  } else {
    try {
      // 1. Mix Detail Route: /mix/:dj/:slug or /:dj/:slug or /mix/:id
      const mixTwoSegMatch = req.path.match(/^\/(?:mix|mixes)\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)$/) ||
        req.path.match(/^\/(?!(?:api|assets|dashboard|user|events|login|register|playlists|playlist|discover|rankings|booking|pricing|help|blog|about|terms|privacy|install|developers|dj|hall-of-fame|battles|feed|account)(?:\/|$))([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)$/);
      const mixSingleSegMatch = req.path.match(/^\/(?:mix|mixes)\/([a-zA-Z0-9_-]+)$/);

      let mix = null;
      if (mixTwoSegMatch) {
        const djId = mixTwoSegMatch[1];
        const mixSlug = mixTwoSegMatch[2];
        mix = await prisma.mix.findFirst({
          where: {
            OR: [
              { slug: { equals: mixSlug, mode: 'insensitive' } },
              { id: mixSlug },
            ],
            dj: {
              OR: [
                { id: djId },
                { user: { username: { equals: djId, mode: 'insensitive' } } },
                { stageName: { equals: djId.replace(/-/g, ' '), mode: 'insensitive' } },
                { stageName: { equals: djId, mode: 'insensitive' } },
              ],
            },
          },
          include: { dj: { select: { stageName: true, avatar: true, user: { select: { username: true } } } } },
        });
        if (!mix) {
          mix = await prisma.mix.findFirst({
            where: {
              OR: [
                { slug: { equals: mixSlug, mode: 'insensitive' } },
                { id: mixSlug },
              ],
            },
            include: { dj: { select: { stageName: true, avatar: true, user: { select: { username: true } } } } },
          });
        }
      } else if (mixSingleSegMatch) {
        const identifier = mixSingleSegMatch[1];
        mix = await prisma.mix.findFirst({
          where: {
            OR: [
              { id: identifier },
              { slug: { equals: identifier, mode: 'insensitive' } },
            ],
          },
          include: { dj: { select: { stageName: true, avatar: true, user: { select: { username: true } } } } },
        });
      }

      if (mix) {
        const djName = mix.dj?.stageName || 'DJ';
        const djHandle = mix.dj?.user?.username || (mix.dj?.stageName ? mix.dj.stageName.toLowerCase().replace(/[^a-z0-9_-]/g, '') : 'dj');
        const mixSlug = mix.slug || (mix.title ? mix.title.toLowerCase().replace(/[^a-z0-9_-]/g, '-') : mix.id);
        pageUrl = `https://decksalone.com/${djHandle}/${mixSlug}`;
        title = `Deck Salone | ${mix.title}`;
        description = mix.description
          ? mix.description.slice(0, 160)
          : `Listen to "${mix.title}" by ${djName} (${mix.genre || 'Mix'}). ${mix.plays || 0} plays on Deck Salone.`;
        image = makeAbsoluteUrl(mix.coverImage || mix.dj?.avatar);
      }

      // 2. DJ Profile Route: /dj/:identifier
      const djMatch = req.path.match(/^\/dj\/([a-zA-Z0-9_-]+)/);
      if (djMatch) {
        const identifier = djMatch[1];
        const dj = await prisma.djProfile.findFirst({
          where: {
            OR: [
              { id: identifier },
              { user: { username: { equals: identifier, mode: 'insensitive' } } },
            ],
          },
          include: { user: true },
        });
        if (dj) {
          const djHandle = dj.user?.username || dj.stageName.toLowerCase().replace(/[^a-z0-9_-]/g, '');
          pageUrl = `https://decksalone.com/dj/${djHandle}`;
          title = `Deck Salone | ${dj.stageName}`;
          description = dj.bio
            ? dj.bio.slice(0, 160)
            : `Book ${dj.stageName} for events, listen to mixes, and explore official DJ rankings on Deck Salone.`;
          image = makeAbsoluteUrl(dj.avatar || dj.coverBanner);
        }
      }

      // 3. User Profile Route: /user/:username
      const userMatch = req.path.match(/^\/user\/([a-zA-Z0-9_-]+)/);
      if (userMatch) {
        const username = userMatch[1].toLowerCase();
        const user = await prisma.user.findUnique({
          where: { username },
          include: { djProfile: true },
        });
        if (user) {
          const nameStr = user.djProfile?.stageName || user.name || user.username;
          title = `Deck Salone | ${nameStr}`;
          description = user.bio
            ? user.bio.slice(0, 160)
            : `Check out ${nameStr}'s profile on Deck Salone, Sierra Leone's #1 DJ platform.`;
          image = makeAbsoluteUrl(user.avatar || user.djProfile?.avatar);
        }
      }

      // 4. Event Detail Route: /events/:id or /event/:id
      const eventMatch = req.path.match(/^\/(?:events|event)\/([a-zA-Z0-9_-]+)/);
      if (eventMatch) {
        const eventId = eventMatch[1];
        const event = await prisma.event.findUnique({
          where: { id: eventId },
          include: { dj: true },
        });
        if (event) {
          title = `Deck Salone | ${event.title}`;
          description = event.description
            ? event.description.slice(0, 160)
            : `Get tickets and details for ${event.title} at ${event.venue || event.city || 'Sierra Leone'} on Deck Salone.`;
          image = makeAbsoluteUrl(event.image || event.banner || event.poster || event.dj?.avatar);
        }
      }

      // 5. Official Playlists / Playlist Detail Route: /playlists/:id or /playlist/:id
      const playlistMatch = req.path.match(/^\/(?:playlists|playlist)\/([a-zA-Z0-9_-]+)/);
      if (playlistMatch) {
        const playlistId = playlistMatch[1];
        const playlist = await prisma.officialPlaylist.findUnique({
          where: { id: playlistId },
        });
        if (playlist) {
          title = `Deck Salone | ${playlist.title}`;
          description = playlist.description
            ? playlist.description.slice(0, 160)
            : `Listen to "${playlist.title}" curated on Deck Salone.`;
          image = makeAbsoluteUrl(playlist.coverImage);
        }
      }

      // 6. Hall of Fame Route: /hall-of-fame
      if (req.path.startsWith('/hall-of-fame')) {
        title = `Deck Salone | Hall of Fame`;
        description = `Celebrating Sierra Leone's most legendary DJs and iconic mixes of all time on Deck Salone.`;
        const legendDj = await prisma.djProfile.findFirst({
          where: { isPublic: true },
          orderBy: { rankingScore: 'desc' },
        });
        image = makeAbsoluteUrl(legendDj?.avatar || legendDj?.coverBanner);
      }

      // 7. Rankings Route: /rankings
      if (req.path.startsWith('/rankings')) {
        title = `Deck Salone | Rankings`;
        description = `Top rated DJs in Sierra Leone based on weekly streams, gig bookings, community votes, and activity.`;
        const topDj = await prisma.djProfile.findFirst({
          where: { isPublic: true },
          orderBy: { rankingScore: 'desc' },
        });
        image = makeAbsoluteUrl(topDj?.avatar);
      }

      // Store result in cache for subsequent requests
      setCachedMeta(req.path, { title, description, image, pageUrl });
    } catch (err) {
      logger.error('Meta injection error:', { error: err.message, path: req.path });
    }
  }

  const escapeHtml = (str) =>
    str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImage = escapeHtml(image);
  const safeUrl = escapeHtml(pageUrl);

  html = html
    .replace(/<title>.*?<\/title>/gi, `<title>${safeTitle}</title>`)
    .replace(/<meta name="description" content=".*?" \/>/gi, `<meta name="description" content="${safeDesc}" />`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/gi, `<link rel="canonical" href="${safeUrl}" />`)
    .replace(/<meta property="og:title" content=".*?" \/>/gi, `<meta property="og:title" content="${safeTitle}" />`)
    .replace(/<meta property="og:description" content=".*?" \/>/gi, `<meta property="og:description" content="${safeDesc}" />`)
    .replace(/<meta property="og:image" content=".*?" \/>/gi, `<meta property="og:image" content="${safeImage}" />`)
    .replace(/<meta property="og:url" content=".*?" \/>/gi, `<meta property="og:url" content="${safeUrl}" />`)
    .replace(/<meta name="twitter:title" content=".*?" \/>/gi, `<meta name="twitter:title" content="${safeTitle}" />`)
    .replace(/<meta name="twitter:description" content=".*?" \/>/gi, `<meta name="twitter:description" content="${safeDesc}" />`)
    .replace(/<meta name="twitter:image" content=".*?" \/>/gi, `<meta name="twitter:image" content="${safeImage}" />`);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
}

// SPA fallback for React Router — serve index.html with dynamic Open Graph tags for social sharing
app.use((req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/og/')) {
    return next();
  }
  serveAppWithMeta(req, res);
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, error: `Route ${req.method} ${req.path} not found` });
});

const { logSystemError, checkAndSendDailyBugReport } = require('./utils/bugReport');
const { sendErrorAlert } = require('./utils/logger');

// Global error handler
app.use((err, req, res, next) => {
  // UPL-12: multer rejections and fileFilter errors map to 413/400, not 500.
  const uploadError = getUploadErrorResponse(err);
  if (uploadError) {
    return res.status(uploadError.status).json({ success: false, error: uploadError.message });
  }

  logger.error('Error:', { error: err.message, stack: err.stack, path: redactUrlToken(req.path) });
  const status = err.status || 500;
  const message = status >= 500 ? 'Internal server error' : (err.message || 'Internal server error');

  // Log 500 server errors into SystemErrorLog and dispatch instant ops alert
  if (status >= 500) {
    sendErrorAlert({
      message: err.message || 'Internal server error',
      stack: err.stack,
      path: redactUrlToken(req.path),
      method: req.method,
      statusCode: status,
    }).catch(() => {});

    logSystemError({
      level: 'ERROR',
      source: 'API',
      message: err.message || 'Internal server error',
      stackTrace: err.stack,
      path: redactUrlToken(req.path),
      method: req.method,
      userId: req.user?.id || null,
      userEmail: req.user?.email || null,
      ipAddress: req.ip || req.socket?.remoteAddress || null,
    }).catch(() => {});
  }

  res.status(status).json({
    success: false,
    error: message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

// Module-level handles for graceful shutdown (INFRA-3): the HTTP server, the
// background setInterval/setTimeout handles, and a double-shutdown guard.
let httpServer: import('http').Server | null = null;
const backgroundIntervals: NodeJS.Timeout[] = [];
const backgroundTimeouts: NodeJS.Timeout[] = [];
let isShuttingDown = false;

// Graceful shutdown
async function shutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('Shutting down gracefully...');

  // Stop background jobs from firing new work while we drain (INFRA-3).
  backgroundIntervals.forEach((t) => clearInterval(t));
  backgroundTimeouts.forEach((t) => clearTimeout(t));

  // Stop accepting new connections and wait (bounded) for in-flight requests.
  // server.close() only fires its callback once all sockets drain; if it
  // doesn't within 10s we exit anyway so SIGKILL never truncates shutdown.
  const drain = new Promise<void>((resolve) => {
    if (!httpServer || !httpServer.listening) return resolve();
    httpServer.close(() => resolve());
  });
  await Promise.race([
    drain,
    new Promise<void>((resolve) => setTimeout(resolve, 10_000)),
  ]);

  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGHUP', () => logger.info('SIGHUP ignored'));

const { checkAndSendTrialNotifications } = require('./utils/trial');
const { cleanupOldNotifications } = require('./utils/notifications');
const { startScheduledJobs } = require('./jobs/scheduler');

function startBackgroundJobs() {
  logger.info('[BackgroundJobs] Starting scheduled background tasks');

  // Run 14-day trial notifications check on startup and every 6 hours
  checkAndSendTrialNotifications();
  backgroundIntervals.push(setInterval(checkAndSendTrialNotifications, 6 * 60 * 60 * 1000));

  // Run daily bug report check every 24 hours (and 30 seconds after startup)
  backgroundTimeouts.push(setTimeout(() => {
    checkAndSendDailyBugReport();
  }, 30 * 1000));
  backgroundIntervals.push(setInterval(checkAndSendDailyBugReport, 24 * 60 * 60 * 1000));

  // Clean up read notifications older than 30 days every 24 hours (and on startup)
  cleanupOldNotifications(30).catch((err: any) => logger.error('[Server] Notification cleanup failed:', err));
  backgroundIntervals.push(setInterval(() => {
    cleanupOldNotifications(30).catch((err: any) => logger.error('[Server] Notification cleanup failed:', err));
  }, 24 * 60 * 60 * 1000));

  // Purge any Daily System Bug Report notifications mistakenly sent to non-admin users (MODERATOR, etc.)
  prisma.notification.deleteMany({
    where: {
      title: '🚨 Daily System Bug Report',
      user: { role: { notIn: ['ADMIN', 'SUPER_ADMIN'] } },
    },
  }).catch(() => {});

  // Phase 2: scheduled ranking & discovery score recalculation jobs
  startScheduledJobs();
}

if (require.main === module) {
  httpServer = app.listen(PORT, () => {
    logger.info(`Deck Salone API running on port ${PORT}`);
    logger.info(`Health check: http://localhost:${PORT}/health`);
    startBackgroundJobs();
  });
}

function startServer(port = PORT, onListen?: () => void) {
  httpServer = app.listen(port, () => {
    if (typeof onListen === 'function') onListen();
  });
  return httpServer;
}

app.startBackgroundJobs = startBackgroundJobs;
app.startServer = startServer;
module.exports = app;

