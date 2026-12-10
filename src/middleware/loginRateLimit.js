// Simple in-memory login rate limiter (5 failed attempts -> short lockout)

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 60 * 1000; // 60 seconds lockout
const WINDOW_MS = 5 * 60 * 1000; // 5-minute failure window

const attempts = new Map();

function buildAttemptKey(req, identifier) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const idPart = String(identifier || '').trim().toUpperCase() || 'EMPTY';
  return `${ip}::${idPart}`;
}

/**
 * Checks if the caller is currently locked out for too many failed logins.
 */
function checkLoginRateLimit(req, identifier) {
  const key = buildAttemptKey(req, identifier);
  const record = attempts.get(key);
  if (!record) return { limited: false };

  const now = Date.now();
  if (record.lockedUntil && now < record.lockedUntil) {
    const retryAfterSec = Math.ceil((record.lockedUntil - now) / 1000);
    return { limited: true, retryAfterSec };
  }

  if (now - record.firstAttemptAt > WINDOW_MS || (record.lockedUntil && now >= record.lockedUntil)) {
    attempts.delete(key);
    return { limited: false };
  }

  return { limited: false };
}

/**
 * Records a failed login attempt and activates lockout after MAX_FAILED_ATTEMPTS.
 */
function recordFailedLogin(req, identifier) {
  const key = buildAttemptKey(req, identifier);
  const now = Date.now();
  const existing = attempts.get(key);

  if (!existing || now - existing.firstAttemptAt > WINDOW_MS) {
    attempts.set(key, { count: 1, firstAttemptAt: now, lockedUntil: 0 });
    return;
  }

  existing.count += 1;
  if (existing.count >= MAX_FAILED_ATTEMPTS) {
    existing.lockedUntil = now + LOCKOUT_MS;
  }
}

/**
 * Clears failure tracking after a successful login.
 */
function clearFailedLogins(req, identifier) {
  attempts.delete(buildAttemptKey(req, identifier));
}

/**
 * Resets all stored rate-limit state (used in automated tests).
 */
function resetAllRateLimits() {
  attempts.clear();
}

module.exports = {
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_MS,
  checkLoginRateLimit,
  recordFailedLogin,
  clearFailedLogins,
  resetAllRateLimits,
};
