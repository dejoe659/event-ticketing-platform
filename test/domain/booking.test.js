import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createBooking, confirmBooking, cancelBooking, availableSeats, BookingStatus, ErrorCodes,
  generateBookingReference, generateUniqueBookingReference, isValidBookingReference, formatNaira,
} from '../../src/domain/index.js';
import { NOW, days, draftEvent, publishedEventWithTier, sequenceRandom } from './helpers.js';

const code = (c) => (err) => err.code === c;
const REF_A = 'EVT-AAAAAAAA';
const REF_B = 'EVT-BBBBBBBB';

describe('booking references', () => {
  test('have the EVT-XXXXXXXX format without ambiguous characters', () => {
    const ref = generateBookingReference(sequenceRandom());
    assert.equal(ref, 'EVT-23456789');
    assert.ok(isValidBookingReference(ref));
    assert.equal(isValidBookingReference('EVT-0O1IL000'), false);
  });

  test('unique generation retries when a reference is taken', () => {
    const taken = new Set(['EVT-23456789']);
    const ref = generateUniqueBookingReference(sequenceRandom(), (r) => taken.has(r));
    assert.ok(!taken.has(ref));
    assert.throws(() => generateUniqueBookingReference(() => 0, () => true), code(ErrorCodes.DUPLICATE));
  });
});

describe('money', () => {
  test('formats kobo as naira for display', () => {
    assert.equal(formatNaira(0), 'NGN 0.00');
    assert.equal(formatNaira(5), 'NGN 0.05');
    assert.equal(formatNaira(123456789), 'NGN 1,234,567.89');
  });
});

describe('bookings', () => {
  test('booking reserves seats and totals in kobo', () => {
    const { event, tier } = publishedEventWithTier({ priceMinor: 250_050, capacity: 3 });
    const { booking, tier: after } = createBooking({ event, tier, attendeeId: 'ada', quantity: 2, reference: REF_A, now: NOW });
    assert.equal(booking.status, BookingStatus.PENDING_PAYMENT);
    assert.equal(booking.totalMinor, 500_100);
    assert.equal(formatNaira(booking.totalMinor), 'NGN 5,001.00');
    assert.equal(availableSeats(after), 1);
  });

  test('only one booking can claim the last seat', () => {
    const { event, tier } = publishedEventWithTier({ capacity: 1 });
    const first = createBooking({ event, tier, attendeeId: 'ada', quantity: 1, reference: REF_A, now: NOW });
    assert.throws(
      () => createBooking({ event, tier: first.tier, attendeeId: 'bayo', quantity: 1, reference: REF_B, now: NOW }),
      code(ErrorCodes.SOLD_OUT),
    );
  });

  test('cannot book drafts, started events, foreign tiers, too many tickets or bad references', () => {
    const { event, tier } = publishedEventWithTier({ capacity: 50 });
    const args = { event, tier, attendeeId: 'ada', quantity: 1, reference: REF_A, now: NOW };
    assert.throws(() => createBooking({ ...args, event: draftEvent() }), code(ErrorCodes.EVENT_NOT_PUBLISHED));
    assert.throws(() => createBooking({ ...args, now: days(30) }), code(ErrorCodes.EVENT_NOT_PUBLISHED));
    assert.throws(() => createBooking({ ...args, tier: { ...tier, eventId: 'other' } }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => createBooking({ ...args, quantity: 11 }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => createBooking({ ...args, reference: 'bad' }), code(ErrorCodes.VALIDATION_ERROR));
  });

  test('confirm only from PENDING_PAYMENT', () => {
    const { event, tier } = publishedEventWithTier();
    const { booking } = createBooking({ event, tier, attendeeId: 'ada', quantity: 1, reference: REF_A, now: NOW });
    const confirmed = confirmBooking(booking, NOW);
    assert.equal(confirmed.status, BookingStatus.CONFIRMED);
    assert.throws(() => confirmBooking(confirmed, NOW), code(ErrorCodes.INVALID_STATE));
  });

  test('cancelling releases seats exactly once', () => {
    const { event, tier } = publishedEventWithTier({ capacity: 3 });
    const made = createBooking({ event, tier, attendeeId: 'ada', quantity: 2, reference: REF_A, now: NOW });
    const confirmed = confirmBooking(made.booking, NOW);
    const cancelled = cancelBooking({ booking: confirmed, tier: made.tier, now: NOW });
    assert.equal(cancelled.booking.status, BookingStatus.CANCELLED);
    assert.equal(availableSeats(cancelled.tier), 3);
    assert.throws(() => cancelBooking({ booking: cancelled.booking, tier: cancelled.tier, now: NOW }), code(ErrorCodes.ALREADY_CANCELLED));
    assert.equal(availableSeats(cancelled.tier), 3);
  });
});
