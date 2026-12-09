const path = require('path');
const express = require('express');
const { PORT, NODE_ENV } = require('./config/env');
const { getDb, closeDb } = require('./db/connection');
const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const menuRoutes = require('./routes/menu');
const orderRoutes = require('./routes/orders');
const feedbackRoutes = require('./routes/feedback');
const adminRoutes = require('./routes/admin');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();

  // Parse JSON request bodies with a sensible payload limit
  app.use(express.json({ limit: '100kb' }));

  // Initialize SQLite connection and schema on startup
  getDb();

  // Serve mobile-first static frontend files
  app.use(express.static(path.resolve(__dirname, '../public')));

  // API routes
  app.use('/api', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/menu', menuRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/feedback', feedbackRoutes);
  app.use('/api/admin', adminRoutes);

  // API 404 and safe global error handler
  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

// Start HTTP server only when executed directly (allows importing `createApp` in tests)
if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`Smart Canteen MVP server running on http://localhost:${PORT} (${NODE_ENV})`);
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
