const request = require('supertest');
const express = require('express');
const cors = require('cors');
const { createDatabase } = require('../src/db');
const { createExpenseRouter } = require('../src/routes/expenses');

/** Helper: create a fresh app + in-memory DB for each test */
async function createTestApp() {
  const db = await createDatabase(':memory:');
  const persist = () => {}; // no-op for tests
  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use('/expenses', createExpenseRouter(db, persist));
  return { app, db };
}

describe('POST /expenses', () => {
  let app, db;

  beforeEach(async () => {
    ({ app, db } = await createTestApp());
  });

  afterEach(() => {
    db.close();
  });

  const validExpense = {
    amount: 250.50,
    category: 'Food',
    description: 'Lunch at cafe',
    date: '2026-04-30',
    idempotency_key: 'test-key-001',
  };

  test('creates a new expense and returns 201', async () => {
    const res = await request(app).post('/expenses').send(validExpense);

    expect(res.status).toBe(201);
    expect(res.body.duplicate).toBe(false);
    expect(res.body.expense).toMatchObject({
      amount: '250.50',
      category: 'Food',
      description: 'Lunch at cafe',
      date: '2026-04-30',
    });
    expect(res.body.expense.id).toBeDefined();
    expect(res.body.expense.created_at).toBeDefined();
  });

  test('returns same expense on duplicate idempotency key (idempotent retry)', async () => {
    const res1 = await request(app).post('/expenses').send(validExpense);
    const res2 = await request(app).post('/expenses').send(validExpense);

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(200);
    expect(res2.body.duplicate).toBe(true);
    expect(res2.body.expense.id).toBe(res1.body.expense.id);

    // Only one row in the database
    const result = db.exec('SELECT COUNT(*) as c FROM expenses');
    expect(result[0].values[0][0]).toBe(1);
  });

  test('rejects negative amount', async () => {
    const res = await request(app).post('/expenses').send({
      ...validExpense,
      amount: -10,
      idempotency_key: 'neg-key',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
  });

  test('rejects zero amount', async () => {
    const res = await request(app).post('/expenses').send({
      ...validExpense,
      amount: 0,
      idempotency_key: 'zero-key',
    });
    expect(res.status).toBe(400);
  });

  test('rejects missing fields', async () => {
    const res = await request(app).post('/expenses').send({});
    expect(res.status).toBe(400);
    expect(res.body.details.length).toBeGreaterThanOrEqual(4);
  });

  test('rejects amount with more than 2 decimal places', async () => {
    const res = await request(app).post('/expenses').send({
      ...validExpense,
      amount: 10.999,
      idempotency_key: 'precision-key',
    });
    expect(res.status).toBe(400);
  });

  test('handles money correctly — avoids floating-point errors', async () => {
    const res = await request(app).post('/expenses').send({
      ...validExpense,
      amount: 19.99,
      idempotency_key: 'float-key',
    });
    expect(res.status).toBe(201);
    expect(res.body.expense.amount).toBe('19.99');
  });
});

describe('GET /expenses', () => {
  let app, db;

  beforeEach(async () => {
    ({ app, db } = await createTestApp());

    const expenses = [
      { amount: 100, category: 'Food', description: 'Groceries', date: '2026-04-28', idempotency_key: 'seed-1' },
      { amount: 50.75, category: 'Transport', description: 'Uber ride', date: '2026-04-30', idempotency_key: 'seed-2' },
      { amount: 200, category: 'Food', description: 'Dinner', date: '2026-04-29', idempotency_key: 'seed-3' },
      { amount: 1500, category: 'Rent', description: 'Monthly rent', date: '2026-04-01', idempotency_key: 'seed-4' },
    ];

    for (const exp of expenses) {
      await request(app).post('/expenses').send(exp);
    }
  });

  afterEach(() => {
    db.close();
  });

  test('returns all expenses with total', async () => {
    const res = await request(app).get('/expenses');

    expect(res.status).toBe(200);
    expect(res.body.expenses).toHaveLength(4);
    expect(res.body.total).toBe('1850.75');
    expect(res.body.count).toBe(4);
  });

  test('filters by category', async () => {
    const res = await request(app).get('/expenses?category=Food');

    expect(res.status).toBe(200);
    expect(res.body.expenses).toHaveLength(2);
    expect(res.body.total).toBe('300.00');
    res.body.expenses.forEach((e) => {
      expect(e.category).toBe('Food');
    });
  });

  test('sorts by date descending by default', async () => {
    const res = await request(app).get('/expenses');

    const dates = res.body.expenses.map((e) => e.date);
    for (let i = 1; i < dates.length; i++) {
      expect(dates[i - 1] >= dates[i]).toBe(true);
    }
  });

  test('sorts by date ascending when requested', async () => {
    const res = await request(app).get('/expenses?sort=date_asc');

    const dates = res.body.expenses.map((e) => e.date);
    for (let i = 1; i < dates.length; i++) {
      expect(dates[i - 1] <= dates[i]).toBe(true);
    }
  });

  test('returns empty list for non-existent category', async () => {
    const res = await request(app).get('/expenses?category=Entertainment');

    expect(res.status).toBe(200);
    expect(res.body.expenses).toHaveLength(0);
    expect(res.body.total).toBe('0.00');
  });
});

describe('GET /expenses/summary', () => {
  let app, db;

  beforeEach(async () => {
    ({ app, db } = await createTestApp());

    const expenses = [
      { amount: 100, category: 'Food', description: 'Groceries', date: '2026-04-28', idempotency_key: 's-1' },
      { amount: 200, category: 'Food', description: 'Dinner', date: '2026-04-29', idempotency_key: 's-2' },
      { amount: 50, category: 'Transport', description: 'Bus', date: '2026-04-30', idempotency_key: 's-3' },
    ];

    for (const exp of expenses) {
      await request(app).post('/expenses').send(exp);
    }
  });

  afterEach(() => {
    db.close();
  });

  test('returns per-category totals', async () => {
    const res = await request(app).get('/expenses/summary');

    expect(res.status).toBe(200);
    expect(res.body.summary).toHaveLength(2);
    expect(res.body.overall_total).toBe('350.00');

    const food = res.body.summary.find((s) => s.category === 'Food');
    expect(food.total).toBe('300.00');
    expect(food.count).toBe(2);
  });
});
