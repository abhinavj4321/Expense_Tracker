/**
 * Expense Tracker — Frontend Application
 *
 * Key design decisions:
 * - Idempotency key generated per form fill (crypto.randomUUID), regenerated on success.
 * - Submit button disabled during request to prevent double-clicks.
 * - All state fetched from server on page load + after mutations (source of truth = API).
 * - Client-side validation mirrors server rules for instant feedback.
 */

const API_BASE = window.location.origin;

// ─── DOM Elements ────────────────────────────────────────────────────
const form = document.getElementById('expense-form');
const submitBtn = document.getElementById('submit-btn');
const formToast = document.getElementById('form-toast');
const filterCategory = document.getElementById('filter-category');
const sortOrder = document.getElementById('sort-order');
const expenseTbody = document.getElementById('expense-tbody');
const totalAmountEl = document.getElementById('total-amount');
const totalCountEl = document.getElementById('total-count');
const listLoading = document.getElementById('list-loading');
const listError = document.getElementById('list-error');
const retryBtn = document.getElementById('retry-btn');
const tableWrapper = document.getElementById('table-wrapper');
const emptyState = document.getElementById('empty-state');
const summaryContent = document.getElementById('summary-content');

// ─── Idempotency Key ────────────────────────────────────────────────
let currentIdempotencyKey = generateIdempotencyKey();

function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback for older browsers
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ─── Initialize ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Set default date to today
  const dateInput = document.getElementById('expense-date');
  dateInput.value = new Date().toISOString().split('T')[0];

  // Load data
  fetchExpenses();
  fetchSummary();

  // Event listeners
  form.addEventListener('submit', handleSubmit);
  filterCategory.addEventListener('change', fetchExpenses);
  sortOrder.addEventListener('change', fetchExpenses);
  retryBtn.addEventListener('click', fetchExpenses);
});

// ─── Client-side Validation ─────────────────────────────────────────
function validateForm() {
  let valid = true;
  clearFieldErrors();

  const amount = parseFloat(document.getElementById('expense-amount').value);
  const category = document.getElementById('expense-category').value;
  const description = document.getElementById('expense-description').value.trim();
  const date = document.getElementById('expense-date').value;

  if (!amount || amount <= 0) {
    showFieldError('amount', 'Enter a positive amount');
    valid = false;
  } else {
    const parts = String(amount).split('.');
    if (parts[1] && parts[1].length > 2) {
      showFieldError('amount', 'Max 2 decimal places');
      valid = false;
    }
  }
  if (!category) {
    showFieldError('category', 'Select a category');
    valid = false;
  }
  if (!description) {
    showFieldError('description', 'Enter a description');
    valid = false;
  }
  if (!date) {
    showFieldError('date', 'Select a date');
    valid = false;
  }
  return valid;
}

function showFieldError(field, msg) {
  const el = document.getElementById('error-' + field);
  if (el) el.textContent = msg;
}

function clearFieldErrors() {
  document.querySelectorAll('.field-error').forEach((el) => (el.textContent = ''));
}

// ─── Form Submission ────────────────────────────────────────────────
async function handleSubmit(e) {
  e.preventDefault();

  if (!validateForm()) return;

  // Disable button immediately (prevent double-clicks)
  submitBtn.disabled = true;
  submitBtn.classList.add('loading');
  hideToast();

  const payload = {
    amount: parseFloat(document.getElementById('expense-amount').value),
    category: document.getElementById('expense-category').value,
    description: document.getElementById('expense-description').value.trim(),
    date: document.getElementById('expense-date').value,
    idempotency_key: currentIdempotencyKey,
  };

  try {
    const res = await fetch(`${API_BASE}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await res.json();

    if (!res.ok) {
      const msg = data.details
        ? data.details.map((d) => d.message).join(', ')
        : data.error || 'Something went wrong';
      showToast(msg, 'error');
      return;
    }

    if (data.duplicate) {
      showToast('Expense already recorded (duplicate prevented)', 'success');
    } else {
      showToast('Expense added successfully!', 'success');
    }

    // Reset form & generate new idempotency key
    form.reset();
    document.getElementById('expense-date').value = new Date().toISOString().split('T')[0];
    currentIdempotencyKey = generateIdempotencyKey();

    // Refresh data
    fetchExpenses();
    fetchSummary();
  } catch (err) {
    console.error('Submit error:', err);
    showToast('Network error. Please try again.', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.classList.remove('loading');
  }
}

// ─── Toast ──────────────────────────────────────────────────────────
function showToast(message, type) {
  formToast.textContent = message;
  formToast.className = `toast show ${type}`;
  setTimeout(hideToast, 4000);
}

function hideToast() {
  formToast.classList.remove('show');
}

// ─── Fetch Expenses ─────────────────────────────────────────────────
async function fetchExpenses() {
  showListLoading();

  const params = new URLSearchParams();
  const cat = filterCategory.value;
  const sort = sortOrder.value;
  if (cat) params.set('category', cat);
  if (sort) params.set('sort', sort);

  try {
    const res = await fetch(`${API_BASE}/expenses?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch');

    const data = await res.json();
    renderExpenses(data.expenses);
    renderTotal(data.total, data.count);
    showListContent();
  } catch (err) {
    console.error('Fetch error:', err);
    showListError();
  }
}

// ─── Render Expenses ────────────────────────────────────────────────
function renderExpenses(expenses) {
  expenseTbody.innerHTML = '';

  if (!expenses || expenses.length === 0) {
    emptyState.style.display = 'block';
    document.getElementById('expense-table').style.display = 'none';
    return;
  }

  emptyState.style.display = 'none';
  document.getElementById('expense-table').style.display = '';

  expenses.forEach((exp, i) => {
    const tr = document.createElement('tr');
    tr.style.animationDelay = `${i * 0.04}s`;
    tr.innerHTML = `
      <td>${formatDate(exp.date)}</td>
      <td><span class="category-badge">${getCategoryEmoji(exp.category)} ${escapeHtml(exp.category)}</span></td>
      <td>${escapeHtml(exp.description)}</td>
      <td class="col-amount">₹${formatMoney(exp.amount)}</td>
    `;
    expenseTbody.appendChild(tr);
  });
}

function renderTotal(total, count) {
  totalAmountEl.textContent = `₹${formatMoney(total)}`;
  totalCountEl.textContent = `${count} expense${count !== 1 ? 's' : ''}`;
}

// ─── List State Helpers ─────────────────────────────────────────────
function showListLoading() {
  listLoading.style.display = '';
  listError.style.display = 'none';
  tableWrapper.style.display = 'none';
}

function showListContent() {
  listLoading.style.display = 'none';
  listError.style.display = 'none';
  tableWrapper.style.display = '';
}

function showListError() {
  listLoading.style.display = 'none';
  listError.style.display = '';
  tableWrapper.style.display = 'none';
}

// ─── Fetch Summary ──────────────────────────────────────────────────
async function fetchSummary() {
  try {
    const res = await fetch(`${API_BASE}/expenses/summary`);
    if (!res.ok) throw new Error('Failed to fetch summary');
    const data = await res.json();
    renderSummary(data.summary, data.overall_total);
  } catch (err) {
    console.error('Summary error:', err);
    summaryContent.innerHTML = '<p class="empty-state">Failed to load summary</p>';
  }
}

function renderSummary(summary, overallTotal) {
  if (!summary || summary.length === 0) {
    summaryContent.innerHTML = '<p class="empty-state">No data yet</p>';
    return;
  }

  const maxCents = Math.max(...summary.map((s) => parseFloat(s.total)));

  summaryContent.innerHTML = summary
    .map((s) => {
      const pct = maxCents > 0 ? (parseFloat(s.total) / maxCents) * 100 : 0;
      return `
        <div class="summary-row">
          <div style="flex:1">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="summary-cat">${getCategoryEmoji(s.category)} ${escapeHtml(s.category)}</span>
              <span class="summary-val">₹${formatMoney(s.total)} <span style="color:var(--text-dim);font-weight:400;font-size:0.78rem;">(${s.count})</span></span>
            </div>
            <div class="summary-bar-track"><div class="summary-bar-fill" style="width:${pct}%"></div></div>
          </div>
        </div>
      `;
    })
    .join('');
}

// ─── Utility Functions ──────────────────────────────────────────────
function formatDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatMoney(val) {
  const num = parseFloat(val);
  return num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function getCategoryEmoji(cat) {
  const map = {
    Food: '🍕', Transport: '🚗', Shopping: '🛍️',
    Entertainment: '🎬', Bills: '📄', Health: '💊',
    Education: '📚', Rent: '🏠', Other: '📦',
  };
  return map[cat] || '📌';
}
