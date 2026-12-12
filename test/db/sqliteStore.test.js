import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSqliteStore } from '../../src/state/sqliteStore.js';
import { BookingStatus, ErrorCodes, confirmBooking, createBooking, simulatePayment, TEST_CARDS } from '../../src/domain/index.js';
import { NOW } from '../domain/helpers.js';
import { seededStore, tempDbPath } from './helpers.js';

function book(store, event, tier, { reference = 'EVT-ABC23456', attendeeId = 'chidi', quantity = 1 } = {}) {
  const result = createBooking({ event, tier: store.getTier(tier.id), attendeeId, quantity, reference, now: NOW });
  store.saveTier(result.tier);
  return store.saveBooking(result.booking);
}

describe('SQLite store: saving and loading', () => {
  test('events, tiers, bookings and payments come back exactly as the domain created them', () => {
    const { store, event, tier } = seededStore();
    assert.deepEqual(store.getEvent(event.id), event);
    assert.ok(store.getEvent(event.id).startsAt instanceof Date);
    assert.deepEqual(store.getTier(tier.id), tier);

    const booking = book(store, event, tier);
    assert.deepEqual(store.getBooking('EVT-ABC23456'), booking);
    const payment = store.savePayment(simulatePayment({ id: 'pay-1', booking, cardNumber: TEST_CARDS.SUCCESS, now: NOW }));
    assert.deepEqual(store.listPayments('EVT-ABC23456'), [payment]);

    const confirmed = store.saveBooking(confirmBooking(booking, NOW));
    assert.deepEqual(store.getBooking('EVT-ABC23456'), confirmed);
    assert.ok(Object.isFrozen(store.getBooking('EVT-ABC23456')));
  });

  test('missing records give null, and listBookings filters by attendee, event and status', () => {
    const { store, event, tier } = seededStore({ capacity: 10 });
    assert.equal(store.getEvent('nope'), null);
    assert.equal(store.getTier('nope'), null);
    assert.equal(store.getBooking('EVT-ZZZZ9999'), null);
    book(store, event, tier, { reference: 'EVT-AAAA2222', attendeeId: 'chidi' });
    book(store, event, tier, { reference: 'EVT-BBBB3333', attendeeId: 'dami' });
    assert.equal(store.listBookings().length, 2);
    assert.deepEqual(store.listBookings({ attendeeId: 'dami' }).map((b) => b.reference), ['EVT-BBBB3333']);
    assert.equal(store.listBookings({ eventId: event.id, status: BookingStatus.PENDING_PAYMENT }).length, 2);
    assert.equal(store.listBookings({ status: BookingStatus.CONFIRMED }).length, 0);
    assert.equal(store.hasBookingReference('EVT-AAAA2222'), true);
    assert.equal(store.hasBookingReference('EVT-CCCC4444'), false);
    assert.deepEqual(store.counts(), { events: 1, tiers: 1, bookings: 2, payments: 0 });
    assert.equal(store.ping(), true);
  });

  test('data survives closing and reopening the database file', () => {
    const tmp = tempDbPath();
    try {
      const { store, event, tier } = seededStore({}, tmp.path);
      book(store, event, tier);
      store.close();
      const reopened = createSqliteStore({ path: tmp.path });
      assert.equal(reopened.getBooking('EVT-ABC23456').attendeeId, 'chidi');
      assert.equal(reopened.getTier(tier.id).sold, 1);
      reopened.close();
    } finally {
      tmp.cleanup();
    }
  });
});

describe('SQLite store: transactions and safety nets', () => {
  test('if anything inside a transaction throws, every change is undone', () => {
    const { store, event, tier } = seededStore();
    assert.throws(() => store.transaction(() => {
      book(store, event, tier, { quantity: 2 });
      throw new Error('payment provider crashed');
    }), /crashed/);
    assert.equal(store.getTier(tier.id).sold, 0, 'seats were given back');
    assert.equal(store.getBooking('EVT-ABC23456'), null, 'booking was not kept');
  });

  test('a transaction inside a transaction joins the outer one', () => {
    const { store, event, tier } = seededStore();
    assert.throws(() => store.transaction(() => {
      store.transaction(() => book(store, event, tier));
      throw new Error('outer fails');
    }));
    assert.equal(store.getBooking('EVT-ABC23456'), null);
    assert.equal(store.transaction(() => store.transaction(() => 42)), 42);
  });

  test('async callbacks are refused, because they would hold the lock across other requests', () => {
    const { store } = seededStore();
    assert.throws(() => store.transaction(async () => {}), /synchronous/);
    assert.equal(store.transaction(() => 'still works'), 'still works');
  });

  test('saving an oversold tier is refused by the database with SOLD_OUT', () => {
    const { store, tier } = seededStore({ capacity: 3 });
    assert.throws(() => store.saveTier({ ...tier, sold: 4 }), (err) => err.code === ErrorCodes.SOLD_OUT);
    assert.equal(store.getTier(tier.id).sold, 0);
  });

  test('a second successful payment for the same booking is refused', () => {
    const { store, event, tier } = seededStore();
    const booking = book(store, event, tier);
    store.savePayment(simulatePayment({ id: 'p1', booking, cardNumber: TEST_CARDS.SUCCESS, now: NOW }));
    assert.throws(
      () => store.savePayment(simulatePayment({ id: 'p2', booking, cardNumber: TEST_CARDS.SUCCESS, now: NOW })),
      (err) => err.code === ErrorCodes.INVALID_STATE,
    );
  });

  test('inventoryAudit confirms sold seats match active bookings', () => {
    const { store, event, tier } = seededStore({ capacity: 5 });
    book(store, event, tier, { quantity: 2 });
    assert.deepEqual(store.inventoryAudit(), [{ tierId: tier.id, capacity: 5, sold: 2, booked: 2, ok: true }]);
    store.saveTier({ ...store.getTier(tier.id), sold: 3 }); // simulate a bug that loses track
    assert.equal(store.inventoryAudit()[0].ok, false);
  });
});
