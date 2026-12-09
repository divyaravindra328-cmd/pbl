const express = require('express');
const { getDb } = require('../db/connection');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

/**
 * POST /api/feedback
 * STUDENT only: submit rating (1..5) and optional comment for a completed order item.
 * Enforces unique feedback per order_item_id.
 */
router.post('/', authenticate, requireRole('STUDENT'), (req, res, next) => {
  try {
    const orderItemId = Number(req.body?.orderItemId);
    const rating = Number(req.body?.rating);
    const comment = String(req.body?.comment || '').trim();

    if (!Number.isInteger(orderItemId) || orderItemId <= 0) {
      return res.status(400).json({ error: 'Invalid orderItemId' });
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be an integer between 1 and 5' });
    }
    if (comment.length > 400) {
      return res.status(400).json({ error: 'Comment cannot exceed 400 characters' });
    }

    const db = getDb();
    const orderItem = db
      .prepare(
        `SELECT oi.id, oi.order_id, oi.menu_item_id, o.student_id, o.status
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE oi.id = ?`
      )
      .get(orderItemId);

    if (!orderItem) {
      return res.status(404).json({ error: 'Order item not found' });
    }
    if (orderItem.student_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only rate your own ordered items' });
    }
    if (orderItem.status !== 'COMPLETED') {
      return res.status(400).json({ error: 'Feedback can only be submitted after order completion' });
    }

    const existing = db
      .prepare('SELECT id FROM feedback WHERE order_item_id = ?')
      .get(orderItemId);
    if (existing) {
      return res.status(409).json({ error: 'Feedback already submitted for this order item' });
    }

    const result = db
      .prepare(
        `INSERT INTO feedback (order_id, order_item_id, student_id, menu_item_id, rating, comment)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        orderItem.order_id,
        orderItem.id,
        req.user.id,
        orderItem.menu_item_id,
        rating,
        comment
      );

    const feedback = db.prepare('SELECT * FROM feedback WHERE id = ?').get(result.lastInsertRowid);
    return res.status(201).json({ feedback });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/feedback
 * STAFF or ADMIN: view all feedback with item and order context.
 */
router.get('/', authenticate, requireRole('STAFF', 'ADMIN'), (req, res, next) => {
  try {
    const db = getDb();
    const entries = db
      .prepare(
        `SELECT
           f.id, f.order_id, f.order_item_id, f.rating, f.comment, f.created_at,
           o.order_number,
           m.name AS item_name, m.category,
           u.name AS student_name, u.usn AS student_usn
         FROM feedback f
         JOIN orders o ON o.id = f.order_id
         JOIN menu_items m ON m.id = f.menu_item_id
         JOIN users u ON u.id = f.student_id
         ORDER BY f.id DESC`
      )
      .all();

    return res.json({ feedback: entries });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/feedback/menu/:menuItemId
 * Public item review breakdown.
 */
router.get('/menu/:menuItemId', (req, res, next) => {
  try {
    const menuItemId = Number(req.params.menuItemId);
    if (!Number.isInteger(menuItemId) || menuItemId <= 0) {
      return res.status(400).json({ error: 'Invalid menuItemId' });
    }

    const db = getDb();
    const reviews = db
      .prepare(
        `SELECT f.id, f.rating, f.comment, f.created_at, u.name AS student_name
         FROM feedback f
         JOIN users u ON u.id = f.student_id
         WHERE f.menu_item_id = ?
         ORDER BY f.id DESC
         LIMIT 20`
      )
      .all(menuItemId);

    const stats = db
      .prepare(
        `SELECT
           ROUND(COALESCE(AVG(rating), 0), 1) AS avg_rating,
           COUNT(*) AS rating_count
         FROM feedback
         WHERE menu_item_id = ?`
      )
      .get(menuItemId);

    return res.json({ stats, reviews });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
