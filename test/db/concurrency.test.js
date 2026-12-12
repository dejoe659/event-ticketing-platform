import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { createSqliteStore } from '../../src/state/sqliteStore.js';
import { createBookingService } from '../../src/services/bookingService.js';
import { ErrorCodes } from '../../src/domain/index.js';
import { NOW } from '../domain/helpers.js';
import { seededStore, tempDbPath } from './helpers.js';

const WORKER = new URL('./fixtures/bookingWorker.js', import.meta.url);

function runWorker(workerData) {
  const worker = new Worker(WORKER, { workerData });
  const ready = new Promise((resolve) => worker.once('message', resolve));
  const done = new Promise((resolve, reject) => {
    worker.on('message', (m) => { if (m.done) resolve(m.results); });
    worker.once('error', reject);
  });
  return { ready, done };
}

describe('overselling across separate database connections', () => {
  test('WHY transactions matter: two connections that read-then-write without one lose a sale', () => {
    // This is the bug Build 5 fixes, shown on purpose with raw SQL.
    const tmp = tempDbPath();
    try {
      const { store, tier } = seededStore({ capacity: 5 }, tmp.path);
      store.saveTier({ ...tier, sold: 4 }); // 1 seat left
      const a = createSqliteStore({ path: tmp.path });
      const b = createSqliteStore({ path: tmp.path });
      const seenByA = a.getTier(tier.id).sold; // both read "4 sold, 1 left"
      const seenByB = b.getTier(tier.id).sold;
      a.saveTier({ ...tier, sold: seenByA + 1 }); // both sell "the last seat"
      b.saveTier({ ...tier, sold: seenByB + 1 });
      // Two people paid for one seat, yet the counter says 5 and the CHECK constraint never fired.
      assert.equal(store.getTier(tier.id).sold, 5);
      [store, a, b].forEach((s) => s.close());
    } finally {
      tmp.cleanup();
    }
  });

  test('8 processes x 3 simultaneous attempts for 5 seats: exactly 5 bookings, 19 SOLD_OUT', async () => {
    const tmp = tempDbPath();
    try {
      const { store, event, tier } = seededStore({ capacity: 5 }, tmp.path);
      const startSignal = new SharedArrayBuffer(4);
      const workers = Array.from({ length: 8 }, (_, workerIndex) => runWorker({
        path: tmp.path, eventId: event.id, tierId: tier.id, attempts: 3, nowMs: NOW.getTime(), startSignal, workerIndex,
      }));
      await Promise.all(workers.map((w) => w.ready));
      Atomics.store(new Int32Array(startSignal), 0, 1); // ready, steady...
      Atomics.notify(new Int32Array(startSignal), 0); // go!
      const results = (await Promise.all(workers.map((w) => w.done))).flat();

      const ok = results.filter((r) => r.ok);
      const failed = results.filter((r) => !r.ok);
      assert.equal(ok.length, 5, `expected 5 bookings, got ${ok.length}: ${JSON.stringify(failed.filter((f) => f.code !== ErrorCodes.SOLD_OUT))}`);
      assert.equal(failed.length, 19);
      assert.ok(failed.every((r) => r.code === ErrorCodes.SOLD_OUT), 'every loser is told SOLD_OUT, not a database error');
      assert.equal(new Set(ok.map((r) => r.reference)).size, 5, 'all references are unique');

      assert.equal(store.getTier(tier.id).sold, 5);
      assert.equal(store.listBookings({ eventId: event.id }).length, 5);
      assert.ok(store.inventoryAudit().every((row) => row.ok));
      store.close();
    } finally {
      tmp.cleanup();
    }
  });
});

describe('atomic booking operations', () => {
  const user = { id: 'chidi', role: 'attendee' };

  test('a rejected booking leaves no trace: no booking row and no seats taken', () => {
    const { store, event, tier } = seededStore({ capacity: 3 });
    const service = createBookingService({ store, clock: () => NOW, events: null });
    assert.throws(() => service.create(user, { eventId: event.id, tierId: tier.id, quantity: 4 }), (e) => e.code === ErrorCodes.SOLD_OUT);
    assert.throws(() => service.create(user, { eventId: event.id, tierId: tier.id, quantity: 11 }), (e) => e.code === ErrorCodes.VALIDATION_ERROR);
    assert.equal(store.getTier(tier.id).sold, 0);
    assert.equal(store.counts().bookings, 0);
  });

  test('expired holds release their seats exactly once, however often the sweep runs', () => {
    let now = NOW;
    const { store, event, tier } = seededStore({ capacity: 3 });
    const service = createBookingService({ store, clock: () => now, events: null });
    service.create(user, { eventId: event.id, tierId: tier.id, quantity: 2 });
    now = new Date(NOW.getTime() + 11 * 60_000); // 11 minutes later, never paid
    assert.equal(service.expireOverdue(), 2);
    assert.equal(service.expireOverdue(), 0);
    assert.equal(store.getTier(tier.id).sold, 0);
    assert.ok(store.inventoryAudit().every((row) => row.ok));
  });

  test('a declined card is still recorded, and the booking stays payable', () => {
    const { store, event, tier } = seededStore();
    const service = createBookingService({ store, clock: () => NOW, events: null });
    const booking = service.create(user, { eventId: event.id, tierId: tier.id, quantity: 1 });
    assert.throws(() => service.pay(user, booking.reference, { cardNumber: '4000000000000002' }), (e) => e.code === ErrorCodes.PAYMENT_DECLINED);
    assert.equal(store.listPayments(booking.reference).length, 1);
    const paid = service.pay(user, booking.reference, { cardNumber: '4242424242424242' });
    assert.equal(paid.booking.status, 'CONFIRMED');
    assert.throws(() => service.pay(user, booking.reference, { cardNumber: '4242424242424242' }), (e) => e.code === ErrorCodes.INVALID_STATE);
    assert.equal(store.listPayments(booking.reference).filter((p) => p.status === 'SUCCEEDED').length, 1);
  });
});
