/**
 * Database schema as numbered migrations.
 *
 * SQLite keeps a whole number called `user_version` inside the database file.
 * We store the number of the last migration that ran there, so on start-up
 * only the new migrations run, each one inside a transaction.
 * Never edit a migration that has been merged - add a new one instead.
 *
 * Design rules:
 * - STRICT tables: SQLite refuses a value of the wrong type (e.g. text in an INTEGER column).
 * - Money is INTEGER kobo, never REAL, so there are no rounding errors.
 * - Times are INTEGER milliseconds since 1970 (UTC), the same as Date.getTime().
 * - CHECK constraints repeat the most important domain rules, so even a bug in
 *   the JavaScript cannot save an oversold tier or a negative price.
 */
export const MIGRATIONS = Object.freeze([
  {
    version: 1,
    name: 'events, ticket tiers, bookings and payments',
    sql: `
      CREATE TABLE events (
        id            TEXT PRIMARY KEY,
        organizer_id  TEXT NOT NULL,
        title         TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
        description   TEXT NOT NULL DEFAULT '',
        venue         TEXT NOT NULL,
        city          TEXT NOT NULL,
        category      TEXT NOT NULL,
        starts_at     INTEGER NOT NULL,
        ends_at       INTEGER NOT NULL,
        status        TEXT NOT NULL CHECK (status IN ('draft', 'published', 'cancelled')),
        published_at  INTEGER,
        CONSTRAINT event_ends_after_start CHECK (ends_at > starts_at)
      ) STRICT;
      CREATE INDEX idx_events_organizer ON events (organizer_id);
      CREATE INDEX idx_events_status_start ON events (status, starts_at);

      CREATE TABLE ticket_tiers (
        id           TEXT PRIMARY KEY,
        event_id     TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
        name         TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
        price_minor  INTEGER NOT NULL CHECK (price_minor >= 0),
        capacity     INTEGER NOT NULL CHECK (capacity > 0),
        sold         INTEGER NOT NULL DEFAULT 0 CHECK (sold >= 0),
        -- The overselling safety net: the database itself refuses sold > capacity.
        CONSTRAINT tier_not_oversold CHECK (sold <= capacity)
      ) STRICT;
      CREATE INDEX idx_tiers_event ON ticket_tiers (event_id);

      CREATE TABLE bookings (
        reference        TEXT PRIMARY KEY,
        event_id         TEXT NOT NULL REFERENCES events (id),
        tier_id          TEXT NOT NULL REFERENCES ticket_tiers (id),
        attendee_id      TEXT NOT NULL,
        quantity         INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 10),
        unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
        total_minor      INTEGER NOT NULL,
        status           TEXT NOT NULL CHECK (status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
        created_at       INTEGER NOT NULL,
        payment_due_at   INTEGER,
        confirmed_at     INTEGER,
        cancelled_at     INTEGER,
        expired_at       INTEGER,
        CONSTRAINT booking_total_matches CHECK (total_minor = unit_price_minor * quantity)
      ) STRICT;
      CREATE INDEX idx_bookings_attendee ON bookings (attendee_id, created_at);
      CREATE INDEX idx_bookings_event_status ON bookings (event_id, status);
      CREATE INDEX idx_bookings_status_due ON bookings (status, payment_due_at);

      CREATE TABLE payments (
        id                TEXT PRIMARY KEY,
        booking_reference TEXT NOT NULL REFERENCES bookings (reference),
        amount_minor      INTEGER NOT NULL CHECK (amount_minor >= 0),
        method            TEXT NOT NULL CHECK (method IN ('card', 'free')),
        card_last4        TEXT CHECK (card_last4 IS NULL OR length(card_last4) = 4),
        status            TEXT NOT NULL CHECK (status IN ('SUCCEEDED', 'DECLINED')),
        created_at        INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX idx_payments_booking ON payments (booking_reference);
      -- A booking can have many declined attempts but at most ONE successful payment.
      CREATE UNIQUE INDEX uniq_one_successful_payment ON payments (booking_reference) WHERE status = 'SUCCEEDED';
    `,
  },
]);

/** Run every migration newer than the database's user_version. Returns the versions applied. */
export function migrate(db, migrations = MIGRATIONS) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  const applied = [];
  for (const m of migrations) {
    if (m.version <= current) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(m.sql);
      db.exec(`PRAGMA user_version = ${Number(m.version)}`);
      db.exec('COMMIT');
      applied.push(m.version);
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${m.version} (${m.name}) failed: ${err.message}`, { cause: err });
    }
  }
  return applied;
}
