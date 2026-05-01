# Expense Tracker

A minimal, production-quality personal finance tool — backend API + frontend UI.

![Stack](https://img.shields.io/badge/Node.js-Express-green) ![DB](https://img.shields.io/badge/SQLite-better--sqlite3-blue) ![Frontend](https://img.shields.io/badge/Vanilla-HTML%2FCSS%2FJS-orange)

## Quick Start

```bash
# Install backend dependencies
cd backend
npm install

# Start the server (serves both API and frontend)
npm start
# → http://localhost:3000

# Run tests
npm test
```

Open **http://localhost:3000** in your browser — the frontend is served automatically.

---

## Key Design Decisions

### Money as Integer Cents

All monetary values are stored as **integer cents** (paise) in the database (`amount_cents INTEGER`). This eliminates floating-point precision errors that occur with JavaScript's `Number` type (e.g., `0.1 + 0.2 ≠ 0.3`). Conversion to/from decimal happens only at the API boundary.

### Idempotent Expense Creation

The client generates a unique `idempotency_key` (UUID) per form fill and sends it with `POST /expenses`. The server stores this key with a `UNIQUE` constraint. On retries (double-click, page reload, network retry):

1. The server detects the duplicate key
2. Returns the originally created expense with `{ duplicate: true }`
3. No duplicate row is inserted

This makes the system safe under unreliable network conditions.

### SQLite with `better-sqlite3`

- **Why SQLite?** Zero configuration, ACID transactions, single-file persistence, perfect for a single-user personal tool
- **Why `better-sqlite3`?** Synchronous API avoids callback complexity, WAL mode for performance, prepared statements for safety
- **Trade-off:** Not suitable for multi-server deployment. For production scale, swap with PostgreSQL — the SQL is standard enough

### Validation at Both Layers

- **Client-side:** Instant feedback, prevents obviously bad submissions
- **Server-side:** `express-validator` enforces all rules (positive amounts, ≤2 decimal places, valid ISO dates, required fields). Never trust the client.

### Frontend: No Framework

The UI is simple enough (one form, one table, two dropdowns) that React/Vue would add complexity without proportional value. Vanilla JS keeps the codebase small and dependency-free on the frontend.

---

## API Reference

### `POST /expenses`

Create a new expense.

```json
{
  "amount": 250.50,
  "category": "Food",
  "description": "Lunch at cafe",
  "date": "2026-04-30",
  "idempotency_key": "550e8400-e29b-41d4-a716-446655440000"
}
```

**Response (201 Created):**
```json
{
  "expense": {
    "id": "...",
    "amount": "250.50",
    "category": "Food",
    "description": "Lunch at cafe",
    "date": "2026-04-30",
    "created_at": "2026-04-30T12:00:00.000Z"
  },
  "duplicate": false
}
```

### `GET /expenses`

List expenses with optional filtering and sorting.

| Param | Description | Example |
|---|---|---|
| `category` | Filter by category | `?category=Food` |
| `sort` | Sort order | `?sort=date_desc` (default) or `?sort=date_asc` |

**Response includes:** `expenses[]`, `total` (sum of visible expenses), `count`

### `GET /expenses/summary`

Per-category totals and counts.

---

## Trade-offs (Timebox)

| What I did | What I'd add with more time |
|---|---|
| SQLite (single file) | PostgreSQL for multi-user / deployment |
| In-process server | Separate API + static file hosting |
| Categories as free text | Category table with normalization |
| Basic CSS animations | Page transitions, skeleton loaders |
| Integration tests | E2E tests (Playwright), unit tests for utils |
| No authentication | JWT/session-based auth |
| No pagination | Cursor-based pagination for large datasets |
| No expense editing/deletion | Full CRUD with soft-delete |

## What I Intentionally Did Not Do

- **No ORM:** For 1 table with simple queries, raw SQL via prepared statements is clearer and safer than an ORM abstraction.
- **No TypeScript:** The codebase is small enough that JSDoc + runtime validation provides sufficient safety without a build step.
- **No framework on frontend:** The feature set doesn't justify the bundle size and complexity overhead.
- **No ENV file handling:** For a local tool, `PORT` env var is sufficient. A real deployment would use `dotenv` or platform-specific config.

---

## Project Structure

```
expense-tracker/
├── backend/
│   ├── package.json
│   ├── src/
│   │   ├── index.js              # Express app + server
│   │   ├── db.js                 # SQLite setup + schema
│   │   ├── routes/expenses.js    # API endpoints
│   │   ├── middleware/validation.js
│   │   └── utils/money.js        # Cents ↔ decimal helpers
│   └── tests/
│       └── expenses.test.js      # Integration tests
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── app.js
└── README.md
```
