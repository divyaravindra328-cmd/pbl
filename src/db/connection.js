const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { DB_PATH } = require('../config/env');
const { syncMenuImageUrls } = require('./menuPhotos');

let dbInstance = null;

/**
 * Ensures older existing SQLite databases get new user security columns safely.
 */
function ensureUserColumns(db) {
  const columns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!columns.includes('is_active')) {
    db.exec('ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))');
  }
  if (!columns.includes('token_version')) {
    db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1');
  }

  const menuCols = db.prepare('PRAGMA table_info(menu_items)').all().map((c) => c.name);
  if (!menuCols.includes('is_veg')) {
    db.exec('ALTER TABLE menu_items ADD COLUMN is_veg INTEGER NOT NULL DEFAULT 1 CHECK (is_veg IN (0, 1))');
  }
}

/**
 * Ensures the parent directory for the SQLite file exists, opens the database,
 * enables WAL mode and foreign keys, and applies schema.sql.
 */
function getDb() {
  if (dbInstance) {
    return dbInstance;
  }

  const dbDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schemaSql);
  ensureUserColumns(db);
  syncMenuImageUrls(db);

  dbInstance = db;
  return dbInstance;
}

/**
 * Closes the cached database connection cleanly.
 */
function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

module.exports = {
  getDb,
  closeDb,
};
