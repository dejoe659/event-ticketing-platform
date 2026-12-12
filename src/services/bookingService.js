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
 * Overselling: each operation reads the tier, runs the domain rule and saves
 * the result with no `await` in between. Node runs JavaScript on one thread,
 * so no other request can run in the middle and two requests can never take
 * the same last seat in this in-memory version. Build 5 moves the same
 * guarantee into SQLite transactions, which also covers multiple processes.
 */
function requiredId(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw validationError(`${field} is required`, { field });
  return value.trim();
}

export function createBookingService({ store, clock, events, newId = randomUUID, random = randomInt }) {
  const notFound = () => new DomainError(ErrorCodes.NOT_FOUND, 'Booking not found');

  /** Give back the seats of every unpaid booking whose time is up. */
  function expireOverdue(filter = {}) {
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

      expireOverdue({ eventId: event.id }); // free up seats from abandoned checkouts first
      const fresh = store.getTier(tierId);
      const reference = generateUniqueBookingReference(random, (r) => store.hasBookingReference(r));
      const result = createBooking({ event, tier: fresh, attendeeId: user.id, quantity: body.quantity, reference, now: clock() });
      store.saveTier(result.tier);
      store.saveBooking(result.booking);
      return bookingView(result.booking);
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
      const booking = store.getBooking(reference);
      if (!booking || booking.attendeeId !== user.id) throw notFound();
      if (booking.status === BookingStatus.EXPIRED) {
        throw new DomainError(ErrorCodes.PAYMENT_EXPIRED, 'The payment window for this booking has closed; its seats were released');
      }
      const now = clock();
      const payment = store.savePayment(simulatePayment({ id: newId(), booking, cardNumber: body.cardNumber, now }));
      if (payment.status === PaymentStatus.DECLINED) {
        throw new DomainError(ErrorCodes.PAYMENT_DECLINED, 'The card was declined. No money was taken; you can try another card.', {
          reference, paymentId: payment.id, paymentDueAt: booking.paymentDueAt,
        });
      }
      const confirmed = store.saveBooking(confirmBooking(booking, now));
      return { booking: bookingView(confirmed), payment: paymentView(payment) };
    },
  };
}
