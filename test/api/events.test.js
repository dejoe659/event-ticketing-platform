import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ATTENDEE, ORGANIZER, OTHER_ORGANIZER, eventBody, publishedEvent, startApi } from './helpers.js';

describe('events API', () => {
  let api;
  before(async () => { api = await startApi(); });
  after(() => api.close());

  describe('POST /api/events', () => {
    test('an organizer creates a draft with tiers: 201 + Location', async () => {
      const res = await api.call('POST', '/api/events', { as: ORGANIZER, body: eventBody() });
      assert.equal(res.status, 201);
      assert.equal(res.headers.get('location'), `/api/events/${res.body.id}`);
      assert.equal(res.body.status, 'draft');
      assert.equal(res.body.organizerId, 'org-ada');
      assert.equal(res.body.tiers.length, 2);
      assert.equal(res.body.minPriceMinor, 500_000);
      assert.equal(res.body.tiers[0].sold, 0); // owners see sold counts
    });

    test('the organizer comes from the identity, not the body', async () => {
      const res = await api.call('POST', '/api/events', { as: ORGANIZER, body: eventBody({ organizerId: 'someone-else' }) });
      assert.equal(res.body.organizerId, 'org-ada');
    });

    test('no identity is 401; attendees are 403', async () => {
      assert.equal((await api.call('POST', '/api/events', { body: eventBody() })).status, 401);
      const res = await api.call('POST', '/api/events', { as: ATTENDEE, body: eventBody() });
      assert.equal(res.status, 403);
      assert.equal(res.body.error.code, 'FORBIDDEN');
    });

    test('invalid fields are 400 VALIDATION_ERROR naming the field', async () => {
      const cases = [
        [{ title: '' }, 'title'],
        [{ category: 'parties' }, 'category'],
        [{ startsAt: 'not a date' }, 'startsAt'],
        [{ endsAt: '2027-01-15T08:00:00Z' }, 'endsAt'],
        [{ tiers: 'VIP' }, 'tiers'],
        [{ tiers: [{ name: 'Regular', priceMinor: 5000.5, capacity: 10 }] }, 'priceMinor'],
        [{ tiers: [{ name: 'Regular', priceMinor: 5000, capacity: 0 }] }, 'capacity'],
      ];
      for (const [override, field] of cases) {
        const res = await api.call('POST', '/api/events', { as: ORGANIZER, body: eventBody(override) });
        assert.equal(res.status, 400, JSON.stringify(override));
        assert.equal(res.body.error.code, 'VALIDATION_ERROR');
        assert.equal(res.body.error.details.field, field);
      }
    });

    test('a bad tier saves nothing (no half-created event)', async () => {
      const before = (await api.call('GET', '/api/organizer/events', { as: ORGANIZER })).body.items.length;
      await api.call('POST', '/api/events', { as: ORGANIZER, body: eventBody({ tiers: [{ name: 'A', priceMinor: 1, capacity: 1 }, { name: '' }] }) });
      const afterCount = (await api.call('GET', '/api/organizer/events', { as: ORGANIZER })).body.items.length;
      assert.equal(afterCount, before);
    });
  });

  describe('drafts, editing and publishing', () => {
    let id;
    before(async () => {
      id = (await api.call('POST', '/api/events', { as: ORGANIZER, body: eventBody({ title: 'Draft Jazz', tiers: [] }) })).body.id;
    });

    test('drafts are hidden from the public and other organizers (404)', async () => {
      assert.equal((await api.call('GET', `/api/events/${id}`)).status, 404);
      assert.equal((await api.call('GET', `/api/events/${id}`, { as: OTHER_ORGANIZER })).status, 404);
      assert.equal((await api.call('GET', `/api/events/${id}`, { as: ORGANIZER })).status, 200);
      const search = await api.call('GET', '/api/events?q=draft%20jazz');
      assert.equal(search.body.total, 0);
    });

    test('publishing without tiers is 409 INVALID_STATE', async () => {
      const res = await api.call('POST', `/api/events/${id}/publish`, { as: ORGANIZER });
      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, 'INVALID_STATE');
    });

    test('the owner adds a tier, edits the event, then publishes', async () => {
      const tier = await api.call('POST', `/api/events/${id}/tiers`, { as: ORGANIZER, body: { name: 'Standard', priceMinor: 300_000, capacity: 50 } });
      assert.equal(tier.status, 201);
      const edited = await api.call('PATCH', `/api/events/${id}`, { as: ORGANIZER, body: { title: 'Jazz Night', city: 'Abuja' } });
      assert.equal(edited.status, 200);
      assert.equal(edited.body.title, 'Jazz Night');
      const published = await api.call('POST', `/api/events/${id}/publish`, { as: ORGANIZER });
      assert.equal(published.status, 200);
      assert.equal(published.body.status, 'published');
      assert.equal(published.body.bookable, true);
    });

    test('publishing twice is 409', async () => {
      assert.equal((await api.call('POST', `/api/events/${id}/publish`, { as: ORGANIZER })).status, 409);
    });

    test('other organizers cannot edit, publish or add tiers (403)', async () => {
      assert.equal((await api.call('PATCH', `/api/events/${id}`, { as: OTHER_ORGANIZER, body: { title: 'Mine now' } })).status, 403);
      assert.equal((await api.call('POST', `/api/events/${id}/tiers`, { as: OTHER_ORGANIZER, body: { name: 'X', priceMinor: 1, capacity: 1 } })).status, 403);
    });

    test('editing fields that are not editable is 400', async () => {
      const res = await api.call('PATCH', `/api/events/${id}`, { as: ORGANIZER, body: { status: 'cancelled' } });
      assert.equal(res.status, 400);
    });

    test('prices are locked after publishing, capacity can still grow', async () => {
      const ev = (await api.call('GET', `/api/events/${id}`, { as: ORGANIZER })).body;
      const tierId = ev.tiers[0].id;
      const price = await api.call('PATCH', `/api/events/${id}/tiers/${tierId}`, { as: ORGANIZER, body: { priceMinor: 1 } });
      assert.equal(price.status, 409);
      const cap = await api.call('PATCH', `/api/events/${id}/tiers/${tierId}`, { as: ORGANIZER, body: { capacity: 80 } });
      assert.equal(cap.status, 200);
      assert.equal(cap.body.capacity, 80);
    });

    test('the public sees the published event without sold counts', async () => {
      const res = await api.call('GET', `/api/events/${id}`);
      assert.equal(res.status, 200);
      assert.equal(res.body.title, 'Jazz Night');
      assert.equal(res.body.tiers[0].sold, undefined);
      assert.equal(res.body.tiers[0].availableSeats, 80);
    });
  });

  describe('GET /api/events (search)', () => {
    before(async () => {
      await publishedEvent(api, { title: 'Gospel Concert', category: 'religion', startsAt: '2027-02-01T18:00:00Z', endsAt: '2027-02-01T22:00:00Z', tiers: [{ name: 'Regular', priceMinor: 200_000, capacity: 10 }] });
      await publishedEvent(api, { title: 'Open Source Meetup', city: 'Enugu', startsAt: '2026-12-20T10:00:00Z', endsAt: '2026-12-20T14:00:00Z', tiers: [{ name: 'Free', priceMinor: 0, capacity: 30 }] });
    });

    test('query parameters go straight into Build 2 search', async () => {
      const res = await api.call('GET', '/api/events?category=religion');
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.items.map((e) => e.title), ['Gospel Concert']);
      const cheap = await api.call('GET', '/api/events?sort=price_asc&pageSize=1');
      assert.equal(cheap.body.items[0].title, 'Open Source Meetup');
      assert.equal(cheap.body.pageSize, 1);
      assert.ok(cheap.body.totalPages >= 2);
    });

    test('bad query parameters are 400', async () => {
      for (const q of ['sort=random', 'minPriceMinor=-5', 'pageSize=500', 'dateFrom=yesterday']) {
        const res = await api.call('GET', `/api/events?${q}`);
        assert.equal(res.status, 400, q);
      }
    });

    test('GET /api/events/discover returns upcoming events and filter counts', async () => {
      const res = await api.call('GET', '/api/events/discover');
      assert.equal(res.status, 200);
      assert.ok(res.body.upcoming.length >= 2);
      assert.ok(res.body.categories.some((c) => c.value === 'religion'));
    });

    test('unknown event id is 404', async () => {
      const res = await api.call('GET', '/api/events/does-not-exist');
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    });
  });

  test('invalid identity headers are 401', async () => {
    const res = await api.call('GET', '/api/organizer/events', { headers: { 'X-User-Id': 'ada', 'X-User-Role': 'admin' } });
    assert.equal(res.status, 401);
    const bad = await api.call('GET', '/api/organizer/events', { headers: { 'X-User-Id': '<script>', 'X-User-Role': 'organizer' } });
    assert.equal(bad.status, 401);
  });
});
