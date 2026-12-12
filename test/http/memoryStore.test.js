import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../../src/state/memoryStore.js';
import { draftEvent, tier } from '../domain/helpers.js';

test('stores and replaces events, tiers and bookings', () => {
  const store = createMemoryStore();
  const ev = store.saveEvent(draftEvent());
  store.saveTier(tier());
  store.saveTier(tier({ id: 'tier-other', eventId: 'evt-2' }));
  assert.equal(store.getEvent('evt-1'), ev);
  assert.equal(store.getEvent('missing'), null);
  assert.equal(store.listTiers('evt-1').length, 1);
  assert.equal(store.listTiers().length, 2);

  store.saveEvent({ ...ev, title: 'Renamed' });
  assert.equal(store.getEvent('evt-1').title, 'Renamed');
  assert.deepEqual(store.counts(), { events: 1, tiers: 2, bookings: 0, payments: 0 });
});

test('each store is independent, so tests never share state', () => {
  const a = createMemoryStore();
  const b = createMemoryStore();
  a.saveEvent(draftEvent());
  assert.equal(b.listEvents().length, 0);
});
