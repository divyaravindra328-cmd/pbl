const webpush = require('web-push');
const { getDb } = require('../db/connection');

let cachedVapidKeys = null;
let configuredSubject = null;

/**
 * Loads VAPID keys from environment variables, SQLite app_settings,
 * or generates and persists a new keypair automatically.
 * Private keys are never logged or returned to clients.
 */
function ensureVapidConfigured() {
  const envPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:canteen@dsatm.edu.in').trim();

  if (envPublic && envPrivate) {
    if (!cachedVapidKeys || cachedVapidKeys.publicKey !== envPublic || configuredSubject !== subject) {
      cachedVapidKeys = { publicKey: envPublic, privateKey: envPrivate };
      configuredSubject = subject;
      webpush.setVapidDetails(subject, envPublic, envPrivate);
    }
    return cachedVapidKeys;
  }

  const db = getDb();
  const pubRow = db.prepare("SELECT value FROM app_settings WHERE key = 'vapid_public_key'").get();
  const privRow = db.prepare("SELECT value FROM app_settings WHERE key = 'vapid_private_key'").get();

  let publicKey = pubRow?.value || '';
  let privateKey = privRow?.value || '';

  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;

    const upsert = db.prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    );
    upsert.run('vapid_public_key', publicKey);
    upsert.run('vapid_private_key', privateKey);
  }

  if (!cachedVapidKeys || cachedVapidKeys.publicKey !== publicKey || configuredSubject !== subject) {
    cachedVapidKeys = { publicKey, privateKey };
    configuredSubject = subject;
    webpush.setVapidDetails(subject, publicKey, privateKey);
  }

  return cachedVapidKeys;
}

/**
 * Returns only the public VAPID key safe to share with browsers.
 */
function getPublicVapidKey() {
  const { publicKey } = ensureVapidConfigured();
  return publicKey;
}

/**
 * Normalizes and validates a standard PushSubscription JSON payload.
 */
function parseSubscription(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const endpoint = String(raw.endpoint || '').trim();
  const p256dh = String(raw.keys?.p256dh || '').trim();
  const auth = String(raw.keys?.auth || '').trim();

  if (!endpoint || !p256dh || !auth) return null;
  if (!/^https?:\/\//i.test(endpoint)) return null;

  return { endpoint, p256dh, auth };
}

/**
 * Saves or rebinds a device PushSubscription to the given user.
 */
function saveSubscription(userId, rawSubscription) {
  const sub = parseSubscription(rawSubscription);
  if (!sub) {
    const err = new Error('Invalid push subscription payload');
    err.statusCode = 400;
    throw err;
  }

  const db = getDb();
  db.prepare(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET
       user_id = excluded.user_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth`
  ).run(userId, sub.endpoint, sub.p256dh, sub.auth);

  return sub.endpoint;
}

/**
 * Removes a device subscription for the given user (or all for user if endpoint omitted).
 */
function removeSubscription(userId, endpoint) {
  const db = getDb();
  if (endpoint) {
    return db
      .prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?')
      .run(userId, String(endpoint).trim()).changes;
  }
  return db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(userId).changes;
}

function countUserSubscriptions(userId) {
  const db = getDb();
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM push_subscriptions WHERE user_id = ?')
    .get(userId);
  return Number(row?.count || 0);
}

/**
 * Sends a Web Push notification to every subscribed device for a user.
 * Automatically cleans up expired (404 / 410) push endpoints.
 */
async function sendPushToUser(userId, payload) {
  ensureVapidConfigured();
  const db = getDb();
  const subs = db
    .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?')
    .all(userId);

  if (subs.length === 0) {
    return { sent: 0, failed: 0, total: 0 };
  }

  const body = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          body,
          { TTL: 300 }
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
        }
      }
    })
  );

  return { sent, failed, total: subs.length };
}

/**
 * Sends an Order Ready push notification to the order's student.
 */
async function notifyOrderReady(order) {
  if (!order || !order.student_id) return { sent: 0, failed: 0, total: 0 };
  return sendPushToUser(order.student_id, {
    type: 'ORDER_READY',
    title: 'Order Ready for Pickup! 🍽️',
    body: `Token ${order.order_number} is hot and ready at DSATM CANTEEN.`,
    orderId: order.id,
    orderNumber: order.order_number,
    url: '/?tab=my-orders',
  });
}

module.exports = {
  getPublicVapidKey,
  saveSubscription,
  removeSubscription,
  countUserSubscriptions,
  sendPushToUser,
  notifyOrderReady,
  resetCachedVapidForTests: () => {
    cachedVapidKeys = null;
    configuredSubject = null;
  },
};
