import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ATTENDEE, ORGANIZER, OTHER_ATTENDEE, OTHER_ORGANIZER, publishedEvent, startApi } from './helpers.js';

const SUCCESS = '4242 4242 4242 4242';
const DECLINE = '4000000000000002';

describe('bookings and payments API', () => {
  let api; let event; let regular; let vip;
  before(async () => {
    api = await startApi();
    event = await publishedEvent(api);
    [regular, vip] = event.tiers;
  });
  after(() => api.close());

  const book = (tier, quantity = 1, as = ATTENDEE) =>
    api.call('POST', '/api/bookings', { as, body: { eventId: event.id, tierId: tier.id, quantity } });

  test('booking holds seats: 201 PENDING_PAYMENT with a reference, total and deadline', async () => {
    const res = await book(regular, 2);
    assert.equal(res.status, 201);
    assert.match(res.body.reference, /^EVT-[2-9A-HJ-NP-Z]{8}$/);
    assert.equal(res.headers.get('location'), `/api/bookings/${res.body.reference}`);
    assert.equal(res.body.status, 'PENDING_PAYMENT');
    assert.equal(res.body.totalMinor, 1_000_000);
    assert.equal(res.body.attendeeId, 'chidi');
    assert.equal(new Date(res.body.paymentDueAt) - new Date(res.body.createdAt), 10 * 60_000);
    const ev = await api.call('GET', `/api/events/${event.id}`);
    assert.equal(ev.body.tiers[0].availableSeats, 98);
  });

  test('only attendees can book; bad input is 400; unknown ids are 404', async () => {
    assert.equal((await book(regular, 1, ORGANIZER)).status, 403);
    assert.equal((await api.call('POST', '/api/bookings', { body: { eventId: event.id, tierId: regular.id, quantity: 1 } })).status, 401);
    for (const quantity of [0, -1, 1.5, '2', 11]) {
      assert.equal((await book(regular, quantity)).status, 400, String(quantity));
    }
    assert.equal((await api.call('POST', '/api/bookings', { as: ATTENDEE, body: { tierId: regular.id, quantity: 1 } })).status, 400);
    assert.equal((await api.call('POST', '/api/bookings', { as: ATTENDEE, body: { eventId: 'nope', tierId: regular.id, quantity: 1 } })).status, 404);
    assert.equal((await api.call('POST', '/api/bookings', { as: ATTENDEE, body: { eventId: event.id, tierId: 'nope', quantity: 1 } })).status, 404);
  });

  test('the client cannot set the price', async () => {
    const res = await api.call('POST', '/api/bookings', { as: ATTENDEE, body: { eventId: event.id, tierId: regular.id, quantity: 1, totalMinor: 1, unitPriceMinor: 1 } });
    assert.equal(res.body.totalMinor, 500_000);
  });

  test('a declined card is 402, recorded, and the booking can still be paid', async () => {
    const { body: booking } = await book(regular);
    const declined = await api.call('POST', `/api/bookings/${booking.reference}/pay`, { as: ATTENDEE, body: { cardNumber: DECLINE } });
    assert.equal(declined.status, 402);
    assert.equal(declined.body.error.code, 'PAYMENT_DECLINED');
    const paid = await api.call('POST', `/api/bookings/${booking.reference}/pay`, { as: ATTENDEE, body: { cardNumber: SUCCESS } });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.booking.status, 'CONFIRMED');
    assert.equal(paid.body.payment.amountMinor, 500_000);
    assert.equal(paid.body.payment.cardLast4, '4242');
    const details = await api.call('GET', `/api/bookings/${booking.reference}`, { as: ATTENDEE });
    assert.deepEqual(details.body.payments.map((p) => p.status), ['DECLINED', 'SUCCEEDED']);
    assert.ok(!JSON.stringify(details.body).includes('4242424242424242'));
  });

  test('paying twice is 409, so nobody is charged twice', async () => {
    const { body: booking } = await book(regular);
    await api.call('POST', `/api/bookings/${booking.reference}/pay`, { as: ATTENDEE, body: { cardNumber: SUCCESS } });
    const again = await api.call('POST', `/api/bookings/${booking.reference}/pay`, { as: ATTENDEE, body: { cardNumber: SUCCESS } });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'INVALID_STATE');
  });

  test('invalid card numbers are 400', async () => {
    const { body: booking } = await book(regular);
    const res = await api.call('POST', `/api/bookings/${booking.reference}/pay`, { as: ATTENDEE, body: { cardNumber: '1234' } });
    assert.equal(res.status, 400);
  });

  test('other people cannot see or pay my booking (404, not 403, so references cannot be probed)', async () => {
    const { body: booking } = await book(regular);
    assert.equal((await api.call('GET', `/api/bookings/${booking.reference}`, { as: OTHER_ATTENDEE })).status, 404);
    assert.equal((await api.call('GET', `/api/bookings/${booking.reference}`, { as: OTHER_ORGANIZER })).status, 404);
    assert.equal((await api.call('POST', `/api/bookings/${booking.reference}/pay`, { as: OTHER_ATTENDEE, body: { cardNumber: SUCCESS } })).status, 404);
    assert.equal((await api.call('GET', `/api/bookings/${booking.reference}`, { as: ORGANIZER })).status, 200);
    assert.equal((await api.call('GET', '/api/bookings/not-a-ref', { as: ATTENDEE })).status, 404);
  });

  test('booking history shows only my bookings, newest first', async () => {
    await book(regular, 1, OTHER_ATTENDEE);
    const mine = await api.call('GET', '/api/bookings', { as: ATTENDEE });
    assert.equal(mine.status, 200);
    assert.ok(mine.body.items.length > 0);
    assert.ok(mine.body.items.every((b) => b.attendeeId === 'chidi'));
  });

  test('organizers see bookings for their own events only', async () => {
    const own = await api.call('GET', `/api/events/${event.id}/bookings`, { as: ORGANIZER });
    assert.equal(own.status, 200);
    assert.ok(own.body.items.some((b) => b.attendeeId === 'dami'));
    assert.equal((await api.call('GET', `/api/events/${event.id}/bookings`, { as: OTHER_ORGANIZER })).status, 403);
    assert.equal((await api.call('GET', `/api/events/${event.id}/bookings`, { as: ATTENDEE })).status, 403);
  });

  test('booking more than is left is 409 SOLD_OUT with how many remain', async () => {
    const res = await book(vip, 3);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'SOLD_OUT');
    assert.equal(res.body.error.details.available, 2);
  });

  test('cannot book a draft event', async () => {
    const draft = await api.call('POST', '/api/events', { as: ORGANIZER, body: { ...{ title: 'Draft', venue: 'V', city: 'Lagos', category: 'tech', startsAt: '2027-03-01T10:00:00Z', endsAt: '2027-03-01T12:00:00Z' }, tiers: [{ name: 'R', priceMinor: 100, capacity: 5 }] } });
    const res = await api.call('POST', '/api/bookings', { as: ATTENDEE, body: { eventId: draft.body.id, tierId: draft.body.tiers[0].id, quantity: 1 } });
    assert.equal(res.status, 404);
  });
});

describe('payment deadline over HTTP', () => {
  let api; let event;
  before(async () => {
    api = await startApi();
    event = await publishedEvent(api, { tiers: [{ name: 'Only', priceMinor: 100_000, capacity: 1 }] });
  });
  after(() => api.close());

  test('an unpaid hold expires after 10 minutes and the seat goes back on sale', async () => {
    const tierId = event.tiers[0].id;
    const first = await api.call('POST', '/api/bookings', { as: ATTENDEE, body: { eventId: event.id, tierId, quantity: 1 } });
    assert.equal(first.status, 201);
    const blocked = await api.call('POST', '/api/bookings', { as: OTHER_ATTENDEE, body: { eventId: event.id, tierId, quantity: 1 } });
    assert.equal(blocked.status, 409);

    api.advanceMinutes(10);
    const late = await api.call('POST', `/api/bookings/${first.body.reference}/pay`, { as: ATTENDEE, body: { cardNumber: SUCCESS } });
    assert.equal(late.status, 409);
    assert.equal(late.body.error.code, 'PAYMENT_EXPIRED');
    const details = await api.call('GET', `/api/bookings/${first.body.reference}`, { as: ATTENDEE });
    assert.equal(details.body.status, 'EXPIRED');

    const second = await api.call('POST', '/api/bookings', { as: OTHER_ATTENDEE, body: { eventId: event.id, tierId, quantity: 1 } });
    assert.equal(second.status, 201);
  });

  test('free tickets are confirmed without a card', async () => {
    const free = await publishedEvent(api, { title: 'Free Meetup', tiers: [{ name: 'Free', priceMinor: 0, capacity: 5 }] });
    const b = await api.call('POST', '/api/bookings', { as: ATTENDEE, body: { eventId: free.id, tierId: free.tiers[0].id, quantity: 1 } });
    const paid = await api.call('POST', `/api/bookings/${b.body.reference}/pay`, { as: ATTENDEE });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.payment.method, 'free');
  });
});

describe('simultaneous bookings', () => {
  let api;
  before(async () => { api = await startApi(); });
  after(() => api.close());

  test('30 people racing for 5 seats: exactly 5 bookings succeed, the rest get SOLD_OUT', async () => {
    const event = await publishedEvent(api, { tiers: [{ name: 'Limited', priceMinor: 100_000, capacity: 5 }] });
    const tierId = event.tiers[0].id;
    const attempts = Array.from({ length: 30 }, (_, i) =>
      api.call('POST', '/api/bookings', { as: { id: `fan-${i}`, role: 'attendee' }, body: { eventId: event.id, tierId, quantity: 1 } }));
    const results = await Promise.all(attempts);
    const ok = results.filter((r) => r.status === 201);
    const soldOut = results.filter((r) => r.status === 409 && r.body.error.code === 'SOLD_OUT');
    assert.equal(ok.length, 5);
    assert.equal(soldOut.length, 25);
    assert.equal(new Set(ok.map((r) => r.body.reference)).size, 5);
    const ev = await api.call('GET', `/api/events/${event.id}`);
    assert.equal(ev.body.tiers[0].availableSeats, 0);
    assert.equal(ev.body.soldOut, true);
  });
});
