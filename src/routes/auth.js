const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { getDb } = require('../db/connection');
const { JWT_SECRET, JWT_EXPIRES_IN, BCRYPT_ROUNDS } = require('../config/env');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

/**
 * Signs a JWT containing only safe non-sensitive claims.
 */
function signUserToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      name: user.name,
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
    created_at: user.created_at,
  };
}

/**
 * POST /api/auth/register
 * Self-registration is strictly locked to STUDENT role.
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
        `INSERT INTO users (name, phone, usn, password_hash, role)
         VALUES (?, ?, ?, ?, 'STUDENT')`
      )
      .run(name, phone, usn, passwordHash);

    const user = db
      .prepare('SELECT id, name, phone, usn, role, created_at FROM users WHERE id = ?')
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
 * Accepts phone or USN via `identifier` (or `phone` / `usn`) + `password`.
 */
router.post('/login', (req, res, next) => {
  try {
    const rawIdentifier = req.body?.identifier || req.body?.phone || req.body?.usn || '';
    const identifier = String(rawIdentifier).trim();
    const password = String(req.body?.password || '');

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Phone/USN and password are required' });
    }

    const db = getDb();
    const user = db
      .prepare(
        `SELECT id, name, phone, usn, password_hash, role, created_at
         FROM users
         WHERE phone = ? OR UPPER(usn) = UPPER(?)`
      )
      .get(identifier, identifier);

    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = signUserToken(user);
    return res.json({
      token,
      user: toSafeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile from SQLite.
 */
router.get('/me', authenticate, (req, res, next) => {
  try {
    const db = getDb();
    const user = db
      .prepare('SELECT id, name, phone, usn, role, created_at FROM users WHERE id = ?')
      .get(req.user.id);

    if (!user) {
      return res.status(401).json({ error: 'User account not found' });
    }

    return res.json({ user: toSafeUser(user) });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/change-password
 * Authenticated users can update their own password after verifying currentPassword.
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
      .prepare('SELECT id, password_hash FROM users WHERE id = ?')
      .get(req.user.id);

    if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const nextHash = bcrypt.hashSync(newPassword, BCRYPT_ROUNDS);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, req.user.id);

    return res.json({ message: 'Password updated successfully' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
