import { DomainError, ErrorCodes } from '../domain/index.js';
import { openDatabase } from '../db/connection.js';

/**
 * SQLite store (Build 5). It has the same functions as the in-memory store,
 * so services and routes did not change - plus `transaction()`.
 *
 * Rows are turned back into the same frozen objects the domain creates
 * (Dates for times, camelCase names), so the domain never knows a database exists.
 */
const ms = (date) => (date instanceof Date ? date.getTime() : null);
const date = (value) => (value === null || value === undefined ? null : new Date(Number(value)));

function rowToEvent(r) {
  return Object.freeze({
    id: r.id,
    organizerId: r.organizer_id,
    title: r.title,
    description: r.description,
    venue: r.venue,
    city: r.city,
    category: r.category,
    startsAt: date(r.starts_at),
    endsAt: date(r.ends_at),
    status: r.status,
    publishedAt: date(r.published_at),
  });
}

function rowToTier(r) {
  return Object.freeze({ id: r.id, eventId: r.event_id, name: r.name, priceMinor: r.price_minor, capacity: r.capacity, sold: r.sold });
}

function rowToBooking(r) {
  const booking = {
    reference: r.reference,
    eventId: r.event_id,
    tierId: r.tier_id,
    attendeeId: r.attendee_id,
    quantity: r.quantity,
    unitPriceMinor: r.unit_price_minor,
    totalMinor: r.total_minor,
    status: r.status,
    createdAt: date(r.created_at),
    paymentDueAt: date(r.payment_due_at),
    confirmedAt: date(r.confirmed_at),
    cancelledAt: date(r.cancelled_at),
  };
  if (r.expired_at !== null) booking.expiredAt = date(r.expired_at);
  return Object.freeze(booking);
}

function rowToPayment(r) {
  return Object.freeze({
    id: r.id,
    bookingReference: r.booking_reference,
    amountMinor: r.amount_minor,
    createdAt: date(r.created_at),
    method: r.method,
    cardLast4: r.card_last4,
    status: r.status,
  });
}

/** node:sqlite reports constraint failures with errcode 19 (or 19 + extended bits, e.g. 275 for CHECK). */
function isConstraintError(err, name) {
  return err?.code === 'ERR_SQLITE_ERROR' && (err.errcode & 0xff) === 19 && (!name || String(err.message).includes(name));
}

export function createSqliteStore({ path = ':memory:', db = openDatabase(path) } = {}) {
  const q = {
    upsertEvent: db.prepare(`
      INSERT INTO events (id, organizer_id, title, description, venue, city, category, starts_at, ends_at, status, published_at)
      VALUES (:id, :organizerId, :title, :description, :venue, :city, :category, :startsAt, :endsAt, :status, :publishedAt)
      ON CONFLICT (id) DO UPDATE SET
        title = excluded.title, description = excluded.description, venue = excluded.venue, city = excluded.city,
        category = excluded.category, starts_at = excluded.starts_at, ends_at = excluded.ends_at,
        status = excluded.status, published_at = excluded.published_at`),
    getEvent: db.prepare('SELECT * FROM events WHERE id = ?'),
    listEvents: db.prepare('SELECT * FROM events ORDER BY starts_at, id'),

    upsertTier: db.prepare(`
      INSERT INTO ticket_tiers (id, event_id, name, price_minor, capacity, sold)
      VALUES (:id, :eventId, :name, :priceMinor, :capacity, :sold)
      ON CONFLICT (id) DO UPDATE SET
        name = excluded.name, price_minor = excluded.price_minor, capacity = excluded.capacity, sold = excluded.sold`),
    getTier: db.prepare('SELECT * FROM ticket_tiers WHERE id = ?'),
    listTiers: db.prepare('SELECT * FROM ticket_tiers ORDER BY rowid'),
    listTiersForEvent: db.prepare('SELECT * FROM ticket_tiers WHERE event_id = ? ORDER BY rowid'),

    upsertBooking: db.prepare(`
      INSERT INTO bookings (reference, event_id, tier_id, attendee_id, quantity, unit_price_minor, total_minor, status,
                            created_at, payment_due_at, confirmed_at, cancelled_at, expired_at)
      VALUES (:reference, :eventId, :tierId, :attendeeId, :quantity, :unitPriceMinor, :totalMinor, :status,
              :createdAt, :paymentDueAt, :confirmedAt, :cancelledAt, :expiredAt)
      ON CONFLICT (reference) DO UPDATE SET
        status = excluded.status, confirmed_at = excluded.confirmed_at,
        cancelled_at = excluded.cancelled_at, expired_at = excluded.expired_at`),
    getBooking: db.prepare('SELECT * FROM bookings WHERE reference = ?'),
    hasBooking: db.prepare('SELECT 1 AS found FROM bookings WHERE reference = ?'),
    // NULL filter = "any value": one statement covers every combination of filters.
    listBookings: db.prepare(`
      SELECT * FROM bookings
      WHERE (:attendeeId IS NULL OR attendee_id = :attendeeId)
        AND (:eventId IS NULL OR event_id = :eventId)
        AND (:status IS NULL OR status = :status)
      ORDER BY created_at, rowid`),

    insertPayment: db.prepare(`
      INSERT INTO payments (id, booking_reference, amount_minor, method, card_last4, status, created_at)
      VALUES (:id, :bookingReference, :amountMinor, :method, :cardLast4, :status, :createdAt)`),
    listPayments: db.prepare('SELECT * FROM payments WHERE booking_reference = ? ORDER BY created_at, rowid'),

    counts: db.prepare(`SELECT
      (SELECT count(*) FROM events) AS events, (SELECT count(*) FROM ticket_tiers) AS tiers,
      (SELECT count(*) FROM bookings) AS bookings, (SELECT count(*) FROM payments) AS payments`),
    // Seats each tier SHOULD have sold according to its active bookings.
    audit: db.prepare(`
      SELECT t.id AS tierId, t.capacity, t.sold,
             COALESCE(SUM(CASE WHEN b.status IN ('PENDING_PAYMENT', 'CONFIRMED') THEN b.quantity END), 0) AS booked
      FROM ticket_tiers t LEFT JOIN bookings b ON b.tier_id = t.id
      GROUP BY t.id ORDER BY t.rowid`),
    ping: db.prepare('SELECT 1 AS ok'),
  };

  let depth = 0; // so a transaction inside a transaction joins the outer one
  let closed = false;

  return {
    kind: 'sqlite',
    db,

    /**
     * Run `fn` as ONE all-or-nothing database transaction.
     *
     * BEGIN IMMEDIATE takes SQLite's write lock at the start, before anything is
     * read. Any other connection - even in another Node process - that wants to
     * write waits (busy_timeout) until we COMMIT. So "read seats left -> check ->
     * save" can never interleave with another booking: no overselling.
     * If `fn` throws, ROLLBACK undoes every change it made.
     * `fn` must be synchronous: awaiting inside would hold the lock across other requests.
     */
    transaction(fn) {
      if (depth > 0) return fn();
      db.exec('BEGIN IMMEDIATE');
      depth += 1;
      try {
        const result = fn();
        if (result && typeof result.then === 'function') throw new Error('store.transaction() callbacks must be synchronous');
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      } finally {
        depth -= 1;
      }
    },

    saveEvent(event) {
      q.upsertEvent.run({ ...event, startsAt: ms(event.startsAt), endsAt: ms(event.endsAt), publishedAt: ms(event.publishedAt) });
      return event;
    },
    getEvent(id) { const r = q.getEvent.get(id); return r ? rowToEvent(r) : null; },
    listEvents() { return q.listEvents.all().map(rowToEvent); },

    saveTier(tier) {
      try {
        q.upsertTier.run({ id: tier.id, eventId: tier.eventId, name: tier.name, priceMinor: tier.priceMinor, capacity: tier.capacity, sold: tier.sold });
      } catch (err) {
        // Last line of defence: if any code path ever tried to oversell, the database said no.
        if (isConstraintError(err, 'tier_not_oversold')) {
          throw new DomainError(ErrorCodes.SOLD_OUT, `"${tier.name}" is sold out`, { tierId: tier.id });
        }
        throw err;
      }
      return tier;
    },
    getTier(id) { const r = q.getTier.get(id); return r ? rowToTier(r) : null; },
    listTiers(eventId) {
      return (eventId === undefined ? q.listTiers.all() : q.listTiersForEvent.all(eventId)).map(rowToTier);
    },

    saveBooking(booking) {
      q.upsertBooking.run({
        reference: booking.reference, eventId: booking.eventId, tierId: booking.tierId, attendeeId: booking.attendeeId,
        quantity: booking.quantity, unitPriceMinor: booking.unitPriceMinor, totalMinor: booking.totalMinor, status: booking.status,
        createdAt: ms(booking.createdAt), paymentDueAt: ms(booking.paymentDueAt), confirmedAt: ms(booking.confirmedAt),
        cancelledAt: ms(booking.cancelledAt), expiredAt: ms(booking.expiredAt),
      });
      return booking;
    },
    getBooking(reference) { const r = q.getBooking.get(reference); return r ? rowToBooking(r) : null; },
    listBookings(filter = {}) {
      return q.listBookings.all({
        attendeeId: filter.attendeeId ?? null, eventId: filter.eventId ?? null, status: filter.status ?? null,
      }).map(rowToBooking);
    },
    hasBookingReference(reference) { return q.hasBooking.get(reference) !== undefined; },

    savePayment(payment) {
      try {
        q.insertPayment.run({ ...payment, createdAt: ms(payment.createdAt) });
      } catch (err) {
        if (isConstraintError(err, 'payments.booking_reference')) {
          throw new DomainError(ErrorCodes.INVALID_STATE, 'This booking has already been paid', { reference: payment.bookingReference });
        }
        throw err;
      }
      return payment;
    },
    listPayments(bookingReference) { return q.listPayments.all(bookingReference).map(rowToPayment); },

    counts() { const r = q.counts.get(); return { events: r.events, tiers: r.tiers, bookings: r.bookings, payments: r.payments }; },

    /** Compare each tier's `sold` with its active bookings. Used by tests and the demo to prove nothing drifted. */
    inventoryAudit() {
      return q.audit.all().map((r) => ({ ...r, ok: r.sold === r.booked && r.sold <= r.capacity }));
    },

    /** Real readiness check used by GET /health. */
    ping() { return q.ping.get().ok === 1; },

    close() { if (!closed) { closed = true; db.close(); } },
  };
}
