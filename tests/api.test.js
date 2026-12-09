const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Point tests at an isolated temporary SQLite database before loading app/db modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-canteen-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');
process.env.JWT_SECRET = 'test_secret_for_integration_suite';
process.env.BCRYPT_ROUNDS = '4';

const { runSeed } = require('../src/db/seed');
const { getDb, closeDb } = require('../src/db/connection');
const { createApp } = require('../src/server');

let server;
let baseUrl;

async function api(route, { method = 'GET', token = '', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.before(async () => {
  runSeed({ reset: true });
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Health check and safe 404 never leak internals', async () => {
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.database, 'connected');
  assert.equal(health.data.counts.users, 5);
  assert.equal(health.data.counts.activeMenuItems, 12);

  const missing = await api('/api/nonexistent');
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error, 'Route not found');
  assert.equal(missing.data.stack, undefined);
});

test('Auth: student registration locks role to STUDENT and login omits password_hash', async () => {
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Test Student',
      phone: '9111111111',
      usn: '1MS23CS099',
      password: 'Password123',
      role: 'ADMIN', // Attempt privilege escalation
    },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.user.role, 'STUDENT');
  assert.equal(reg.data.user.password_hash, undefined);
  assert.ok(reg.data.token);

  const badLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '1MS23CS099', password: 'WrongPassword' },
  });
  assert.equal(badLogin.status, 401);
});

test('Role enforcement across STUDENT, STAFF, ADMIN endpoints', async () => {
  const studentLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '1MS23CS001', password: 'Student@123' },
  });
  const staffLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'STAFF001', password: 'Staff@123' },
  });
  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'ADMIN001', password: 'Admin@123' },
  });

  const studentToken = studentLogin.data.token;
  const staffToken = staffLogin.data.token;
  const adminToken = adminLogin.data.token;

  // Unauthenticated access rejected
  assert.equal((await api('/api/orders/queue')).status, 401);

  // Student blocked from staff/admin routes
  assert.equal((await api('/api/orders/queue', { token: studentToken })).status, 403);
  assert.equal((await api('/api/admin/summary', { token: studentToken })).status, 403);
  assert.equal(
    (await api('/api/menu', {
      method: 'POST',
      token: studentToken,
      body: { name: 'Hack Dish', category: 'Snacks', price: 1, stock_qty: 10 },
    })).status,
    403
  );

  // Staff blocked from admin-only routes
  assert.equal((await api('/api/admin/summary', { token: staffToken })).status, 403);
  assert.equal(
    (await api('/api/menu', {
      method: 'POST',
      token: staffToken,
      body: { name: 'Staff Dish', category: 'Snacks', price: 10, stock_qty: 5 },
    })).status,
    403
  );

  // Admin can access analytics
  const summary = await api('/api/admin/summary', { token: adminToken });
  assert.equal(summary.status, 200);
  assert.ok(summary.data.revenue);
});

test('Checkout calculates prices from DB, enforces transaction rollback, and deducts stock', async () => {
  const student1 = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '1MS23CS001', password: 'Student@123' },
  });
  const token = student1.data.token;

  const menu = await api('/api/menu');
  const dosa = menu.data.items.find((i) => i.name === 'Masala Dosa');
  const coffee = menu.data.items.find((i) => i.name === 'Filter Coffee');
  assert.ok(dosa && coffee);

  const initialDosaStock = dosa.stock_qty;
  const initialCoffeeStock = coffee.stock_qty;

  // Failed transaction: second item exceeds stock (200 > 50, and max qty guard/stock guard)
  const failedCheckout = await api('/api/orders', {
    method: 'POST',
    token,
    body: {
      items: [
        { menuItemId: dosa.id, quantity: 2 },
        { menuItemId: coffee.id, quantity: 99 },
      ],
      paymentMode: 'UPI',
      orderType: 'TAKEAWAY',
    },
  });
  assert.equal(failedCheckout.status, 400);

  // Also test DB-level stock insufficiency rollback (request 2 dosa + 19 coffee after setting coffee stock to 5)
  const staffLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'STAFF001', password: 'Staff@123' },
  });
  await api(`/api/menu/${coffee.id}/stock`, {
    method: 'PATCH',
    token: staffLogin.data.token,
    body: { stock_qty: 5 },
  });

  const stockConflict = await api('/api/orders', {
    method: 'POST',
    token,
    body: {
      items: [
        { menuItemId: dosa.id, quantity: 2 },
        { menuItemId: coffee.id, quantity: 6 },
      ],
      paymentMode: 'UPI',
      orderType: 'TAKEAWAY',
    },
  });
  assert.equal(stockConflict.status, 409);

  // Verify dosa stock was NOT deducted because transaction rolled back
  const db = getDb();
  const dosaAfterFail = db.prepare('SELECT stock_qty FROM menu_items WHERE id = ?').get(dosa.id);
  assert.equal(dosaAfterFail.stock_qty, initialDosaStock);

  // Restore coffee stock and place a valid order with tampered client price/status fields
  await api(`/api/menu/${coffee.id}/stock`, {
    method: 'PATCH',
    token: staffLogin.data.token,
    body: { stock_qty: initialCoffeeStock },
  });

  const validOrder = await api('/api/orders', {
    method: 'POST',
    token,
    body: {
      items: [
        { menuItemId: dosa.id, quantity: 2, price: 0.01, unit_price: 0.01 },
        { menuItemId: coffee.id, quantity: 1, price: 0.01 },
      ],
      subtotal: 0.02,
      status: 'COMPLETED',
      payment_status: 'PAID',
      paymentMode: 'UPI',
      orderType: 'PRE_ORDER',
      pickupTime: '1:00 PM',
    },
  });

  assert.equal(validOrder.status, 201);
  const expectedSubtotal = dosa.price * 2 + coffee.price * 1;
  assert.equal(validOrder.data.order.subtotal, expectedSubtotal);
  assert.equal(validOrder.data.order.status, 'PLACED');
  assert.equal(validOrder.data.order.payment_status, 'PENDING');
  assert.equal(validOrder.data.order.order_type, 'PRE_ORDER');
  assert.equal(validOrder.data.order.pickup_time, '1:00 PM');
  assert.equal(validOrder.data.order.status_history.length, 1);

  const dosaAfterSuccess = db.prepare('SELECT stock_qty FROM menu_items WHERE id = ?').get(dosa.id);
  assert.equal(dosaAfterSuccess.stock_qty, initialDosaStock - 2);
});

test('Status state machine rejects invalid jumps, cancellation restores stock, and feedback is unique per order item', async () => {
  const student1 = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '1MS23CS001', password: 'Student@123' },
  });
  const student2 = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '1MS23CS002', password: 'Student@123' },
  });
  const staff = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'STAFF001', password: 'Staff@123' },
  });

  const menu = await api('/api/menu');
  const samosa = menu.data.items.find((i) => i.name.includes('Samosa'));
  const beforeStock = samosa.stock_qty;

  // Order 1: placed and cancelled by student 1 -> stock restored
  const o1 = await api('/api/orders', {
    method: 'POST',
    token: student1.data.token,
    body: {
      items: [{ menuItemId: samosa.id, quantity: 3 }],
      paymentMode: 'COUNTER',
      orderType: 'DINE_IN',
    },
  });
  assert.equal(o1.status, 201);

  // Student 2 cannot cancel Student 1's order
  const crossCancel = await api(`/api/orders/${o1.data.order.id}/cancel`, {
    method: 'POST',
    token: student2.data.token,
  });
  assert.equal(crossCancel.status, 403);

  // Student 1 cancels own PLACED order
  const cancelRes = await api(`/api/orders/${o1.data.order.id}/cancel`, {
    method: 'POST',
    token: student1.data.token,
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.order.status, 'CANCELLED');

  const db = getDb();
  assert.equal(
    db.prepare('SELECT stock_qty FROM menu_items WHERE id = ?').get(samosa.id).stock_qty,
    beforeStock
  );

  // Order 2: test invalid status jump + full lifecycle + feedback uniqueness
  const o2 = await api('/api/orders', {
    method: 'POST',
    token: student1.data.token,
    body: {
      items: [{ menuItemId: samosa.id, quantity: 1 }],
      paymentMode: 'UPI',
      orderType: 'TAKEAWAY',
    },
  });
  const orderId = o2.data.order.id;
  const orderItemId = o2.data.order.items[0].id;

  // Invalid jump PLACED -> READY
  const badJump = await api(`/api/orders/${orderId}/status`, {
    method: 'PATCH',
    token: staff.data.token,
    body: { status: 'READY' },
  });
  assert.equal(badJump.status, 400);

  // Cannot submit feedback before COMPLETED
  const earlyFeedback = await api('/api/feedback', {
    method: 'POST',
    token: student1.data.token,
    body: { orderItemId, rating: 5, comment: 'Too early' },
  });
  assert.equal(earlyFeedback.status, 400);

  // Valid lifecycle: PLACED -> PREPARING -> READY -> COMPLETED
  assert.equal(
    (await api(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: staff.data.token,
      body: { status: 'PREPARING' },
    })).status,
    200
  );

  // Student cannot cancel once PREPARING
  assert.equal(
    (await api(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      token: student1.data.token,
    })).status,
    403
  );

  assert.equal(
    (await api(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: staff.data.token,
      body: { status: 'READY' },
    })).status,
    200
  );
  assert.equal(
    (await api(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: staff.data.token,
      body: { status: 'COMPLETED' },
    })).status,
    200
  );

  // Invalid jump after COMPLETED
  assert.equal(
    (await api(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: staff.data.token,
      body: { status: 'PREPARING' },
    })).status,
    400
  );

  // Submit feedback once (succeeds) and twice (409 conflict)
  const fb1 = await api('/api/feedback', {
    method: 'POST',
    token: student1.data.token,
    body: { orderItemId, rating: 5, comment: 'Crispy and hot!' },
  });
  assert.equal(fb1.status, 201);

  const fbDup = await api('/api/feedback', {
    method: 'POST',
    token: student1.data.token,
    body: { orderItemId, rating: 4, comment: 'Duplicate attempt' },
  });
  assert.equal(fbDup.status, 409);

  // Dish review endpoint returns aggregated rating & review list
  const reviewsRes = await api(`/api/feedback/menu/${samosa.id}`);
  assert.equal(reviewsRes.status, 200);
  assert.equal(reviewsRes.data.stats.rating_count, 1);
  assert.equal(reviewsRes.data.stats.avg_rating, 5);
  assert.equal(reviewsRes.data.reviews[0].comment, 'Crispy and hot!');
});

test('Menu filtering, Admin CRUD, public-queue privacy, CSV export, and password change', async () => {
  const admin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'ADMIN001', password: 'Admin@123' },
  });
  const student = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '1MS23CS002', password: 'Student@123' },
  });

  // Public queue omits student PII and includes estimated wait time
  const pubQueue = await api('/api/orders/public-queue');
  assert.equal(pubQueue.status, 200);
  assert.ok(Array.isArray(pubQueue.data.queue));
  assert.ok(pubQueue.data.summary);
  if (pubQueue.data.queue.length > 0) {
    assert.equal(pubQueue.data.queue[0].student_phone, undefined);
    assert.equal(pubQueue.data.queue[0].student_id, undefined);
  }

  // Menu category & search filter
  const filtered = await api('/api/menu?category=Beverages&search=Chai&availableOnly=true');
  assert.equal(filtered.status, 200);
  assert.equal(filtered.data.items.length, 1);
  assert.equal(filtered.data.items[0].name, 'Masala Chai');

  // Admin creates, updates, and archives (soft-deletes) a menu item
  const created = await api('/api/menu', {
    method: 'POST',
    token: admin.data.token,
    body: {
      name: 'Mango Lassi',
      category: 'Beverages',
      price: 40,
      stock_qty: 10,
      description: 'Chilled sweet mango yogurt drink',
    },
  });
  assert.equal(created.status, 201);
  const newId = created.data.item.id;

  const updated = await api(`/api/menu/${newId}`, {
    method: 'PATCH',
    token: admin.data.token,
    body: { price: 45 },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.item.price, 45);

  const archived = await api(`/api/menu/${newId}`, {
    method: 'DELETE',
    token: admin.data.token,
  });
  assert.equal(archived.status, 200);

  const publicAfterArchive = await api('/api/menu');
  assert.equal(
    publicAfterArchive.data.items.some((i) => i.id === newId),
    false
  );

  // Admin CSV export blocked for student, succeeds for admin
  assert.equal(
    (await api('/api/admin/export-orders', { token: student.data.token })).status,
    403
  );
  const csvRes = await fetch(`${baseUrl}/api/admin/export-orders`, {
    headers: { Authorization: `Bearer ${admin.data.token}` },
  });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type'), /text\/csv/);
  const csvText = await csvRes.text();
  assert.match(csvText, /Order Number/);

  // Password change requires valid currentPassword and updates credentials
  const badChange = await api('/api/auth/change-password', {
    method: 'POST',
    token: student.data.token,
    body: { currentPassword: 'Wrong', newPassword: 'NewPassword@1' },
  });
  assert.equal(badChange.status, 401);

  const goodChange = await api('/api/auth/change-password', {
    method: 'POST',
    token: student.data.token,
    body: { currentPassword: 'Student@123', newPassword: 'NewPassword@1' },
  });
  assert.equal(goodChange.status, 200);

  const relogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '1MS23CS002', password: 'NewPassword@1' },
  });
  assert.equal(relogin.status, 200);
});
