const { verifyToken } = require('../utils/jwt');
const { prisma } = require('../utils/prisma');
const { getCache, setCache, clearCache } = require('../utils/redis');

async function getActiveUserFromToken(token) {
  const decoded = verifyToken(token);
  if (!decoded || typeof decoded !== 'object' || decoded.role === 'onsite_staff') return null;

  const userId = decoded.id || decoded.userId;
  if (!userId) return null;

  // Tokens issued before tokenVersion existed have no version claim — treat as 0 (AUTH-1)
  const payloadTokenVersion = typeof decoded.tokenVersion === 'number' ? decoded.tokenVersion : 0;

  const cacheKey = `auth_user:${userId}`;
  const cached = await getCache(cacheKey);
  if (cached && cached.id && cached.role && cached.status === 'ACTIVE') {
    const cachedTokenVersion = typeof cached.tokenVersion === 'number' ? cached.tokenVersion : 0;
    if (cachedTokenVersion !== payloadTokenVersion) return null;
    return cached;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, status: true, tokenVersion: true },
  });
  if (!user || user.status !== 'ACTIVE') return null;

  const userTokenVersion = typeof user.tokenVersion === 'number' ? user.tokenVersion : 0;
  if (userTokenVersion !== payloadTokenVersion) return null;

  const authUser = {
    id: user.id,
    email: user.email,
    role: user.role,
    status: user.status,
    tokenVersion: userTokenVersion,
  };

  // Cache user auth session for 30 seconds to limit stale role/status windows
  await setCache(cacheKey, authUser, 30);

  return authUser;
}

async function invalidateUserAuthCache(userId) {
  if (!userId) return;
  // AUTH-1: await the deletion so callers can rely on the cache actually being
  // cleared before they respond (clearCache now returns its promise).
  await clearCache(`auth_user:${userId}`);
}


async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, error: 'Unauthorized: No token provided' });
    }

    const token = authHeader.split(' ')[1];
    const user = await getActiveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Invalid token' });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }
}

async function softAuthMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const user = await getActiveUserFromToken(token);
      if (user) {
        req.user = user;
      }
    }
    next();
  } catch (error) {
    next();
  }
}

function requireRole(...roles) {
  const allowedRoles = roles.flat().filter(Boolean);
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    // Role is already on req.user from authMiddleware — no extra DB query needed
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient permissions' });
    }
    next();
  };
}

export { authMiddleware, softAuthMiddleware, softAuthMiddleware as optionalAuthMiddleware, requireRole, invalidateUserAuthCache, getActiveUserFromToken };
module.exports = { authMiddleware, softAuthMiddleware, optionalAuthMiddleware: softAuthMiddleware, requireRole, invalidateUserAuthCache, getActiveUserFromToken };
