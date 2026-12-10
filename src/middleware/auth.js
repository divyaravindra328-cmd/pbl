const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/env');
const { getDb } = require('../db/connection');

/**
 * Verifies the Bearer JWT in the Authorization header, checks that the user
 * still exists, is active, and matches token_version, and attaches `req.user`.
 * Deactivated accounts and their existing tokens are rejected immediately.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = getDb();
    const user = db
      .prepare('SELECT id, name, phone, usn, role, is_active, token_version FROM users WHERE id = ?')
      .get(payload.sub);

    if (!user || user.is_active !== 1) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    if (payload.tv !== undefined && payload.tv !== user.token_version) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    req.user = {
      id: user.id,
      role: user.role,
      name: user.name,
      phone: user.phone,
      usn: user.usn,
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * Enforces allowed user roles on protected backend routes.
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    return next();
  };
}

module.exports = {
  authenticate,
  requireRole,
};
