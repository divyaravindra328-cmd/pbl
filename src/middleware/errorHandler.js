/**
 * 404 handler for unknown API routes.
 */
function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Route not found' });
}

/**
 * Centralized Express error handler.
 * Never exposes passwords, JWT tokens, or stack traces to clients.
 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const statusCode = Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 600
    ? err.statusCode
    : 500;

  // Log only safe error metadata on the server
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${statusCode}: ${err.message}`);

  // For 5xx errors, always send a generic message so internal details never leak
  const message = statusCode >= 500 ? 'Internal server error' : err.message || 'Request failed';
  return res.status(statusCode).json({ error: message });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
