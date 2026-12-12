import { DomainError, ErrorCodes } from './errors.js';

// No 0/O or 1/I/L so references are easy to read out loud at the gate.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const LENGTH = 8;
const PATTERN = new RegExp(`^EVT-[${ALPHABET}]{${LENGTH}}$`);

/**
 * Generate a booking reference like "EVT-7K3M9QX2".
 * `randomInt(max)` is injected so tests can make it predictable;
 * production code passes crypto.randomInt from the outer layer.
 */
export function generateBookingReference(randomInt) {
  let code = '';
  for (let i = 0; i < LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return `EVT-${code}`;
}

export function isValidBookingReference(value) {
  return typeof value === 'string' && PATTERN.test(value);
}

/** Retry until the reference is not already taken. */
export function generateUniqueBookingReference(randomInt, isTaken, maxAttempts = 10) {
  for (let i = 0; i < maxAttempts; i++) {
    const ref = generateBookingReference(randomInt);
    if (!isTaken(ref)) return ref;
  }
  throw new DomainError(ErrorCodes.DUPLICATE, 'Could not generate a unique booking reference');
}
