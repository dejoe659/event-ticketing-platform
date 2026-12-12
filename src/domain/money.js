import { validationError } from './errors.js';

/**
 * Money is always a whole number of minor units (kobo for NGN).
 * 1 naira = 100 kobo, so NGN 2,500.00 is stored as 250000.
 * Floats are rejected because 0.1 + 0.2 !== 0.3.
 */
export function assertMinorUnits(amount, field = 'amount') {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw validationError(`${field} must be a non-negative whole number of kobo`, { field });
  }
  return amount;
}

export function multiplyMinor(amount, quantity) {
  assertMinorUnits(amount);
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw validationError('quantity must be a non-negative whole number', { field: 'quantity' });
  }
  const total = amount * quantity;
  if (!Number.isSafeInteger(total)) throw validationError('amount is too large');
  return total;
}

/** For display only - never store the result. 250000 -> "NGN 2,500.00" */
export function formatNaira(kobo) {
  assertMinorUnits(kobo);
  const naira = Math.floor(kobo / 100);
  const rest = String(kobo % 100).padStart(2, '0');
  const grouped = String(naira).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `NGN ${grouped}.${rest}`;
}
