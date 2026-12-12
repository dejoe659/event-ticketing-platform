import { DomainError, ErrorCodes, validationError } from './errors.js';
import { isBookable } from './event.js';
import { reserveSeats, releaseSeats } from './inventory.js';
import { multiplyMinor } from './money.js';
import { isValidBookingReference } from './bookingReference.js';
import { requireNonEmptyString, requirePositiveInteger } from './validation.js';

export const BookingStatus = Object.freeze({
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  CONFIRMED: 'CONFIRMED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
});

export const MAX_TICKETS_PER_BOOKING = 10;

/** How long an attendee has to pay before held seats go back on sale. */
export const PAYMENT_HOLD_MINUTES = 10;

/**
 * Create a booking and reserve its seats in one step.
 * Returns { booking, tier } where `tier` is the updated inventory.
 * If anything is invalid it throws and the original tier is untouched.
 */
export function createBooking({ event, tier, attendeeId, quantity, reference, now = new Date(), holdMinutes = PAYMENT_HOLD_MINUTES }) {
  if (!isBookable(event, now)) {
    throw new DomainError(ErrorCodes.EVENT_NOT_PUBLISHED, 'This event is not open for booking');
  }
  if (tier.eventId !== event.id) {
    throw validationError('Ticket tier does not belong to this event', { field: 'tierId' });
  }
  requirePositiveInteger(quantity, 'quantity');
  if (quantity > MAX_TICKETS_PER_BOOKING) {
    throw validationError(`You can book at most ${MAX_TICKETS_PER_BOOKING} tickets at once`, { field: 'quantity' });
  }
  requirePositiveInteger(holdMinutes, 'holdMinutes');
  if (!isValidBookingReference(reference)) {
    throw validationError('Invalid booking reference', { field: 'reference' });
  }
  const updatedTier = reserveSeats(tier, quantity);
  const booking = Object.freeze({
    reference,
    eventId: event.id,
    tierId: tier.id,
    attendeeId: requireNonEmptyString(attendeeId, 'attendeeId'),
    quantity,
    unitPriceMinor: tier.priceMinor,
    totalMinor: multiplyMinor(tier.priceMinor, quantity),
    status: BookingStatus.PENDING_PAYMENT,
    createdAt: new Date(now.getTime()),
    paymentDueAt: new Date(now.getTime() + holdMinutes * 60_000),
    confirmedAt: null,
    cancelledAt: null,
  });
  return { booking, tier: updatedTier };
}

/** True when a booking is still waiting for payment and its hold has run out. */
export function isPaymentOverdue(booking, now = new Date()) {
  return booking.status === BookingStatus.PENDING_PAYMENT
    && booking.paymentDueAt instanceof Date
    && now.getTime() >= booking.paymentDueAt.getTime();
}

export function confirmBooking(booking, now = new Date()) {
  if (booking.status !== BookingStatus.PENDING_PAYMENT) {
    throw new DomainError(ErrorCodes.INVALID_STATE, `Cannot confirm a booking that is ${booking.status}`);
  }
  if (isPaymentOverdue(booking, now)) {
    throw new DomainError(ErrorCodes.PAYMENT_EXPIRED, 'The payment window for this booking has closed', {
      reference: booking.reference,
      paymentDueAt: booking.paymentDueAt,
    });
  }
  return Object.freeze({ ...booking, status: BookingStatus.CONFIRMED, confirmedAt: new Date(now.getTime()) });
}

/**
 * Release the seats of an unpaid booking whose hold has run out.
 * Only works once: an EXPIRED booking can't be expired or cancelled again.
 */
export function expireBooking({ booking, tier, now = new Date() }) {
  if (!isPaymentOverdue(booking, now)) {
    throw new DomainError(ErrorCodes.INVALID_STATE, 'Only unpaid bookings past their payment deadline can expire');
  }
  if (tier.id !== booking.tierId) {
    throw validationError('Ticket tier does not match booking', { field: 'tierId' });
  }
  const updatedTier = releaseSeats(tier, booking.quantity);
  const expired = Object.freeze({ ...booking, status: BookingStatus.EXPIRED, expiredAt: new Date(now.getTime()) });
  return { booking: expired, tier: updatedTier };
}

/**
 * Cancel a booking and release its seats exactly once.
 * A second cancellation throws ALREADY_CANCELLED, so seats are never released twice.
 * An EXPIRED booking already gave its seats back, so it can't be cancelled either.
 * (Refund amounts are calculated in Build 8.)
 */
export function cancelBooking({ booking, tier, now = new Date() }) {
  if (booking.status === BookingStatus.CANCELLED) {
    throw new DomainError(ErrorCodes.ALREADY_CANCELLED, 'Booking is already cancelled', { reference: booking.reference });
  }
  if (booking.status === BookingStatus.EXPIRED) {
    throw new DomainError(ErrorCodes.INVALID_STATE, 'Booking has expired and its seats were already released', { reference: booking.reference });
  }
  if (tier.id !== booking.tierId) {
    throw validationError('Ticket tier does not match booking', { field: 'tierId' });
  }
  const updatedTier = releaseSeats(tier, booking.quantity);
  const cancelled = Object.freeze({ ...booking, status: BookingStatus.CANCELLED, cancelledAt: new Date(now.getTime()) });
  return { booking: cancelled, tier: updatedTier };
}
