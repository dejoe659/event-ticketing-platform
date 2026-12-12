import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BookingStatus, ErrorCodes, PAYMENT_HOLD_MINUTES, PaymentStatus, TEST_CARDS, availableSeats, cancelBooking,
  confirmBooking, createBooking, expireBooking, isPaymentOverdue, passesLuhn, simulatePayment,
} from '../../src/domain/index.js';
import { NOW, publishedEventWithTier } from './helpers.js';

const code = (c) => (err) => err.code === c;
const minutes = (n) => new Date(NOW.getTime() + n * 60_000);

function pendingBooking(tierOverrides = {}) {
  const { event, tier } = publishedEventWithTier({ capacity: 3, ...tierOverrides });
  return createBooking({ event, tier, attendeeId: 'ada', quantity: 2, reference: 'EVT-AAAAAAAA', now: NOW });
}

describe('payment deadline', () => {
  test('a new booking must be paid within the hold time', () => {
    const { booking } = pendingBooking();
    assert.equal(booking.paymentDueAt.getTime(), minutes(PAYMENT_HOLD_MINUTES).getTime());
    assert.equal(isPaymentOverdue(booking, minutes(9)), false);
    assert.equal(isPaymentOverdue(booking, minutes(10)), true);
  });

  test('confirming after the deadline fails with PAYMENT_EXPIRED', () => {
    const { booking } = pendingBooking();
    assert.throws(() => confirmBooking(booking, minutes(10)), code(ErrorCodes.PAYMENT_EXPIRED));
  });

  test('expiring releases the seats exactly once', () => {
    const made = pendingBooking();
    assert.equal(availableSeats(made.tier), 1);
    assert.throws(() => expireBooking({ ...made, now: minutes(5) }), code(ErrorCodes.INVALID_STATE));
    const expired = expireBooking({ ...made, now: minutes(11) });
    assert.equal(expired.booking.status, BookingStatus.EXPIRED);
    assert.equal(availableSeats(expired.tier), 3);
    assert.throws(() => expireBooking({ ...expired, now: minutes(12) }), code(ErrorCodes.INVALID_STATE));
    // Cancelling an expired booking would release the seats a second time.
    assert.throws(() => cancelBooking({ ...expired, now: minutes(12) }), code(ErrorCodes.INVALID_STATE));
  });

  test('a confirmed booking never expires', () => {
    const made = pendingBooking();
    const confirmed = confirmBooking(made.booking, minutes(1));
    assert.equal(isPaymentOverdue(confirmed, minutes(60)), false);
  });
});

describe('simulated payments', () => {
  test('Luhn check accepts real-looking numbers and rejects typos', () => {
    assert.ok(passesLuhn(TEST_CARDS.SUCCESS));
    assert.ok(passesLuhn(TEST_CARDS.DECLINE));
    assert.equal(passesLuhn('4242424242424241'), false);
  });

  test('success card pays the booking total and keeps only the last 4 digits', () => {
    const { booking } = pendingBooking();
    const p = simulatePayment({ id: 'pay-1', booking, cardNumber: '4242 4242 4242 4242', now: minutes(1) });
    assert.equal(p.status, PaymentStatus.SUCCEEDED);
    assert.equal(p.amountMinor, booking.totalMinor);
    assert.equal(p.cardLast4, '4242');
    assert.ok(!JSON.stringify(p).includes('4242424242424242'));
  });

  test('decline card gives a DECLINED record', () => {
    const { booking } = pendingBooking();
    assert.equal(simulatePayment({ id: 'p', booking, cardNumber: TEST_CARDS.DECLINE, now: NOW }).status, PaymentStatus.DECLINED);
  });

  test('bad card numbers are validation errors', () => {
    const { booking } = pendingBooking();
    for (const cardNumber of [undefined, '', '1234', '4242424242424241', 'abcd efgh ijkl mnop', 4242424242424242]) {
      assert.throws(() => simulatePayment({ id: 'p', booking, cardNumber, now: NOW }), code(ErrorCodes.VALIDATION_ERROR), String(cardNumber));
    }
  });

  test('free bookings need no card', () => {
    const { booking } = pendingBooking({ priceMinor: 0 });
    const p = simulatePayment({ id: 'p', booking, now: NOW });
    assert.equal(p.status, PaymentStatus.SUCCEEDED);
    assert.equal(p.method, 'free');
  });

  test('cannot pay twice, or after the deadline', () => {
    const { booking } = pendingBooking();
    const confirmed = confirmBooking(booking, NOW);
    assert.throws(() => simulatePayment({ id: 'p', booking: confirmed, cardNumber: TEST_CARDS.SUCCESS, now: NOW }), code(ErrorCodes.INVALID_STATE));
    assert.throws(() => simulatePayment({ id: 'p', booking, cardNumber: TEST_CARDS.SUCCESS, now: minutes(10) }), code(ErrorCodes.PAYMENT_EXPIRED));
  });
});
