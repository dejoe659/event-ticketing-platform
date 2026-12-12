import { validationError } from './errors.js';

export function requireNonEmptyString(value, field, { max = 200 } = {}) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw validationError(`${field} is required`, { field });
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw validationError(`${field} must be at most ${max} characters`, { field });
  }
  return trimmed;
}

export function requirePositiveInteger(value, field) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw validationError(`${field} must be a positive whole number`, { field });
  }
  return value;
}

/** Accepts a Date or ISO string, returns a valid Date. */
export function requireDate(value, field) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (value === undefined || value === null || Number.isNaN(date.getTime())) {
    throw validationError(`${field} must be a valid date`, { field });
  }
  return date;
}
