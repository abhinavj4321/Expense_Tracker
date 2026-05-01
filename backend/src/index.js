const express = require('express');
const cors = require('cors');
const path = require('path');
const { createDatabase, persistToFile } = require('./db');
const { createExpenseRouter } = require('./routes/expenses');

const PORT = process.env.PORT || 3000;

async function startServer() {
  // Initialize database (async for sql.js WASM loading)
  const dbPath = path.join(__dirname, '..', 'data', 'expenses.db');
  const db = await createDatabase(dbPath);

  // Create Express app
  const app = express();

  // ─── Middleware ──────────────────────────────────────────────────
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Serve frontend static files
  app.use(express.static(path.join(__dirname, '..', '..', 'frontend')));

  // ─── Routes ─────────────────────────────────────────────────────
  app.use('/expenses', createExpenseRouter(db, persistToFile));

  // ─── Health Check ───────────────────────────────────────────────
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // ─── 404 Handler ────────────────────────────────────────────────
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // ─── Global Error Handler ───────────────────────────────────────
  app.use((err, _req, res, _next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  // ─── Start Server ──────────────────────────────────────────────
  app.listen(PORT, () => {
    console.log(`🚀 Expense Tracker API running on http://localhost:${PORT}`);
    console.log(`📂 Frontend served at http://localhost:${PORT}/`);
  });

  return { app, db };
}

// Start if run directly
if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { startServer };
