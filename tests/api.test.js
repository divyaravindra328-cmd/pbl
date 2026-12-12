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
process.env.ADMIN_ID = 'TESTADMIN';
process.env.ADMIN_PASSWORD = 'AdminPass@123';
process.env.ADMIN_NAME = 'Test Canteen Admin';
process.env.ADMIN_PHONE = '9990000001';

const { runSeed } = require('../src/db/seed');
const { getDb, closeDb } = require('../src/db/connection');
const { resetAllRateLimits } = require('../src/middleware/loginRateLimit');
const { createApp } = require('../src/server');

let server;
let baseUrl;
let adminToken;
let staffToken;
let staffUserId;
let student1Token;
let student2Token;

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
  const app = createApp(); // Also runs ensureInitialAdmin()
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  // Sign in bootstrapped admin on /api/auth/staff-login
  const adminRes = await api('/api/auth/staff-login', {
    method: 'POST',
    body: { identifier: 'TESTADMIN', password: 'AdminPass@123' },
  });
  assert.equal(adminRes.status, 200);
  adminToken = adminRes.data.token;

  // Admin creates one staff account
  const staffCreate = await api('/api/admin/users', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Kitchen Staff One',
      phone: '9990000002',
      usn: 'STAFF01',
      password: 'StaffPass@123',
      role: 'STAFF',
    },
  });
  assert.equal(staffCreate.status, 201);
  staffUserId = staffCreate.data.user.id;

  const staffRes = await api('/api/auth/staff-login', {
    method: 'POST',
    body: { identifier: 'STAFF01', password: 'StaffPass@123' },
  });
  assert.equal(staffRes.status, 200);
  staffToken = staffRes.data.token;

  // Register two students via public sign-up
  const s1 = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Student One',
      phone: '9990000003',
      usn: '1DS23CS001',
      password: 'StudentPass@1',
    },
  });
  assert.equal(s1.status, 201);
  student1Token = s1.data.token;

  const s2 = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Student Two',
      phone: '9990000004',
      usn: '1DS23CS002',
      password: 'StudentPass@2',
    },
  });
  assert.equal(s2.status, 201);
  student2Token = s2.data.token;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Health check, /staff-login isolation, and safe 404 never leak internals', async () => {
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.database, 'connected');
  // Seeded menu items (12) + bootstrapped admin (1) + 1 staff + 2 students = 4 users
  assert.equal(health.data.counts.users, 4);
  assert.equal(health.data.counts.activeMenuItems, 12);

  // Public index page does not link to /staff-login or expose demo credentials
  const indexRes = await fetch(`${baseUrl}/`);
  assert.equal(indexRes.status, 200);
  const indexHtml = await indexRes.text();
  assert.equal(indexHtml.includes('/staff-login'), false);
  assert.equal(indexHtml.includes('data-demo-id'), false);

  // /staff-login page is served
  const staffPageRes = await fetch(`${baseUrl}/staff-login`);
  assert.equal(staffPageRes.status, 200);

  const missing = await api('/api/nonexistent');
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error, 'Route not found');
  assert.equal(missing.data.stack, undefined);
});

test('Auth: role=ADMIN in sign-up still creates STUDENT, portal role isolation returns generic 401', async () => {
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Escalation Attempt',
      phone: '9111111111',
      usn: '1DS23CS099',
      password: 'Password123',
      role: 'ADMIN',
    },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.user.role, 'STUDENT');
  assert.equal(reg.data.user.password_hash, undefined);
  assert.ok(reg.data.token);

  // Wrong password gives generic error
  const badLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '1DS23CS099', password: 'WrongPassword' },
  });
  assert.equal(badLogin.status, 401);
  assert.equal(badLogin.data.error, 'Invalid credentials');

  // Staff/Admin cannot sign in on student /api/auth/login (same generic error)
  const staffOnStudentPortal = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'STAFF01', password: 'StaffPass@123' },
  });
  assert.equal(staffOnStudentPortal.status, 401);
  assert.equal(staffOnStudentPortal.data.error, 'Invalid credentials');

  // Student cannot sign in on /api/auth/staff-login (same generic error)
  const studentOnStaffPortal = await api('/api/auth/staff-login', {
    method: 'POST',
    body: { identifier: '1DS23CS099', password: 'Password123' },
  });
  assert.equal(studentOnStaffPortal.status, 401);
  assert.equal(studentOnStaffPortal.data.error, 'Invalid credentials');

  resetAllRateLimits();
});

test('Role enforcement: no token gets 401, student gets 403 on admin/staff routes, staff blocked from admin routes', async () => {
  // No token -> 401 on protected routes
  assert.equal((await api('/api/orders/queue')).status, 401);
  assert.equal((await api('/api/menu/manage')).status, 401);
  assert.equal((await api('/api/admin/summary')).status, 401);
  assert.equal((await api('/api/admin/users')).status, 401);

  // Student -> 403 on staff and admin routes
  assert.equal((await api('/api/orders/queue', { token: student1Token })).status, 403);
  assert.equal((await api('/api/menu/manage', { token: student1Token })).status, 403);
  assert.equal((await api('/api/feedback', { token: student1Token })).status, 403);
  assert.equal((await api('/api/admin/summary', { token: student1Token })).status, 403);
  assert.equal((await api('/api/admin/users', { token: student1Token })).status, 403);
  assert.equal(
    (await api('/api/menu', {
      method: 'POST',
      token: student1Token,
      body: { name: 'Hack Dish', category: 'Snacks', price: 1, stock_qty: 10 },
    })).status,
    403
  );

  // Staff -> 403 on admin-only routes (cannot create accounts or view analytics)
  assert.equal((await api('/api/admin/summary', { token: staffToken })).status, 403);
  assert.equal((await api('/api/admin/users', { token: staffToken })).status, 403);
  assert.equal(
    (await api('/api/admin/users', {
      method: 'POST',
      token: staffToken,
      body: { name: 'Bad', phone: '9990000099', password: 'Password1', role: 'STAFF' },
    })).status,
    403
  );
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

test('Deactivated staff cannot sign in, existing token stops working, reactivate & password reset work', async () => {
  // Deactivate staff
  const deactivateRes = await api(`/api/admin/users/${staffUserId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { is_active: false },
  });
  assert.equal(deactivateRes.status, 200);
  assert.equal(deactivateRes.data.user.is_active, 0);

  // Existing staff token is immediately rejected (401)
  const existingTokenCheck = await api('/api/orders/queue', { token: staffToken });
  assert.equal(existingTokenCheck.status, 401);

  // Deactivated staff cannot sign in (generic 401)
  const loginWhileDisabled = await api('/api/auth/staff-login', {
    method: 'POST',
    body: { identifier: 'STAFF01', password: 'StaffPass@123' },
  });
  assert.equal(loginWhileDisabled.status, 401);
  assert.equal(loginWhileDisabled.data.error, 'Invalid credentials');

  // Reactivate staff and reset password
  const reactivateRes = await api(`/api/admin/users/${staffUserId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { is_active: true },
  });
  assert.equal(reactivateRes.status, 200);
  assert.equal(reactivateRes.data.user.is_active, 1);

  const resetRes = await api(`/api/admin/users/${staffUserId}/reset-password`, {
    method: 'POST',
    token: adminToken,
    body: { newPassword: 'StaffNewPass@123' },
  });
  assert.equal(resetRes.status, 200);

  resetAllRateLimits();

  // Sign in with new password succeeds
  const relogin = await api('/api/auth/staff-login', {
    method: 'POST',
    body: { identifier: 'STAFF01', password: 'StaffNewPass@123' },
  });
  assert.equal(relogin.status, 200);
  staffToken = relogin.data.token;
});

test('Login rate limiting locks out after 5 failed attempts', async () => {
  resetAllRateLimits();
  for (let i = 0; i < 5; i += 1) {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: { identifier: '1DS23CS001', password: 'WrongPassword!' },
    });
    assert.equal(res.status, 401);
  }

  // 6th attempt is locked out with 429
  const locked = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '1DS23CS001', password: 'StudentPass@1' },
  });
  assert.equal(locked.status, 429);
  resetAllRateLimits();
});

test('Checkout calculates prices from DB, enforces transaction rollback, and deducts stock', async () => {
  const menu = await api('/api/menu');
  const dosa = menu.data.items.find((i) => i.name === 'Masala Dosa');
  const coffee = menu.data.items.find((i) => i.name === 'Filter Coffee');
  assert.ok(dosa && coffee);

  const initialDosaStock = dosa.stock_qty;
  const initialCoffeeStock = coffee.stock_qty;

  // Set coffee stock to 5 and request 6 to trigger DB stock rollback
  await api(`/api/menu/${coffee.id}/stock`, {
    method: 'PATCH',
    token: staffToken,
    body: { stock_qty: 5 },
  });

  const stockConflict = await api('/api/orders', {
    method: 'POST',
    token: student1Token,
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
    token: staffToken,
    body: { stock_qty: initialCoffeeStock },
  });

  const validOrder = await api('/api/orders', {
    method: 'POST',
    token: student1Token,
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
  const menu = await api('/api/menu');
  const samosa = menu.data.items.find((i) => i.name.includes('Samosa'));
  const beforeStock = samosa.stock_qty;

  // Order 1: placed and cancelled by student 1 -> stock restored
  const o1 = await api('/api/orders', {
    method: 'POST',
    token: student1Token,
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
    token: student2Token,
  });
  assert.equal(crossCancel.status, 403);

  // Student 1 cancels own PLACED order
  const cancelRes = await api(`/api/orders/${o1.data.order.id}/cancel`, {
    method: 'POST',
    token: student1Token,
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
    token: student1Token,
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
    token: staffToken,
    body: { status: 'READY' },
  });
  assert.equal(badJump.status, 400);

  // Cannot submit feedback before COMPLETED
  const earlyFeedback = await api('/api/feedback', {
    method: 'POST',
    token: student1Token,
    body: { orderItemId, rating: 5, comment: 'Too early' },
  });
  assert.equal(earlyFeedback.status, 400);

  // Valid lifecycle: PLACED -> PREPARING -> READY -> COMPLETED
  assert.equal(
    (await api(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: staffToken,
      body: { status: 'PREPARING' },
    })).status,
    200
  );

  // Student cannot cancel once PREPARING
  assert.equal(
    (await api(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      token: student1Token,
    })).status,
    403
  );

  assert.equal(
    (await api(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: staffToken,
      body: { status: 'READY' },
    })).status,
    200
  );
  assert.equal(
    (await api(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: staffToken,
      body: { status: 'COMPLETED' },
    })).status,
    200
  );

  // Invalid jump after COMPLETED
  assert.equal(
    (await api(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: staffToken,
      body: { status: 'PREPARING' },
    })).status,
    400
  );

  // Submit feedback once (succeeds) and twice (409 conflict)
  const fb1 = await api('/api/feedback', {
    method: 'POST',
    token: student1Token,
    body: { orderItemId, rating: 5, comment: 'Crispy and hot!' },
  });
  assert.equal(fb1.status, 201);

  const fbDup = await api('/api/feedback', {
    method: 'POST',
    token: student1Token,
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
  // Public queue omits student PII and includes estimated wait time
  const pubQueue = await api('/api/orders/public-queue');
  assert.equal(pubQueue.status, 200);
  assert.ok(Array.isArray(pubQueue.data.queue));
  assert.ok(pubQueue.data.summary);
  if (pubQueue.data.queue.length > 0) {
    assert.equal(pubQueue.data.queue[0].student_phone, undefined);
    assert.equal(pubQueue.data.queue[0].student_id, undefined);
  }

  // Menu category, search, vegOnly, and sort filters
  const filtered = await api('/api/menu?category=Beverages&search=Chai&availableOnly=true&vegOnly=true&sort=price_asc');
  assert.equal(filtered.status, 200);
  assert.equal(filtered.data.items.length, 1);
  assert.equal(filtered.data.items[0].name, 'Masala Chai');
  assert.equal(filtered.data.items[0].is_veg, 1);

  const sortedByPrice = await api('/api/menu?sort=price_asc');
  assert.equal(sortedByPrice.status, 200);
  assert.ok(sortedByPrice.data.items[0].price <= sortedByPrice.data.items[sortedByPrice.data.items.length - 1].price);

  // Admin creates, updates, and archives (soft-deletes) a menu item
  const created = await api('/api/menu', {
    method: 'POST',
    token: adminToken,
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
    token: adminToken,
    body: { price: 45 },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.item.price, 45);

  const archived = await api(`/api/menu/${newId}`, {
    method: 'DELETE',
    token: adminToken,
  });
  assert.equal(archived.status, 200);

  const publicAfterArchive = await api('/api/menu');
  assert.equal(
    publicAfterArchive.data.items.some((i) => i.id === newId),
    false
  );

  // Admin CSV export blocked for student, succeeds for admin
  assert.equal(
    (await api('/api/admin/export-orders', { token: student2Token })).status,
    403
  );
  const csvRes = await fetch(`${baseUrl}/api/admin/export-orders`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type'), /text\/csv/);
  const csvText = await csvRes.text();
  assert.match(csvText, /Order Number/);

  // Password change requires valid currentPassword, revokes old token, and works with new password
  const badChange = await api('/api/auth/change-password', {
    method: 'POST',
    token: student2Token,
    body: { currentPassword: 'Wrong', newPassword: 'NewPassword@2' },
  });
  assert.equal(badChange.status, 401);

  const goodChange = await api('/api/auth/change-password', {
    method: 'POST',
    token: student2Token,
    body: { currentPassword: 'StudentPass@2', newPassword: 'NewPassword@2' },
  });
  assert.equal(goodChange.status, 200);
  assert.ok(goodChange.data.token);

  // Old token is revoked after password change
  assert.equal((await api('/api/auth/me', { token: student2Token })).status, 401);

  const relogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '1DS23CS002', password: 'NewPassword@2' },
  });
  assert.equal(relogin.status, 200);
});

test('Web push VAPID key, student subscription lifecycle, and READY transition', async () => {
  const keyRes = await api('/api/notifications/vapid-public-key');
  assert.equal(keyRes.status, 200);
  assert.ok(typeof keyRes.data.publicKey === 'string' && keyRes.data.publicKey.length > 20);

  // Unauthenticated and non-student role checks
  assert.equal((await api('/api/notifications/status')).status, 401);
  assert.equal(
    (
      await api('/api/notifications/subscribe', {
        method: 'POST',
        token: staffToken,
        body: {
          endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/test-staff',
          keys: { p256dh: 'testp256dh', auth: 'testauth' },
        },
      })
    ).status,
    403
  );

  // Invalid subscription returns 400
  const invalidSub = await api('/api/notifications/subscribe', {
    method: 'POST',
    token: student1Token,
    body: { endpoint: 'ftp://invalid-endpoint', keys: {} },
  });
  assert.equal(invalidSub.status, 400);

  // Valid student subscription succeeds
  const endpoint = 'https://fcm.googleapis.com/fcm/send/fake-student-endpoint-123';
  const subRes = await api('/api/notifications/subscribe', {
    method: 'POST',
    token: student1Token,
    body: {
      endpoint,
      keys: { p256dh: 'fake-p256dh-key', auth: 'fake-auth-key' },
    },
  });
  assert.equal(subRes.status, 201);
  assert.equal(subRes.data.subscribed, true);
  assert.equal(subRes.data.deviceCount, 1);

  const statusRes = await api('/api/notifications/status', { token: student1Token });
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.data.subscribed, true);

  // Order transition to READY still succeeds cleanly even if push transport has a fake endpoint
  const menu = await api('/api/menu');
  const item = menu.data.items.find((i) => i.stock_qty > 0);
  const placed = await api('/api/orders', {
    method: 'POST',
    token: student1Token,
    body: {
      items: [{ menuItemId: item.id, quantity: 1 }],
      orderType: 'TAKEAWAY',
      paymentMode: 'UPI',
    },
  });
  assert.equal(placed.status, 201);

  const prep = await api(`/api/orders/${placed.data.order.id}/status`, {
    method: 'PATCH',
    token: staffToken,
    body: { status: 'PREPARING' },
  });
  assert.equal(prep.status, 200);

  const ready = await api(`/api/orders/${placed.data.order.id}/status`, {
    method: 'PATCH',
    token: staffToken,
    body: { status: 'READY' },
  });
  assert.equal(ready.status, 200);
  assert.equal(ready.data.order.status, 'READY');

  // Unsubscribe removes endpoint cleanly
  const unsub = await api('/api/notifications/unsubscribe', {
    method: 'POST',
    token: student1Token,
    body: { endpoint },
  });
  assert.equal(unsub.status, 200);
  assert.equal(unsub.data.removed, 1);

  const statusAfter = await api('/api/notifications/status', { token: student1Token });
  assert.equal(statusAfter.status, 200);
  assert.equal(statusAfter.data.subscribed, false);
});
