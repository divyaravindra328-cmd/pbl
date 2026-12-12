const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  getPublicVapidKey,
  saveSubscription,
  removeSubscription,
  countUserSubscriptions,
  sendPushToUser,
} = require('../services/pushService');

const router = express.Router();

/**
 * GET /api/notifications/vapid-public-key
 * Returns the public VAPID key needed by browsers to register Web Push.
 */
router.get('/vapid-public-key', (req, res, next) => {
  try {
    return res.json({ publicKey: getPublicVapidKey() });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/notifications/status
 * Reports whether the current student has at least one registered push device.
 */
router.get('/status', authenticate, requireRole('STUDENT'), (req, res, next) => {
  try {
    const deviceCount = countUserSubscriptions(req.user.id);
    return res.json({ subscribed: deviceCount > 0, deviceCount });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/notifications/subscribe
 * Saves a PushSubscription for the signed-in student.
 */
router.post('/subscribe', authenticate, requireRole('STUDENT'), (req, res, next) => {
  try {
    saveSubscription(req.user.id, req.body?.subscription || req.body);
    const deviceCount = countUserSubscriptions(req.user.id);
    return res.status(201).json({ ok: true, subscribed: true, deviceCount });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/notifications/unsubscribe
 * Removes a PushSubscription endpoint (or all endpoints for the user).
 */
router.post('/unsubscribe', authenticate, (req, res, next) => {
  try {
    const removed = removeSubscription(req.user.id, req.body?.endpoint);
    return res.json({ ok: true, removed });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/notifications/test
 * Sends a test push notification to the signed-in student's subscribed devices.
 */
router.post('/test', authenticate, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const result = await sendPushToUser(req.user.id, {
      type: 'TEST',
      title: 'DSATM CANTEEN Alerts Active!',
      body: 'You will get a notification when your order is ready for pickup.',
      url: '/?tab=my-orders',
    });
    return res.json({ ok: true, result });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
