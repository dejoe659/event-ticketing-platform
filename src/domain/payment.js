import { DomainError, ErrorCodes, validationError } from './errors.js';
import { BookingStatus, isPaymentOverdue } from './booking.js';
import { requireNonEmptyString } from './validation.js';

/**
 * Simulated card payments. No real money moves and no payment provider is called.
 *
 * Test cards (only the number is needed; no expiry date or CVC):
 *   4242 4242 4242 4242  -> succeeds
 *   4000 0000 0000 0002  -> declined
 * Any other number that passes the Luhn check succeeds.
 *
 * Only the last 4 digits are ever kept. The full card number is never stored.
 */
export const PaymentStatus = Object.freeze({ SUCCEEDED: 'SUCCEEDED', DECLINED: 'DECLINED' });
export const TEST_CARDS = Object.freeze({ SUCCESS: '4242424242424242', DECLINE: '4000000000000002' });

/** The Luhn checksum that real card numbers pass; catches most typing mistakes. */
export function passesLuhn(digits) {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

export function normalizeCardNumber(value) {
  if (typeof value !== 'string') throw validationError('cardNumber is required', { field: 'cardNumber' });
  const digits = value.replace(/[\s-]/g, '');
  if (!/^\d{12,19}$/.test(digits) || !passesLuhn(digits)) {
    throw validationError('cardNumber is not a valid card number', { field: 'cardNumber' });
  }
  return digits;
}

/**
 * Decide the outcome of paying for a booking. Returns a payment record; the
 * caller confirms the booking only when status is SUCCEEDED.
 * The amount always comes from the booking, never from the client.
 * Free bookings (total 0) need no card.
 */
export function simulatePayment({ id, booking, cardNumber, now = new Date() }) {
  if (booking.status !== BookingStatus.PENDING_PAYMENT) {
    throw new DomainError(ErrorCodes.INVALID_STATE, `This booking is ${booking.status} and cannot be paid`, { reference: booking.reference });
  }
  if (isPaymentOverdue(booking, now)) {
    throw new DomainError(ErrorCodes.PAYMENT_EXPIRED, 'The payment window for this booking has closed', { reference: booking.reference });
  }
  const base = {
    id: requireNonEmptyString(id, 'id'),
    bookingReference: booking.reference,
    amountMinor: booking.totalMinor,
    createdAt: new Date(now.getTime()),
  };
  if (booking.totalMinor === 0) {
    return Object.freeze({ ...base, method: 'free', cardLast4: null, status: PaymentStatus.SUCCEEDED });
  }
  const digits = normalizeCardNumber(cardNumber);
  const status = digits === TEST_CARDS.DECLINE ? PaymentStatus.DECLINED : PaymentStatus.SUCCEEDED;
  return Object.freeze({ ...base, method: 'card', cardLast4: digits.slice(-4), status });
}
