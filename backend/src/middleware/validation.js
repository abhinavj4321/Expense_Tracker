const { body, query, validationResult } = require('express-validator');

/**
 * Validation rules for POST /expenses
 */
const createExpenseRules = [
  body('amount')
    .exists({ checkFalsy: true }).withMessage('Amount is required')
    .isFloat({ gt: 0 }).withMessage('Amount must be a positive number')
    .custom((value) => {
      // Ensure at most 2 decimal places
      const parts = String(value).split('.');
      if (parts[1] && parts[1].length > 2) {
        throw new Error('Amount must have at most 2 decimal places');
      }
      return true;
    }),

  body('category')
    .trim()
    .notEmpty().withMessage('Category is required')
    .isString().withMessage('Category must be a string')
    .isLength({ max: 100 }).withMessage('Category must be at most 100 characters'),

  body('description')
    .trim()
    .notEmpty().withMessage('Description is required')
    .isString().withMessage('Description must be a string')
    .isLength({ max: 500 }).withMessage('Description must be at most 500 characters'),

  body('date')
    .notEmpty().withMessage('Date is required')
    .isISO8601({ strict: true }).withMessage('Date must be a valid ISO 8601 date (YYYY-MM-DD)'),

  body('idempotency_key')
    .notEmpty().withMessage('Idempotency key is required')
    .isString().withMessage('Idempotency key must be a string')
    .isLength({ max: 255 }).withMessage('Idempotency key must be at most 255 characters'),
];

/**
 * Validation rules for GET /expenses query params
 */
const listExpensesRules = [
  query('category')
    .optional()
    .trim()
    .isString().withMessage('Category must be a string'),

  query('sort')
    .optional()
    .isIn(['date_desc', 'date_asc']).withMessage('Sort must be "date_desc" or "date_asc"'),
];

/**
 * Middleware to check validation results and return 400 on errors.
 */
function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation failed',
      details: errors.array().map((e) => ({
        field: e.path,
        message: e.msg,
      })),
    });
  }
  next();
}

module.exports = { createExpenseRules, listExpensesRules, handleValidationErrors };
