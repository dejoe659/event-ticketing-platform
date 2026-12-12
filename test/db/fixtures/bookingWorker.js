/**
 * One "server process" for the concurrency test. It opens its OWN connection
 * to the shared database file, waits for the start signal so every worker
 * fires at the same moment, then tries to book.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { createSqliteStore } from '../../../src/state/sqliteStore.js';
import { createBookingService } from '../../../src/services/bookingService.js';

const { path, eventId, tierId, attempts, nowMs, startSignal, workerIndex } = workerData;
const store = createSqliteStore({ path });
const bookings = createBookingService({ store, clock: () => new Date(nowMs), events: null });

parentPort.postMessage({ ready: true });
Atomics.wait(new Int32Array(startSignal), 0, 0); // block until the main thread flips the flag

const results = [];
for (let i = 0; i < attempts; i += 1) {
  try {
    const b = bookings.create({ id: `attendee-${workerIndex}-${i}`, role: 'attendee' }, { eventId, tierId, quantity: 1 });
    results.push({ ok: true, reference: b.reference });
  } catch (err) {
    results.push({ ok: false, code: err.code ?? err.message });
  }
}
store.close();
parentPort.postMessage({ done: true, results });
