/**
 * In-memory store (Builds 3-4). The app now uses the SQLite store by default
 * (src/state/sqliteStore.js); this one stays for fast unit tests and as a
 * reference for the store interface both must follow.
 *
 * Domain objects are frozen, so "saving" means replacing the stored value.
 */
export function createMemoryStore() {
  const events = new Map();
  const tiers = new Map();
  const bookings = new Map();
  const payments = new Map();

  return {
    kind: 'memory',

    /** One Node process, no awaits inside: nothing can run in the middle, so just call fn. */
    transaction(fn) { return fn(); },

    saveEvent(event) { events.set(event.id, event); return event; },
    getEvent(id) { return events.get(id) ?? null; },
    listEvents() { return [...events.values()]; },

    saveTier(tier) { tiers.set(tier.id, tier); return tier; },
    getTier(id) { return tiers.get(id) ?? null; },
    listTiers(eventId) {
      const all = [...tiers.values()];
      return eventId === undefined ? all : all.filter((t) => t.eventId === eventId);
    },

    saveBooking(booking) { bookings.set(booking.reference, booking); return booking; },
    getBooking(reference) { return bookings.get(reference) ?? null; },
    listBookings(filter = {}) {
      return [...bookings.values()].filter((b) =>
        (filter.attendeeId === undefined || b.attendeeId === filter.attendeeId)
        && (filter.eventId === undefined || b.eventId === filter.eventId)
        && (filter.status === undefined || b.status === filter.status));
    },
    hasBookingReference(reference) { return bookings.has(reference); },

    savePayment(payment) { payments.set(payment.id, payment); return payment; },
    listPayments(bookingReference) {
      return [...payments.values()].filter((p) => p.bookingReference === bookingReference);
    },

    counts() { return { events: events.size, tiers: tiers.size, bookings: bookings.size, payments: payments.size }; },
    /** Simple readiness check; the SQLite store will run a real query here. */
    ping() { return true; },
    close() {},
  };
}
