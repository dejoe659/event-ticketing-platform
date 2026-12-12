import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { availableSeats, isSoldOut, reserveSeats, releaseSeats, updateTicketTier, createTicketTier, ErrorCodes } from '../../src/domain/index.js';
import { tier } from './helpers.js';

const code = (c) => (err) => err.code === c;

describe('ticket tiers and inventory', () => {
  test('prices must be whole kobo and capacity positive', () => {
    assert.throws(() => tier({ priceMinor: 2500.5 }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => tier({ priceMinor: -1 }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => tier({ capacity: 0 }), code(ErrorCodes.VALIDATION_ERROR));
    assert.equal(createTicketTier({ id: 'f', eventId: 'e', name: 'Free', priceMinor: 0, capacity: 1 }).priceMinor, 0);
  });

  test('reserving reduces available seats without changing the original tier', () => {
    const t = tier({ capacity: 3 });
    const after = reserveSeats(t, 2);
    assert.equal(availableSeats(after), 1);
    assert.equal(availableSeats(t), 3);
  });

  test('cannot reserve more than available: SOLD_OUT with details', () => {
    const t = reserveSeats(tier({ capacity: 3 }), 2);
    assert.throws(() => reserveSeats(t, 2), (err) => err.code === ErrorCodes.SOLD_OUT && err.details.available === 1);
    const full = reserveSeats(t, 1);
    assert.equal(isSoldOut(full), true);
    assert.throws(() => reserveSeats(full, 1), code(ErrorCodes.SOLD_OUT));
  });

  test('rejects zero, negative and fractional quantities', () => {
    for (const q of [0, -1, 1.5]) assert.throws(() => reserveSeats(tier(), q), code(ErrorCodes.VALIDATION_ERROR));
  });

  test('releasing returns seats but never more than were sold', () => {
    const t = reserveSeats(tier({ capacity: 3 }), 2);
    assert.equal(availableSeats(releaseSeats(t, 2)), 3);
    assert.throws(() => releaseSeats(t, 3), code(ErrorCodes.INVALID_STATE));
  });

  test('capacity cannot be reduced below seats sold', () => {
    const t = reserveSeats(tier({ capacity: 3 }), 2);
    assert.throws(() => updateTicketTier(t, { capacity: 1 }), code(ErrorCodes.VALIDATION_ERROR));
    assert.equal(updateTicketTier(t, { capacity: 5 }).capacity, 5);
  });
});
