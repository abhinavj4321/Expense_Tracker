const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { toCents, toDecimal } = require('../utils/money');
const {
  createExpenseRules,
  listExpensesRules,
  handleValidationErrors,
} = require('../middleware/validation');

/**
 * Create an Express Router with expense endpoints.
 * Accepts a `db` (sql.js Database) and `persist` function.
 */
function createExpenseRouter(db, persist) {
  const router = express.Router();

  // ─── POST /expenses ────────────────────────────────────────────────
  router.post(
    '/',
    createExpenseRules,
    handleValidationErrors,
    (req, res) => {
      try {
        const { amount, category, description, date, idempotency_key } = req.body;

        // Check for existing expense with same idempotency key (retry safety)
        const existingRows = db.exec(
          'SELECT * FROM expenses WHERE idempotency_key = ?',
          [idempotency_key]
        );

        if (existingRows.length > 0 && existingRows[0].values.length > 0) {
          const existing = rowToObject(existingRows[0]);
          return res.status(200).json({
            expense: formatExpense(existing),
            duplicate: true,
          });
        }

        const expense = {
          id: uuidv4(),
          amount_cents: toCents(amount),
          category: category.trim(),
          description: description.trim(),
          date,
          created_at: new Date().toISOString(),
          idempotency_key,
        };

        db.run(
          `INSERT INTO expenses (id, amount_cents, category, description, date, created_at, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [expense.id, expense.amount_cents, expense.category, expense.description, expense.date, expense.created_at, expense.idempotency_key]
        );

        persist();

        return res.status(201).json({
          expense: formatExpense(expense),
          duplicate: false,
        });
      } catch (err) {
        // Handle UNIQUE constraint race condition
        if (err.message && err.message.includes('UNIQUE constraint failed')) {
          const existingRows = db.exec(
            'SELECT * FROM expenses WHERE idempotency_key = ?',
            [req.body.idempotency_key]
          );
          if (existingRows.length > 0 && existingRows[0].values.length > 0) {
            const existing = rowToObject(existingRows[0]);
            return res.status(200).json({
              expense: formatExpense(existing),
              duplicate: true,
            });
          }
        }
        console.error('Error creating expense:', err);
        return res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  // ─── GET /expenses ─────────────────────────────────────────────────
  router.get(
    '/',
    listExpensesRules,
    handleValidationErrors,
    (req, res) => {
      try {
        const { category, sort } = req.query;

        let sql = 'SELECT * FROM expenses';
        const params = [];
        const conditions = [];

        if (category) {
          conditions.push('category = ?');
          params.push(category);
        }

        if (conditions.length > 0) {
          sql += ' WHERE ' + conditions.join(' AND ');
        }

        if (sort === 'date_asc') {
          sql += ' ORDER BY date ASC, created_at ASC';
        } else {
          sql += ' ORDER BY date DESC, created_at DESC';
        }

        const result = db.exec(sql, params);

        let expenses = [];
        let totalCents = 0;

        if (result.length > 0) {
          const cols = result[0].columns;
          expenses = result[0].values.map((row) => {
            const obj = {};
            cols.forEach((col, i) => { obj[col] = row[i]; });
            return obj;
          });
          for (const exp of expenses) {
            totalCents += exp.amount_cents;
          }
        }

        return res.json({
          expenses: expenses.map(formatExpense),
          total: toDecimal(totalCents),
          count: expenses.length,
        });
      } catch (err) {
        console.error('Error listing expenses:', err);
        return res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  // ─── GET /expenses/summary ─────────────────────────────────────────
  router.get('/summary', (req, res) => {
    try {
      const result = db.exec(`
        SELECT category, SUM(amount_cents) as total_cents, COUNT(*) as count
        FROM expenses
        GROUP BY category
        ORDER BY total_cents DESC
      `);

      let summary = [];
      let overallCents = 0;

      if (result.length > 0) {
        const cols = result[0].columns;
        summary = result[0].values.map((row) => {
          const obj = {};
          cols.forEach((col, i) => { obj[col] = row[i]; });
          return obj;
        });
        for (const s of summary) {
          overallCents += s.total_cents;
        }
      }

      return res.json({
        summary: summary.map((s) => ({
          category: s.category,
          total: toDecimal(s.total_cents),
          count: s.count,
        })),
        overall_total: toDecimal(overallCents),
      });
    } catch (err) {
      console.error('Error getting summary:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}

/**
 * Convert a sql.js result set (first row) to a plain object.
 */
function rowToObject(resultSet) {
  const cols = resultSet.columns;
  const vals = resultSet.values[0];
  const obj = {};
  cols.forEach((col, i) => { obj[col] = vals[i]; });
  return obj;
}

/**
 * Format a database row into the API response shape.
 */
function formatExpense(row) {
  return {
    id: row.id,
    amount: toDecimal(row.amount_cents),
    category: row.category,
    description: row.description,
    date: row.date,
    created_at: row.created_at,
  };
}

module.exports = { createExpenseRouter };
