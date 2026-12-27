const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');

function signToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

async function resolveUserFromToken(token) {
  if (!token) return null;
  const payload = jwt.verify(token, env.jwtSecret);
  if (!payload || !payload.sub) return null;
  const user = await User.findById(payload.sub).select('-passwordHash');
  if (!user) return null;
  return user;
}

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    }
    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired token', code: 'INVALID_TOKEN' });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token', code: 'INVALID_TOKEN' });
  }
}

async function optionalAuth(req, _res, next) {
  try {
    const token = extractToken(req);
    if (token) {
      const user = await resolveUserFromToken(token);
      if (user) req.user = user;
    }
  } catch (_err) {
    // Ignore invalid token for optional auth routes
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required', code: 'FORBIDDEN' });
  }
  next();
}

module.exports = { signToken, requireAuth, optionalAuth, requireAdmin };
