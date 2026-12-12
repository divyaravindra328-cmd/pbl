const express = require('express');
const { getDb } = require('../db/connection');
const { authenticate, requireRole } = require('../middleware/auth');
const { notifyOrderReady } = require('../services/pushService');
const {
  ORDER_STATUSES,
  PAYMENT_MODES,
  PAYMENT_STATUSES,
  ORDER_TYPES,
  canTransitionStatus,
  canRoleTransition,
} = require('../utils/orderStateMachine');

const router = express.Router();

function roundMoney(value) {
  return Math.round(Number(value) * 100) / 100;
}

/**
 * Creates a clean HTTP error object without leaking stack details to clients.
 */
function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Attaches order_items (with feedback status) and order_status_history to order rows.
 */
function enrichOrders(db, orders) {
  if (!orders || orders.length === 0) {
    return [];
  }

  const orderIds = orders.map((o) => o.id);
  const placeholders = orderIds.map(() => '?').join(', ');

  const itemRows = db
    .prepare(
      `SELECT
         oi.id, oi.order_id, oi.menu_item_id, oi.item_name,
         oi.unit_price, oi.quantity, oi.line_total,
         f.id AS feedback_id, f.rating AS feedback_rating, f.comment AS feedback_comment
       FROM order_items oi
       LEFT JOIN feedback f ON f.order_item_id = oi.id
       WHERE oi.order_id IN (${placeholders})
       ORDER BY oi.id ASC`
    )
    .all(...orderIds);

  const historyRows = db
    .prepare(
      `SELECT
         h.id, h.order_id, h.from_status, h.to_status, h.changed_by,
         h.note, h.created_at,
         u.name AS changed_by_name, u.role AS changed_by_role
       FROM order_status_history h
       JOIN users u ON u.id = h.changed_by
       WHERE h.order_id IN (${placeholders})
       ORDER BY h.id ASC`
    )
    .all(...orderIds);

  const itemsByOrder = new Map();
  for (const row of itemRows) {
    const list = itemsByOrder.get(row.order_id) || [];
    list.push({
      id: row.id,
      menu_item_id: row.menu_item_id,
      item_name: row.item_name,
      unit_price: row.unit_price,
      quantity: row.quantity,
      line_total: row.line_total,
      feedback: row.feedback_id
        ? {
            id: row.feedback_id,
            rating: row.feedback_rating,
            comment: row.feedback_comment,
          }
        : null,
    });
    itemsByOrder.set(row.order_id, list);
  }

  const historyByOrder = new Map();
  for (const row of historyRows) {
    const list = historyByOrder.get(row.order_id) || [];
    list.push({
      id: row.id,
      from_status: row.from_status,
      to_status: row.to_status,
      changed_by: row.changed_by,
      changed_by_name: row.changed_by_name,
      changed_by_role: row.changed_by_role,
      note: row.note,
      created_at: row.created_at,
    });
    historyByOrder.set(row.order_id, list);
  }

  return orders.map((order) => ({
    ...order,
    items: itemsByOrder.get(order.id) || [],
    status_history: historyByOrder.get(order.id) || [],
  }));
}

/**
 * Shared transactional helper for order status transitions and stock restoration on cancellation.
 */
function transitionOrderStatus(db, { orderId, targetStatus, actor, note = '' }) {
  const runTransition = db.transaction(() => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) {
      throw createHttpError(404, 'Order not found');
    }

    if (!ORDER_STATUSES.includes(targetStatus)) {
      throw createHttpError(400, 'Invalid target order status');
    }

    if (!canTransitionStatus(order.status, targetStatus)) {
      throw createHttpError(
        400,
        `Invalid status transition from ${order.status} to ${targetStatus}`
      );
    }

    const isOwner = order.student_id === actor.id;
    if (!canRoleTransition(actor.role, order.status, targetStatus, isOwner)) {
      throw createHttpError(403, 'You are not allowed to perform this status transition');
    }

    if (targetStatus === 'CANCELLED') {
      db.prepare(
        `UPDATE orders
         SET status = 'CANCELLED', cancelled_at = datetime('now')
         WHERE id = ?`
      ).run(orderId);

      // Restore deducted stock when an order is cancelled
      const items = db
        .prepare('SELECT menu_item_id, quantity FROM order_items WHERE order_id = ?')
        .all(orderId);

      const restoreStockStmt = db.prepare(
        `UPDATE menu_items
         SET stock_qty = stock_qty + ?,
             is_available = CASE WHEN is_active = 1 THEN 1 ELSE is_available END,
             updated_at = datetime('now')
         WHERE id = ?`
      );

      for (const item of items) {
        restoreStockStmt.run(item.quantity, item.menu_item_id);
      }
    } else {
      db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(targetStatus, orderId);
    }

    db.prepare(
      `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note)
       VALUES (?, ?, ?, ?, ?)`
    ).run(orderId, order.status, targetStatus, actor.id, String(note || '').slice(0, 200));

    return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  });

  return runTransition();
}

/**
 * GET /api/orders/public-queue
 * Lightweight queue display board (order tokens + status + wait estimate, no student PII).
 */
router.get('/public-queue', (req, res, next) => {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT id, order_number, status, order_type, pickup_time, created_at
         FROM orders
         WHERE status IN ('PLACED', 'PREPARING', 'READY')
         ORDER BY
           CASE status
             WHEN 'READY' THEN 1
             WHEN 'PREPARING' THEN 2
             ELSE 3
           END ASC,
           id ASC`
      )
      .all();

    const activePrepIds = rows
      .filter((r) => r.status === 'PLACED' || r.status === 'PREPARING')
      .sort((a, b) => a.id - b.id)
      .map((r) => r.id);

    const queue = rows.map((row) => {
      let estimatedWaitMins = 0;
      if (row.status === 'PLACED' || row.status === 'PREPARING') {
        const ahead = activePrepIds.indexOf(row.id);
        estimatedWaitMins = Math.max(2, (ahead >= 0 ? ahead : 0) * 4 + (row.status === 'PLACED' ? 4 : 2));
      }
      return {
        order_number: row.order_number,
        status: row.status,
        order_type: row.order_type,
        pickup_time: row.pickup_time,
        created_at: row.created_at,
        estimated_wait_mins: estimatedWaitMins,
      };
    });

    return res.json({
      queue,
      summary: {
        readyCount: rows.filter((r) => r.status === 'READY').length,
        preparingCount: rows.filter((r) => r.status === 'PREPARING').length,
        placedCount: rows.filter((r) => r.status === 'PLACED').length,
        estimatedNewOrderWaitMins: Math.max(4, activePrepIds.length * 4 + 2),
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/orders
 * STUDENT only: validates items and runs atomic checkout transaction
 * (order + order_items + stock deduction + initial status history).
 * All prices and totals are calculated strictly from the DB.
 */
router.post('/', authenticate, requireRole('STUDENT'), (req, res, next) => {
  try {
    const rawItems = req.body?.items;
    const paymentMode = String(req.body?.paymentMode || '').trim().toUpperCase();
    const orderType = String(req.body?.orderType || 'DINE_IN').trim().toUpperCase();
    const rawPickupTime = req.body?.pickupTime !== undefined && req.body?.pickupTime !== null
      ? String(req.body.pickupTime).trim()
      : '';

    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return res.status(400).json({ error: 'Order must contain at least one item' });
    }
    if (rawItems.length > 30) {
      return res.status(400).json({ error: 'Too many line items in a single order' });
    }
    if (!PAYMENT_MODES.includes(paymentMode)) {
      return res.status(400).json({ error: 'Payment mode must be UPI or COUNTER' });
    }
    if (!ORDER_TYPES.includes(orderType)) {
      return res.status(400).json({ error: 'Order type must be DINE_IN, TAKEAWAY, or PRE_ORDER' });
    }
    if (orderType === 'PRE_ORDER' && !rawPickupTime) {
      return res.status(400).json({ error: 'Pickup time is required for pre-orders' });
    }
    if (rawPickupTime.length > 40) {
      return res.status(400).json({ error: 'Pickup time is too long' });
    }

    // Merge duplicate menuItemIds and validate quantities up front
    const mergedQuantities = new Map();
    for (const entry of rawItems) {
      const menuItemId = Number(entry?.menuItemId);
      const quantity = Number(entry?.quantity);

      if (!Number.isInteger(menuItemId) || menuItemId <= 0) {
        return res.status(400).json({ error: 'Invalid menuItemId in items' });
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
        return res.status(400).json({ error: 'Item quantity must be an integer between 1 and 20' });
      }

      const combinedQty = (mergedQuantities.get(menuItemId) || 0) + quantity;
      if (combinedQty > 20) {
        return res.status(400).json({ error: 'Total quantity per item cannot exceed 20' });
      }
      mergedQuantities.set(menuItemId, combinedQty);
    }

    const db = getDb();
    const checkoutTx = db.transaction(() => {
      const getItemStmt = db.prepare(
        `SELECT id, name, price, stock_qty, is_available, is_active
         FROM menu_items
         WHERE id = ?`
      );
      const deductStockStmt = db.prepare(
        `UPDATE menu_items
         SET stock_qty = stock_qty - ?,
             is_available = CASE WHEN stock_qty - ? <= 0 THEN 0 ELSE is_available END,
             updated_at = datetime('now')
         WHERE id = ? AND is_active = 1 AND is_available = 1 AND stock_qty >= ?`
      );

      const resolvedLines = [];
      let subtotal = 0;

      for (const [menuItemId, quantity] of mergedQuantities.entries()) {
        const dbItem = getItemStmt.get(menuItemId);
        if (!dbItem || dbItem.is_active !== 1) {
          throw createHttpError(404, `Menu item #${menuItemId} is not available`);
        }
        if (dbItem.is_available !== 1 || dbItem.stock_qty < quantity) {
          throw createHttpError(
            409,
            `Insufficient stock for ${dbItem.name} (available: ${dbItem.stock_qty})`
          );
        }

        const stockResult = deductStockStmt.run(quantity, quantity, menuItemId, quantity);
        if (stockResult.changes !== 1) {
          throw createHttpError(409, `Insufficient stock for ${dbItem.name}`);
        }

        const unitPrice = roundMoney(dbItem.price);
        const lineTotal = roundMoney(unitPrice * quantity);
        subtotal = roundMoney(subtotal + lineTotal);

        resolvedLines.push({
          menu_item_id: dbItem.id,
          item_name: dbItem.name,
          unit_price: unitPrice,
          quantity,
          line_total: lineTotal,
        });
      }

      const nextSeq = db.prepare('SELECT COALESCE(MAX(id), 0) + 1001 AS num FROM orders').get().num;
      const orderNumber = `SC-${nextSeq}`;
      const pickupTime = orderType === 'PRE_ORDER' ? rawPickupTime : rawPickupTime || null;

      // Payment status starts PENDING (UPI is a label only; no payment gateway)
      const orderInsert = db
        .prepare(
          `INSERT INTO orders
             (order_number, student_id, status, subtotal, payment_mode, payment_status, order_type, pickup_time)
           VALUES (?, ?, 'PLACED', ?, ?, 'PENDING', ?, ?)`
        )
        .run(orderNumber, req.user.id, subtotal, paymentMode, orderType, pickupTime);

      const orderId = orderInsert.lastInsertRowid;

      const insertOrderItem = db.prepare(
        `INSERT INTO order_items
           (order_id, menu_item_id, item_name, unit_price, quantity, line_total)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const line of resolvedLines) {
        insertOrderItem.run(
          orderId,
          line.menu_item_id,
          line.item_name,
          line.unit_price,
          line.quantity,
          line.line_total
        );
      }

      db.prepare(
        `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note)
         VALUES (?, NULL, 'PLACED', ?, ?)`
      ).run(orderId, req.user.id, `Order placed (${orderType}, ${paymentMode})`);

      return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    });

    const createdOrder = checkoutTx();
    const [enriched] = enrichOrders(db, [createdOrder]);
    return res.status(201).json({ order: enriched });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/orders/my
 * STUDENT only: lists the signed-in student's own orders.
 */
router.get('/my', authenticate, requireRole('STUDENT'), (req, res, next) => {
  try {
    const db = getDb();
    const orders = db
      .prepare(
        `SELECT *
         FROM orders
         WHERE student_id = ?
         ORDER BY id DESC`
      )
      .all(req.user.id);

    const activePrepIds = db
      .prepare(
        `SELECT id
         FROM orders
         WHERE status IN ('PLACED', 'PREPARING')
         ORDER BY id ASC`
      )
      .all()
      .map((r) => r.id);

    const enriched = enrichOrders(db, orders).map((order) => {
      let estimatedWaitMins = 0;
      if (order.status === 'PLACED' || order.status === 'PREPARING') {
        const ahead = activePrepIds.indexOf(order.id);
        estimatedWaitMins = Math.max(2, (ahead >= 0 ? ahead : 0) * 4 + (order.status === 'PLACED' ? 4 : 2));
      }
      return {
        ...order,
        estimated_wait_mins: estimatedWaitMins,
      };
    });

    return res.json({ orders: enriched });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/orders/queue
 * STAFF or ADMIN: kitchen queue and order history management view.
 */
router.get('/queue', authenticate, requireRole('STAFF', 'ADMIN'), (req, res, next) => {
  try {
    const db = getDb();
    const statusFilter = String(req.query.status || 'ACTIVE').trim().toUpperCase();

    let whereClause = '';
    const params = [];

    if (statusFilter === 'ACTIVE') {
      whereClause = `WHERE o.status IN ('PLACED', 'PREPARING', 'READY')`;
    } else if (ORDER_STATUSES.includes(statusFilter)) {
      whereClause = 'WHERE o.status = ?';
      params.push(statusFilter);
    }

    const orders = db
      .prepare(
        `SELECT
           o.*,
           u.name AS student_name,
           u.usn AS student_usn,
           u.phone AS student_phone
         FROM orders o
         JOIN users u ON u.id = o.student_id
         ${whereClause}
         ORDER BY
           CASE
             WHEN o.status IN ('PLACED', 'PREPARING', 'READY') THEN 0
             ELSE 1
           END ASC,
           CASE
             WHEN o.status IN ('PLACED', 'PREPARING', 'READY') THEN o.id
             ELSE -o.id
           END ASC`
      )
      .all(...params);

    return res.json({ orders: enrichOrders(db, orders) });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/orders/:id
 * Authenticated: STUDENT can view only their own order; STAFF/ADMIN can view any.
 */
router.get('/:id', authenticate, (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order id' });
    }

    const db = getDb();
    const order = db
      .prepare(
        `SELECT o.*, u.name AS student_name, u.usn AS student_usn
         FROM orders o
         JOIN users u ON u.id = o.student_id
         WHERE o.id = ?`
      )
      .get(orderId);

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (req.user.role === 'STUDENT' && order.student_id !== req.user.id) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    const [enriched] = enrichOrders(db, [order]);
    return res.json({ order: enriched });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/orders/:id/status
 * STAFF or ADMIN: advances order along allowed status transitions.
 */
router.patch('/:id/status', authenticate, requireRole('STAFF', 'ADMIN'), (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order id' });
    }

    const targetStatus = String(req.body?.status || '').trim().toUpperCase();
    const note = String(req.body?.note || '').trim();

    if (!ORDER_STATUSES.includes(targetStatus)) {
      return res.status(400).json({ error: 'Invalid order status' });
    }

    const db = getDb();
    const updatedOrder = transitionOrderStatus(db, {
      orderId,
      targetStatus,
      actor: req.user,
      note: note || `Status updated to ${targetStatus}`,
    });

    const [enriched] = enrichOrders(db, [updatedOrder]);
    if (targetStatus === 'READY') {
      // Fire-and-forget mobile/browser Web Push without blocking API response
      notifyOrderReady(enriched).catch(() => {});
    }
    return res.json({ order: enriched });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/orders/:id/cancel
 * STUDENT can cancel their own PLACED order; STAFF/ADMIN can cancel PLACED or PREPARING orders.
 */
router.post('/:id/cancel', authenticate, (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order id' });
    }

    const note = String(req.body?.note || '').trim();
    const db = getDb();
    const updatedOrder = transitionOrderStatus(db, {
      orderId,
      targetStatus: 'CANCELLED',
      actor: req.user,
      note: note || `Cancelled by ${req.user.role}`,
    });

    const [enriched] = enrichOrders(db, [updatedOrder]);
    return res.json({ order: enriched });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/orders/:id/payment
 * STAFF or ADMIN: records counter/UPI-label payment collection status.
 */
router.patch('/:id/payment', authenticate, requireRole('STAFF', 'ADMIN'), (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order id' });
    }

    const paymentStatus = String(req.body?.paymentStatus || '').trim().toUpperCase();
    if (!PAYMENT_STATUSES.includes(paymentStatus)) {
      return res.status(400).json({ error: 'Invalid payment status' });
    }

    const db = getDb();
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.status === 'CANCELLED' && paymentStatus === 'PAID') {
      return res.status(400).json({ error: 'Cannot mark a cancelled order as PAID' });
    }

    db.prepare('UPDATE orders SET payment_status = ? WHERE id = ?').run(paymentStatus, orderId);
    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    const [enriched] = enrichOrders(db, [updated]);
    return res.json({ order: enriched });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
