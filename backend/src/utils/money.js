/**
 * Money utility — stores money as integer cents/paise to avoid
 * floating-point precision issues.
 *
 * All internal storage uses cents. Conversion happens only at the
 * API boundary (input parsing and output formatting).
 */

/**
 * Convert a decimal amount (number or string) to integer cents.
 * e.g. "123.45" → 12345, 10 → 1000
 *
 * Rounds to nearest cent to handle floating-point drift like 19.99 * 100 = 1998.9999…
 */
function toCents(amount) {
  if (typeof amount === 'string') {
    amount = parseFloat(amount);
  }
  if (typeof amount !== 'number' || !isFinite(amount)) {
    throw new Error(`Invalid amount: ${amount}`);
  }
  return Math.round(amount * 100);
}

/**
 * Convert integer cents to a decimal string with exactly 2 decimal places.
 * e.g. 12345 → "123.45", 1000 → "10.00"
 */
function toDecimal(cents) {
  if (typeof cents !== 'number' || !Number.isInteger(cents)) {
    throw new Error(`Invalid cents value: ${cents}`);
  }
  return (cents / 100).toFixed(2);
}

module.exports = { toCents, toDecimal };
