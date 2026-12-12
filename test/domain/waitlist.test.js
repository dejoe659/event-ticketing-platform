import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createWaitlist, joinWaitlist, leaveWaitlist, waitlistPosition, peekWaitlist, dequeueWaitlist, waitlistSize, ErrorCodes } from '../../src/domain/index.js';
import { NOW } from './helpers.js';

const code = (c) => (err) => err.code === c;
const withPeople = (...ids) => ids.reduce((w, id) => joinWaitlist(w, { attendeeId: id, now: NOW }), createWaitlist('tier-1'));

describe('waitlist (FIFO)', () => {
  test('keeps join order even with identical timestamps', () => {
    const w = withPeople('chidi', 'dayo', 'emeka');
    assert.equal(waitlistPosition(w, 'chidi'), 1);
    assert.equal(waitlistPosition(w, 'emeka'), 3);
    assert.equal(waitlistPosition(w, 'nobody'), null);
    assert.equal(peekWaitlist(w).attendeeId, 'chidi');
  });

  test('dequeue serves the longest-waiting person first', () => {
    const w = withPeople('chidi', 'dayo');
    let r = dequeueWaitlist(w);
    assert.equal(r.entry.attendeeId, 'chidi');
    r = dequeueWaitlist(r.waitlist);
    assert.equal(r.entry.attendeeId, 'dayo');
    assert.equal(waitlistSize(r.waitlist), 0);
    assert.throws(() => dequeueWaitlist(r.waitlist), code(ErrorCodes.NOT_FOUND));
    assert.equal(waitlistSize(w), 2, 'original waitlist unchanged');
  });

  test('rejects duplicates', () => {
    assert.throws(() => joinWaitlist(withPeople('chidi'), { attendeeId: 'chidi', now: NOW }), code(ErrorCodes.ALREADY_ON_WAITLIST));
  });

  test('leaving moves everyone behind up, and rejoining goes to the back', () => {
    let w = leaveWaitlist(withPeople('chidi', 'dayo', 'emeka'), 'chidi');
    assert.equal(waitlistPosition(w, 'dayo'), 1);
    w = joinWaitlist(w, { attendeeId: 'chidi', now: NOW });
    assert.equal(waitlistPosition(w, 'chidi'), 3);
    assert.throws(() => leaveWaitlist(w, 'nobody'), code(ErrorCodes.NOT_FOUND));
  });
});
