const express = require('express');
const { getDb } = require('../db/connection');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

function roundMoney(value) {
  return Math.round(Number(value) * 100) / 100;
}

/**
 * Validates and normalizes menu item fields for create/update.
 */
function parseMenuItemInput(body, { partial = false } = {}) {
  const errors = [];
  const data = {};

  if (!partial || body.name !== undefined) {
    const name = String(body.name || '').trim();
    if (name.length < 2 || name.length > 80) {
      errors.push('Item name must be 2-80 characters');
    } else {
      data.name = name;
    }
  }

  if (!partial || body.description !== undefined) {
    const description = String(body.description || '').trim();
    if (description.length > 300) {
      errors.push('Description cannot exceed 300 characters');
    } else {
      data.description = description;
    }
  }

  if (!partial || body.category !== undefined) {
    const category = String(body.category || '').trim();
    if (category.length < 2 || category.length > 40) {
      errors.push('Category must be 2-40 characters');
    } else {
      data.category = category;
    }
  }

  if (!partial || body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0 || price > 10000) {
      errors.push('Price must be a valid number between 0 and 10000');
    } else {
      data.price = roundMoney(price);
    }
  }

  if (!partial || body.stock_qty !== undefined) {
    const stock = Number(body.stock_qty);
    if (!Number.isInteger(stock) || stock < 0 || stock > 10000) {
      errors.push('Stock quantity must be an integer between 0 and 10000');
    } else {
      data.stock_qty = stock;
    }
  }

  if (!partial || body.image_url !== undefined) {
    const imageUrl = String(body.image_url || '').trim();
    if (imageUrl.length > 255) {
      errors.push('Image URL cannot exceed 255 characters');
    } else {
      data.image_url = imageUrl;
    }
  }

  if (body.is_veg !== undefined) {
    data.is_veg = body.is_veg ? 1 : 0;
  } else if (!partial) {
    data.is_veg = 1;
  }

  if (body.is_available !== undefined) {
    data.is_available = body.is_available ? 1 : 0;
  } else if (!partial) {
    data.is_available = data.stock_qty > 0 ? 1 : 0;
  }

  if (body.is_active !== undefined) {
    data.is_active = body.is_active ? 1 : 0;
  } else if (!partial) {
    data.is_active = 1;
  }

  // Keep availability consistent if stock is explicitly zero
  if (data.stock_qty === 0 && data.is_available === 1) {
    data.is_available = 0;
  }

  return { errors, data };
}

/**
 * GET /api/menu
 * Public menu browsing for students (active items only, with aggregated ratings).
 */
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const category = String(req.query.category || '').trim();
    const search = String(req.query.search || '').trim();
    const availableOnly = req.query.availableOnly === 'true';
    const vegOnly = req.query.vegOnly === 'true';
    const sort = String(req.query.sort || '').trim();

    const where = ['m.is_active = 1'];
    const params = [];

    if (category && category !== 'All') {
      where.push('m.category = ?');
      params.push(category);
    }
    if (search) {
      where.push('(m.name LIKE ? OR m.description LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (availableOnly) {
      where.push('m.is_available = 1 AND m.stock_qty > 0');
    }
    if (vegOnly) {
      where.push('m.is_veg = 1');
    }

    let orderBy = 'm.category ASC, m.name ASC';
    if (sort === 'price_asc') orderBy = 'm.price ASC, m.name ASC';
    else if (sort === 'price_desc') orderBy = 'm.price DESC, m.name ASC';
    else if (sort === 'rating_desc') orderBy = 'avg_rating DESC, rating_count DESC, m.name ASC';

    const items = db
      .prepare(
        `SELECT
           m.id, m.name, m.description, m.category, m.price, m.image_url,
           m.stock_qty, m.is_veg, m.is_available, m.is_active, m.created_at, m.updated_at,
           ROUND(COALESCE(AVG(f.rating), 0), 1) AS avg_rating,
           COUNT(f.id) AS rating_count
         FROM menu_items m
         LEFT JOIN feedback f ON f.menu_item_id = m.id
         WHERE ${where.join(' AND ')}
         GROUP BY m.id
         ORDER BY ${orderBy}`
      )
      .all(...params);

    const categories = db
      .prepare(
        `SELECT DISTINCT category
         FROM menu_items
         WHERE is_active = 1
         ORDER BY category ASC`
      )
      .all()
      .map((row) => row.category);

    return res.json({ items, categories });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/menu/manage
 * Full menu view for STAFF and ADMIN (includes inactive and sold-out items).
 */
router.get('/manage', authenticate, requireRole('STAFF', 'ADMIN'), (req, res, next) => {
  try {
    const db = getDb();
    const items = db
      .prepare(
        `SELECT
           m.id, m.name, m.description, m.category, m.price, m.image_url,
           m.stock_qty, m.is_veg, m.is_available, m.is_active, m.created_at, m.updated_at,
           ROUND(COALESCE(AVG(f.rating), 0), 1) AS avg_rating,
           COUNT(f.id) AS rating_count
         FROM menu_items m
         LEFT JOIN feedback f ON f.menu_item_id = m.id
         GROUP BY m.id
         ORDER BY m.is_active DESC, m.category ASC, m.name ASC`
      )
      .all();

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/menu
 * ADMIN only: create a new menu item.
 */
router.post('/', authenticate, requireRole('ADMIN'), (req, res, next) => {
  try {
    const { errors, data } = parseMenuItemInput(req.body || {}, { partial: false });
    if (errors.length > 0) {
      return res.status(400).json({ error: errors[0] });
    }

    const db = getDb();
    const existing = db.prepare('SELECT id FROM menu_items WHERE LOWER(name) = LOWER(?)').get(data.name);
    if (existing) {
      return res.status(409).json({ error: 'A menu item with that name already exists' });
    }

    const result = db
      .prepare(
        `INSERT INTO menu_items
           (name, description, category, price, image_url, stock_qty, is_veg, is_available, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        data.name,
        data.description,
        data.category,
        data.price,
        data.image_url,
        data.stock_qty,
        data.is_veg,
        data.is_available,
        data.is_active
      );

    const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(result.lastInsertRowid);
    return res.status(201).json({ item });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/menu/:id
 * ADMIN only: update menu item fields.
 */
router.patch('/:id', authenticate, requireRole('ADMIN'), (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid menu item id' });
    }

    const db = getDb();
    const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    const { errors, data } = parseMenuItemInput(req.body || {}, { partial: true });
    if (errors.length > 0) {
      return res.status(400).json({ error: errors[0] });
    }

    if (data.name && data.name.toLowerCase() !== existing.name.toLowerCase()) {
      const dup = db
        .prepare('SELECT id FROM menu_items WHERE LOWER(name) = LOWER(?) AND id != ?')
        .get(data.name, id);
      if (dup) {
        return res.status(409).json({ error: 'Another menu item already uses that name' });
      }
    }

    const merged = {
      name: data.name ?? existing.name,
      description: data.description ?? existing.description,
      category: data.category ?? existing.category,
      price: data.price ?? existing.price,
      image_url: data.image_url ?? existing.image_url,
      stock_qty: data.stock_qty ?? existing.stock_qty,
      is_veg: data.is_veg ?? existing.is_veg,
      is_available: data.is_available ?? existing.is_available,
      is_active: data.is_active ?? existing.is_active,
    };

    if (merged.stock_qty === 0) {
      merged.is_available = 0;
    }

    db.prepare(
      `UPDATE menu_items
       SET name = ?, description = ?, category = ?, price = ?, image_url = ?,
           stock_qty = ?, is_veg = ?, is_available = ?, is_active = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      merged.name,
      merged.description,
      merged.category,
      merged.price,
      merged.image_url,
      merged.stock_qty,
      merged.is_veg,
      merged.is_available,
      merged.is_active,
      id
    );

    const updated = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
    return res.json({ item: updated });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/menu/:id/stock
 * STAFF or ADMIN: update daily stock quantity or toggle availability.
 */
router.patch('/:id/stock', authenticate, requireRole('STAFF', 'ADMIN'), (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid menu item id' });
    }

    const db = getDb();
    const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    let nextStock = existing.stock_qty;
    let nextAvailable = existing.is_available;

    if (req.body.stock_qty !== undefined) {
      const parsedStock = Number(req.body.stock_qty);
      if (!Number.isInteger(parsedStock) || parsedStock < 0 || parsedStock > 10000) {
        return res.status(400).json({ error: 'Stock quantity must be an integer between 0 and 10000' });
      }
      nextStock = parsedStock;
      if (nextStock === 0) {
        nextAvailable = 0;
      } else if (req.body.is_available === undefined && existing.stock_qty === 0) {
        nextAvailable = 1;
      }
    }

    if (req.body.is_available !== undefined) {
      nextAvailable = req.body.is_available ? 1 : 0;
      if (nextAvailable === 1 && nextStock === 0) {
        return res.status(400).json({ error: 'Cannot mark item available when stock quantity is 0' });
      }
    }

    db.prepare(
      `UPDATE menu_items
       SET stock_qty = ?, is_available = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStock, nextAvailable, id);

    const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
    return res.json({ item });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/menu/:id
 * ADMIN only: soft-deletes a menu item so historical orders remain valid.
 */
router.delete('/:id', authenticate, requireRole('ADMIN'), (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid menu item id' });
    }

    const db = getDb();
    const existing = db.prepare('SELECT id FROM menu_items WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    db.prepare(
      `UPDATE menu_items
       SET is_active = 0, is_available = 0, updated_at = datetime('now')
       WHERE id = ?`
    ).run(id);

    return res.json({ message: 'Menu item archived', id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
