const express = require('express');
const { getDb } = require('../db/connection');

const router = express.Router();

/**
 * GET /api/health
 * Confirms server liveness, SQLite connectivity, and basic table counts.
 */
router.get('/health', (req, res, next) => {
  try {
    const db = getDb();
    const dbCheck = db.prepare('SELECT 1 AS ok').get();
    const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    const menuCount = db.prepare('SELECT COUNT(*) AS count FROM menu_items WHERE is_active = 1').get().count;
    const orderCount = db.prepare('SELECT COUNT(*) AS count FROM orders').get().count;

    res.json({
      status: 'ok',
      service: 'smart-canteen-mvp',
      database: dbCheck && dbCheck.ok === 1 ? 'connected' : 'error',
      counts: {
        users: userCount,
        activeMenuItems: menuCount,
        orders: orderCount,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
