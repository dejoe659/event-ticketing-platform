import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { updateEvent, publishEvent, cancelEvent, isBookable, EventStatus, ErrorCodes } from '../../src/domain/index.js';
import { NOW, days, draftEvent, tier } from './helpers.js';

const code = (c) => (err) => err.code === c;

describe('events', () => {
  test('new events start as drafts', () => {
    const e = draftEvent();
    assert.equal(e.status, EventStatus.DRAFT);
    assert.equal(e.publishedAt, null);
    assert.ok(Object.isFrozen(e));
  });

  test('rejects missing title, unknown category, bad dates and end before start', () => {
    assert.throws(() => draftEvent({ title: '  ' }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => draftEvent({ category: 'parties' }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => draftEvent({ endsAt: days(29) }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => draftEvent({ startsAt: 'not a date' }), code(ErrorCodes.VALIDATION_ERROR));
  });

  test('editing returns a new event and keeps the original', () => {
    const e = draftEvent();
    const edited = updateEvent(e, { title: 'Abuja Tech Summit', city: 'Abuja' });
    assert.equal(edited.title, 'Abuja Tech Summit');
    assert.equal(e.title, 'Lagos Tech Summit');
  });

  test('cannot edit unknown fields or cancelled events', () => {
    assert.throws(() => updateEvent(draftEvent(), { status: 'published' }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => updateEvent(cancelEvent(draftEvent()), { title: 'x' }), code(ErrorCodes.INVALID_STATE));
  });

  test('publishing needs a tier and a future start, and happens once', () => {
    const e = draftEvent();
    assert.throws(() => publishEvent(e, [], NOW), code(ErrorCodes.INVALID_STATE));
    assert.throws(() => publishEvent(e, [tier({ eventId: 'other' })], NOW), code(ErrorCodes.INVALID_STATE));
    assert.throws(() => publishEvent(e, [tier()], days(40)), code(ErrorCodes.INVALID_STATE));
    const published = publishEvent(e, [tier()], NOW);
    assert.equal(published.status, EventStatus.PUBLISHED);
    assert.deepEqual(published.publishedAt, NOW);
    assert.throws(() => publishEvent(published, [tier()], NOW), code(ErrorCodes.INVALID_STATE));
  });

  test('only published, future events are bookable', () => {
    const e = draftEvent();
    assert.equal(isBookable(e, NOW), false);
    const p = publishEvent(e, [tier()], NOW);
    assert.equal(isBookable(p, NOW), true);
    assert.equal(isBookable(p, days(31)), false);
    assert.throws(() => cancelEvent(cancelEvent(p)), code(ErrorCodes.ALREADY_CANCELLED));
  });
});
