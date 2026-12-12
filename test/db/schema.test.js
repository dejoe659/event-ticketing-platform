import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS, migrate } from '../../src/db/schema.js';
import { openDatabase } from '../../src/db/connection.js';

/** Insert helpers that write raw rows, skipping the JavaScript rules, to prove the DATABASE enforces them. */
function db() {
  const d = openDatabase(':memory:');
  d.prepare(`INSERT INTO events (id, organizer_id, title, venue, city, category, starts_at, ends_at, status)
             VALUES ('e1', 'o1', 'Show', 'Hall', 'Lagos', 'music', 1000, 2000, 'published')`).run();
  d.prepare(`INSERT INTO ticket_tiers (id, event_id, name, price_minor, capacity, sold) VALUES ('t1', 'e1', 'Regular', 5000, 2, 0)`).run();
  return d;
}
const insertBooking = (d, overrides = {}) => {
  const b = { reference: 'EVT-ABC23456', event_id: 'e1', tier_id: 't1', attendee_id: 'a1', quantity: 1, unit_price_minor: 5000,
    total_minor: 5000, status: 'PENDING_PAYMENT', created_at: 1, ...overrides };
  d.prepare(`INSERT INTO bookings (reference, event_id, tier_id, attendee_id, quantity, unit_price_minor, total_minor, status, created_at)
             VALUES (:reference, :event_id, :tier_id, :attendee_id, :quantity, :unit_price_minor, :total_minor, :status, :created_at)`).run(b);
};
const CONSTRAINT = /constraint failed/i;

describe('migrations', () => {
  test('create all four tables and record the schema version', () => {
    const d = openDatabase(':memory:');
    const tables = d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name);
    assert.deepEqual(tables, ['bookings', 'events', 'payments', 'ticket_tiers']);
    assert.equal(d.prepare('PRAGMA user_version').get().user_version, MIGRATIONS.at(-1).version);
    assert.equal(d.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  });

  test('running migrations again on an up-to-date database does nothing', () => {
    const d = openDatabase(':memory:');
    assert.deepEqual(migrate(d), []);
  });

  test('a failing migration is rolled back completely', () => {
    const d = new DatabaseSync(':memory:');
    const bad = [{ version: 1, name: 'broken', sql: 'CREATE TABLE ok_table (id INTEGER); CREATE TABLE oops (' }];
    assert.throws(() => migrate(d, bad), /Migration 1 \(broken\) failed/);
    assert.equal(d.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'ok_table'").get().n, 0);
    assert.equal(d.prepare('PRAGMA user_version').get().user_version, 0);
  });
});

describe('database constraints (the last line of defence)', () => {
  test('a tier can never be saved with more seats sold than its capacity', () => {
    const d = db();
    assert.throws(() => d.prepare("UPDATE ticket_tiers SET sold = 3 WHERE id = 't1'").run(), /tier_not_oversold/);
    assert.throws(() => d.prepare("UPDATE ticket_tiers SET sold = -1 WHERE id = 't1'").run(), CONSTRAINT);
    d.prepare("UPDATE ticket_tiers SET sold = 2 WHERE id = 't1'").run(); // exactly full is fine
  });

  test('money must be whole kobo: decimals and negatives are refused (STRICT tables)', () => {
    const d = db();
    assert.throws(() => d.prepare("UPDATE ticket_tiers SET price_minor = 10.5 WHERE id = 't1'").run(), /cannot store REAL/i);
    assert.throws(() => d.prepare("UPDATE ticket_tiers SET price_minor = -1 WHERE id = 't1'").run(), CONSTRAINT);
  });

  test('foreign keys: a tier or booking must point at something that exists', () => {
    const d = db();
    assert.throws(() => d.prepare("INSERT INTO ticket_tiers (id, event_id, name, price_minor, capacity) VALUES ('t2', 'nope', 'X', 0, 1)").run(), /FOREIGN KEY/);
    assert.throws(() => insertBooking(d, { tier_id: 'missing' }), /FOREIGN KEY/);
  });

  test('bookings: total must equal price x quantity, status and quantity must be valid', () => {
    const d = db();
    assert.throws(() => insertBooking(d, { total_minor: 4999 }), /booking_total_matches/);
    assert.throws(() => insertBooking(d, { status: 'PAID' }), CONSTRAINT);
    assert.throws(() => insertBooking(d, { quantity: 11, total_minor: 55000 }), CONSTRAINT);
    insertBooking(d);
    assert.throws(() => insertBooking(d), /UNIQUE/); // booking references are unique
  });

  test('a booking can have many declined payments but only one successful one', () => {
    const d = db();
    insertBooking(d);
    const pay = d.prepare(`INSERT INTO payments (id, booking_reference, amount_minor, method, card_last4, status, created_at)
                           VALUES (?, 'EVT-ABC23456', 5000, 'card', '0002', ?, 1)`);
    pay.run('p1', 'DECLINED');
    pay.run('p2', 'DECLINED');
    pay.run('p3', 'SUCCEEDED');
    assert.throws(() => pay.run('p4', 'SUCCEEDED'), /UNIQUE/);
  });
});
