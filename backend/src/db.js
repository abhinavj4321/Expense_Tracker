const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

let _db = null;
let _dbPath = null;

/**
 * Initialize and return a SQLite database connection (sql.js — pure JS/WASM).
 * Pass ":memory:" for in-memory databases (useful for tests).
 * Otherwise defaults to ./data/expenses.db with file persistence.
 */
async function createDatabase(dbPath) {
  const SQL = await initSqlJs();

  if (!dbPath || dbPath === ':memory:') {
    _db = new SQL.Database();
    _dbPath = null;
  } else {
    const dataDir = path.dirname(dbPath);
    fs.mkdirSync(dataDir, { recursive: true });

    if (fs.existsSync(dbPath)) {
      const fileBuffer = fs.readFileSync(dbPath);
      _db = new SQL.Database(fileBuffer);
    } else {
      _db = new SQL.Database();
    }
    _dbPath = dbPath;
  }

  // Create tables
  _db.run(`
    CREATE TABLE IF NOT EXISTS expenses (
      id              TEXT PRIMARY KEY,
      amount_cents    INTEGER NOT NULL CHECK(amount_cents > 0),
      category        TEXT    NOT NULL,
      description     TEXT    NOT NULL,
      date            TEXT    NOT NULL,
      created_at      TEXT    NOT NULL,
      idempotency_key TEXT    UNIQUE
    )
  `);
  _db.run(`CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses(category)`);
  _db.run(`CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date)`);

  persistToFile();

  return _db;
}

/**
 * Persist in-memory database to disk file (if file-backed).
 */
function persistToFile() {
  if (_db && _dbPath) {
    const data = _db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(_dbPath, buffer);
  }
}

/**
 * Get the current database instance.
 */
function getDb() {
  return _db;
}

/**
 * Get the persist function for use after writes.
 */
function getPersist() {
  return persistToFile;
}

module.exports = { createDatabase, persistToFile, getDb, getPersist };
