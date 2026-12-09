const express = require('express');
const bcrypt = require('bcrypt');
const { getDb } = require('../db/connection');
const { BCRYPT_ROUNDS } = require('../config/env');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

// Every admin route requires ADMIN role
router.use(authenticate, requireRole('ADMIN'));

/**
 * GET /api/admin/summary
 * Canteen overview analytics: revenue, order breakdown, low stock alerts, top dishes, ratings.
 */
router.get('/summary', (req, res, next) => {
  try {
    const db = getDb();

    const revenueStats = db
      .prepare(
        `SELECT
           COUNT(*) AS total_orders,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN subtotal ELSE 0 END), 0) AS active_revenue,
           COALESCE(SUM(CASE WHEN payment_status = 'PAID' THEN subtotal ELSE 0 END), 0) AS collected_revenue,
           COUNT(CASE WHEN status IN ('PLACED', 'PREPARING', 'READY') THEN 1 END) AS open_queue_count
         FROM orders`
      )
      .get();

    const statusCounts = db
      .prepare(
        `SELECT status, COUNT(*) AS count
         FROM orders
         GROUP BY status`
      )
      .all();

    const topItems = db
      .prepare(
        `SELECT
           oi.menu_item_id,
           oi.item_name,
           SUM(oi.quantity) AS units_sold,
           ROUND(SUM(oi.line_total), 2) AS revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE o.status != 'CANCELLED'
         GROUP BY oi.menu_item_id, oi.item_name
         ORDER BY units_sold DESC
         LIMIT 5`
      )
      .all();

    const lowStockItems = db
      .prepare(
        `SELECT id, name, category, stock_qty, is_available
         FROM menu_items
         WHERE is_active = 1 AND stock_qty <= 5
         ORDER BY stock_qty ASC, name ASC`
      )
      .all();

    const feedbackStats = db
      .prepare(
        `SELECT
           COUNT(*) AS total_reviews,
           ROUND(COALESCE(AVG(rating), 0), 1) AS avg_rating
         FROM feedback`
      )
      .get();

    const userCounts = db
      .prepare(
        `SELECT role, COUNT(*) AS count
         FROM users
         GROUP BY role`
      )
      .all();

    return res.json({
      revenue: revenueStats,
      statusCounts,
      topItems,
      lowStockItems,
      feedback: feedbackStats,
      userCounts,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/admin/users
 * Lists users without exposing password hashes.
 */
router.get('/users', (req, res, next) => {
  try {
    const db = getDb();
    const users = db
      .prepare(
        `SELECT id, name, phone, usn, role, created_at
         FROM users
         ORDER BY role ASC, id ASC`
      )
      .all();

    return res.json({ users });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/admin/users
 * ADMIN only: create a STUDENT, STAFF, or ADMIN account.
 */
router.post('/users', (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const rawUsn = req.body?.usn ? String(req.body.usn).trim().toUpperCase() : null;
    const password = String(req.body?.password || '');
    const role = String(req.body?.role || '').trim().toUpperCase();

    if (!['STUDENT', 'STAFF', 'ADMIN'].includes(role)) {
      return res.status(400).json({ error: 'Role must be STUDENT, STAFF, or ADMIN' });
    }
    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ error: 'Name must be 2-80 characters' });
    }
    if (!/^\d{10}$/.test(phone)) {
      return res.status(400).json({ error: 'Phone number must be exactly 10 digits' });
    }
    if (rawUsn !== null && !/^[A-Z0-9]{4,20}$/.test(rawUsn)) {
      return res.status(400).json({ error: 'USN/ID must be 4-20 alphanumeric characters' });
    }
    if (role === 'STUDENT' && !rawUsn) {
      return res.status(400).json({ error: 'USN is required for STUDENT accounts' });
    }
    if (password.length < 6 || password.length > 72) {
      return res.status(400).json({ error: 'Password must be 6-72 characters' });
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM users WHERE phone = ? OR (? IS NOT NULL AND usn = ?)')
      .get(phone, rawUsn, rawUsn);

    if (existing) {
      return res.status(409).json({ error: 'Phone number or USN/ID already exists' });
    }

    const passwordHash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
    const result = db
      .prepare(
        `INSERT INTO users (name, phone, usn, password_hash, role)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(name, phone, rawUsn, passwordHash, role);

    const user = db
      .prepare('SELECT id, name, phone, usn, role, created_at FROM users WHERE id = ?')
      .get(result.lastInsertRowid);

    return res.status(201).json({ user });
  } catch (err) {
    return next(err);
  }
});

/**
 * Escapes a CSV cell and guards against spreadsheet formula injection.
 */
function csvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * GET /api/admin/export-orders
 * ADMIN only: exports all orders as a clean CSV report.
 */
router.get('/export-orders', (req, res, next) => {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT
           o.order_number, o.created_at, u.name AS student_name, u.usn AS student_usn,
           o.order_type, o.pickup_time, o.payment_mode, o.payment_status,
           o.status, o.subtotal
         FROM orders o
         JOIN users u ON u.id = o.student_id
         ORDER BY o.id DESC`
      )
      .all();

    const header = [
      'Order Number',
      'Created At',
      'Student Name',
      'USN',
      'Order Type',
      'Pickup Time',
      'Payment Mode',
      'Payment Status',
      'Order Status',
      'Subtotal (INR)',
    ];

    const lines = [header.map(csvCell).join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.order_number,
          r.created_at,
          r.student_name,
          r.student_usn || '',
          r.order_type,
          r.pickup_time || '',
          r.payment_mode,
          r.payment_status,
          r.status,
          r.subtotal,
        ]
          .map(csvCell)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="canteen-orders.csv"');
    return res.send(lines.join('\r\n'));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
