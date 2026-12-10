const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { getDb } = require('../db/connection');
const { JWT_SECRET, JWT_EXPIRES_IN, BCRYPT_ROUNDS } = require('../config/env');
const { authenticate } = require('../middleware/auth');
const {
  checkLoginRateLimit,
  recordFailedLogin,
  clearFailedLogins,
} = require('../middleware/loginRateLimit');

const router = express.Router();

/**
 * Signs a JWT containing only safe non-sensitive claims and token_version.
 */
function signUserToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      name: user.name,
      tv: user.token_version || 1,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

/**
 * Strips password_hash and returns only safe user fields.
 */
function toSafeUser(user) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    usn: user.usn,
    role: user.role,
    is_active: user.is_active,
    created_at: user.created_at,
  };
}

/**
 * Shared portal login handler enforcing rate limit, active status, and allowed roles.
 * Always returns the same generic 401 error for wrong password, unknown user,
 * deactivated account, or wrong-role portal attempt.
 */
function handlePortalLogin(allowedRoles) {
  return (req, res, next) => {
    try {
      const rawIdentifier = req.body?.identifier || req.body?.phone || req.body?.usn || '';
      const identifier = String(rawIdentifier).trim();
      const password = String(req.body?.password || '');

      if (!identifier || !password) {
        return res.status(400).json({ error: 'ID/Phone and password are required' });
      }

      const limitStatus = checkLoginRateLimit(req, identifier);
      if (limitStatus.limited) {
        return res.status(429).json({
          error: `Too many failed login attempts. Please try again in ${limitStatus.retryAfterSec}s.`,
        });
      }

      const db = getDb();
      const user = db
        .prepare(
          `SELECT id, name, phone, usn, password_hash, role, is_active, token_version, created_at
           FROM users
           WHERE phone = ? OR UPPER(usn) = UPPER(?)`
        )
        .get(identifier, identifier);

      const passwordMatches = user ? bcrypt.compareSync(password, user.password_hash) : false;
      const roleAllowed = user ? allowedRoles.includes(user.role) : false;
      const isActive = user ? user.is_active === 1 : false;

      if (!user || !passwordMatches || !roleAllowed || !isActive) {
        recordFailedLogin(req, identifier);
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      clearFailedLogins(req, identifier);
      const token = signUserToken(user);
      return res.json({
        token,
        user: toSafeUser(user),
      });
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * POST /api/auth/register
 * Self-registration is strictly locked to STUDENT role. Any client `role` field is ignored.
 */
router.post('/register', (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const usn = String(req.body?.usn || '').trim().toUpperCase();
    const password = String(req.body?.password || '');

    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ error: 'Name must be between 2 and 80 characters' });
    }
    if (!/^\d{10}$/.test(phone)) {
      return res.status(400).json({ error: 'Phone number must be exactly 10 digits' });
    }
    if (!/^[A-Z0-9]{4,20}$/.test(usn)) {
      return res.status(400).json({ error: 'USN must be 4-20 alphanumeric characters' });
    }
    if (password.length < 6 || password.length > 72) {
      return res.status(400).json({ error: 'Password must be between 6 and 72 characters' });
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM users WHERE phone = ? OR usn = ?')
      .get(phone, usn);

    if (existing) {
      return res.status(409).json({ error: 'Phone number or USN is already registered' });
    }

    const passwordHash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
    const result = db
      .prepare(
        `INSERT INTO users (name, phone, usn, password_hash, role, is_active, token_version)
         VALUES (?, ?, ?, ?, 'STUDENT', 1, 1)`
      )
      .run(name, phone, usn, passwordHash);

    const user = db
      .prepare('SELECT id, name, phone, usn, role, is_active, token_version, created_at FROM users WHERE id = ?')
      .get(result.lastInsertRowid);

    const token = signUserToken(user);
    return res.status(201).json({
      token,
      user: toSafeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/login
 * Student login portal only. Staff/Admin credentials receive generic 401 here.
 */
router.post('/login', handlePortalLogin(['STUDENT']));

/**
 * POST /api/auth/staff-login
 * Staff & Admin login portal only. Student credentials receive generic 401 here.
 */
router.post('/staff-login', handlePortalLogin(['STAFF', 'ADMIN']));

/**
 * GET /api/auth/me
 * Returns the authenticated active user's profile from SQLite.
 */
router.get('/me', authenticate, (req, res, next) => {
  try {
    const db = getDb();
    const user = db
      .prepare('SELECT id, name, phone, usn, role, is_active, created_at FROM users WHERE id = ?')
      .get(req.user.id);

    if (!user || user.is_active !== 1) {
      return res.status(401).json({ error: 'User account not found' });
    }

    return res.json({ user: toSafeUser(user) });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/change-password
 * Authenticated users (STUDENT, STAFF, ADMIN) can update their own password.
 * Increments token_version and issues a fresh JWT so older tokens are revoked.
 */
router.post('/change-password', authenticate, (req, res, next) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }
    if (newPassword.length < 6 || newPassword.length > 72) {
      return res.status(400).json({ error: 'New password must be between 6 and 72 characters' });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'New password must be different from current password' });
    }

    const db = getDb();
    const user = db
      .prepare('SELECT id, name, role, password_hash, token_version FROM users WHERE id = ? AND is_active = 1')
      .get(req.user.id);

    if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const nextHash = bcrypt.hashSync(newPassword, BCRYPT_ROUNDS);
    const nextTokenVersion = (user.token_version || 1) + 1;

    db.prepare('UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?').run(
      nextHash,
      nextTokenVersion,
      req.user.id
    );

    const freshToken = signUserToken({
      id: user.id,
      role: user.role,
      name: user.name,
      token_version: nextTokenVersion,
    });

    return res.json({
      message: 'Password updated successfully',
      token: freshToken,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
