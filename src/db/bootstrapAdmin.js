const bcrypt = require('bcrypt');
const { BCRYPT_ROUNDS } = require('../config/env');
const { getDb } = require('./connection');

/**
 * Ensures at least one ADMIN user exists on startup using ADMIN_ID and ADMIN_PASSWORD.
 * Never logs or exposes the admin password.
 */
function ensureInitialAdmin() {
  const db = getDb();
  const existingAdmin = db
    .prepare("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1")
    .get();

  if (existingAdmin) {
    return { created: false, reason: 'already_exists' };
  }

  const adminId = String(process.env.ADMIN_ID || '').trim().toUpperCase();
  const adminPassword = String(process.env.ADMIN_PASSWORD || '');
  const adminName = String(process.env.ADMIN_NAME || 'Canteen Admin').trim() || 'Canteen Admin';
  const adminPhone = String(process.env.ADMIN_PHONE || '9999999999').trim() || '9999999999';

  if (
    !adminId ||
    !adminPassword ||
    adminId.startsWith('CHANGE_ME') ||
    adminPassword.startsWith('CHANGE_ME')
  ) {
    console.warn('No ADMIN account exists and ADMIN_ID / ADMIN_PASSWORD are not configured.');
    return { created: false, reason: 'missing_env' };
  }

  if (adminPassword.length < 6) {
    console.warn('ADMIN_PASSWORD must be at least 6 characters; initial admin was not created.');
    return { created: false, reason: 'weak_password' };
  }

  const passwordHash = bcrypt.hashSync(adminPassword, BCRYPT_ROUNDS);
  db.prepare(
    `INSERT INTO users (name, phone, usn, password_hash, role, is_active, token_version)
     VALUES (?, ?, ?, ?, 'ADMIN', 1, 1)`
  ).run(adminName, adminPhone, adminId, passwordHash);

  console.log(`Initial admin account bootstrapped for ID ${adminId}.`);
  return { created: true, adminId };
}

module.exports = {
  ensureInitialAdmin,
};
