import { randomInt, randomUUID } from 'node:crypto';
import {
  BookingStatus, DomainError, ErrorCodes, PaymentStatus, confirmBooking, createBooking, expireBooking,
  generateUniqueBookingReference, isPaymentOverdue, isValidBookingReference, simulatePayment,
  validationError,
} from '../domain/index.js';
import { bookingView, paymentView } from './serialize.js';

/**
 * Booking and payment use cases.
 *
 * Overselling (Build 5): every operation that changes seats or payments runs
 * inside `store.transaction()`. With SQLite that is BEGIN IMMEDIATE ... COMMIT:
 * the write lock is taken BEFORE the seat count is read, so two bookings -
 * even from two different server processes - can never both see "1 seat left".
 * The tier's CHECK (sold <= capacity) constraint is a second safety net.
 */
function requiredId(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw validationError(`${field} is required`, { field });
  return value.trim();
}

export function createBookingService({ store, clock, events, newId = randomUUID, random = randomInt }) {
  const notFound = () => new DomainError(ErrorCodes.NOT_FOUND, 'Booking not found');

  /** Give back the seats of every unpaid booking whose time is up. */
  function expireOverdue(filter = {}) {
    return store.transaction(() => {
      const now = clock();
      let released = 0;
      for (const booking of store.listBookings({ ...filter, status: BookingStatus.PENDING_PAYMENT })) {
        if (!isPaymentOverdue(booking, now)) continue;
        const result = expireBooking({ booking, tier: store.getTier(booking.tierId), now });
        store.saveTier(result.tier);
        store.saveBooking(result.booking);
        released += booking.quantity;
      }
      return released;
    });
  }

  /** Attendees see their own bookings; organizers see bookings for their events. Others get 404. */
  function loadVisible(reference, user) {
    if (!isValidBookingReference(reference)) throw notFound();
    expireOverdue();
    const booking = store.getBooking(reference);
    if (!booking) throw notFound();
    const isAttendee = user.role === 'attendee' && booking.attendeeId === user.id;
    const isOrganizer = user.role === 'organizer' && store.getEvent(booking.eventId)?.organizerId === user.id;
    if (!isAttendee && !isOrganizer) throw notFound();
    return booking;
  }

  return {
    expireOverdue,

    create(user, body) {
      const eventId = requiredId(body.eventId, 'eventId');
      const tierId = requiredId(body.tierId, 'tierId');
      const event = store.getEvent(eventId);
      if (!event || event.status === 'draft') throw new DomainError(ErrorCodes.NOT_FOUND, 'Event not found');
      const tier = store.getTier(tierId);
      if (!tier || tier.eventId !== event.id) throw new DomainError(ErrorCodes.NOT_FOUND, 'Ticket tier not found');

      // One transaction: re-read the seat count under the write lock, check, then save.
      // If anything fails (e.g. SOLD_OUT), nothing is saved.
      const booking = store.transaction(() => {
        expireOverdue({ eventId: event.id }); // free up seats from abandoned checkouts first
        const fresh = store.getTier(tierId);
        const reference = generateUniqueBookingReference(random, (r) => store.hasBookingReference(r));
        const result = createBooking({ event, tier: fresh, attendeeId: user.id, quantity: body.quantity, reference, now: clock() });
        store.saveTier(result.tier);
        return store.saveBooking(result.booking);
      });
      return bookingView(booking);
    },

    get(user, reference) {
      const booking = loadVisible(reference, user);
      return { ...bookingView(booking), payments: store.listPayments(reference).map(paymentView) };
    },

    listMine(user) {
      expireOverdue({ attendeeId: user.id });
      return store.listBookings({ attendeeId: user.id })
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(bookingView);
    },

    listForEvent(user, eventId) {
      events.assertOwner(user, eventId);
      expireOverdue({ eventId });
      return store.listBookings({ eventId })
        .sort((a, b) => a.createdAt - b.createdAt)
        .map(bookingView);
    },

    /**
     * Simulated payment. Only the attendee who made the booking can pay.
     * A declined card is recorded and the booking stays payable until its deadline.
     * Paying twice is refused, so nobody is charged twice.
     */
    pay(user, reference, body) {
      if (!isValidBookingReference(reference)) throw notFound();
      expireOverdue();
      // A declined attempt must stay recorded, so it is saved in its own
      // transaction and the error is thrown only after that commits.
      const outcome = store.transaction(() => {
        const booking = store.getBooking(reference);
        if (!booking || booking.attendeeId !== user.id) throw notFound();
        if (booking.status === BookingStatus.EXPIRED) {
          throw new DomainError(ErrorCodes.PAYMENT_EXPIRED, 'The payment window for this booking has closed; its seats were released');
        }
        const now = clock();
        const payment = store.savePayment(simulatePayment({ id: newId(), booking, cardNumber: body.cardNumber, now }));
        if (payment.status === PaymentStatus.DECLINED) return { declined: true, booking, payment };
        const confirmed = store.saveBooking(confirmBooking(booking, now));
        return { declined: false, booking: confirmed, payment };
      });
      if (outcome.declined) {
        throw new DomainError(ErrorCodes.PAYMENT_DECLINED, 'The card was declined. No money was taken; you can try another card.', {
          reference, paymentId: outcome.payment.id, paymentDueAt: outcome.booking.paymentDueAt,
        });
      }
      return { booking: bookingView(outcome.booking), payment: paymentView(outcome.payment) };
    },
  };
}
