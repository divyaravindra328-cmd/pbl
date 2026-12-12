const path = require('path');
const express = require('express');
const { PORT, NODE_ENV } = require('./config/env');
const { getDb, closeDb } = require('./db/connection');
const { ensureInitialAdmin } = require('./db/bootstrapAdmin');
const { runSeed } = require('./db/seed');
const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const menuRoutes = require('./routes/menu');
const orderRoutes = require('./routes/orders');
const feedbackRoutes = require('./routes/feedback');
const adminRoutes = require('./routes/admin');
const notificationRoutes = require('./routes/notifications');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();

  // Parse JSON request bodies with a sensible payload limit
  app.use(express.json({ limit: '100kb' }));

  // Initialize SQLite connection, apply schema, and bootstrap initial ADMIN if needed
  getDb();
  ensureInitialAdmin();

  // Hidden staff/admin sign-in page (not linked from any public page)
  app.get('/staff-login', (req, res) => {
    res.sendFile(path.resolve(__dirname, '../public/staff-login.html'));
  });

  // Serve mobile-first static frontend files
  app.use(express.static(path.resolve(__dirname, '../public')));

  // API routes
  app.use('/api', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/menu', menuRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/feedback', feedbackRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/notifications', notificationRoutes);

  // API 404 and safe global error handler
  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

// Start HTTP server only when executed directly (allows importing `createApp` in tests)
if (require.main === module) {
  const db = getDb();
  const menuCount = db.prepare('SELECT COUNT(*) AS count FROM menu_items').get().count;
  if (menuCount === 0) {
    const seedRes = runSeed();
    console.log(`Auto-seeded menu items: ${seedRes.totalItems} items.`);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`DSATM CANTEEN server running on http://0.0.0.0:${PORT} (${NODE_ENV})`);
  });

  function shutdown(signal) {
    console.log(`Received ${signal}. Shutting down server...`);
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = { app, createApp };
