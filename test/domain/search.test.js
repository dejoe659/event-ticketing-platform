import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { searchEvents, discoverEvents, parseSearchQuery, summarizeEvent, normalizeText, sortSummaries, ErrorCodes, MAX_PAGE_SIZE } from '../../src/domain/index.js';
import { catalogue } from './searchFixtures.js';
import { days } from './helpers.js';

const { events, tiers, at } = catalogue();
const ids = (result) => result.items.map((e) => e.id);
const search = (q) => searchEvents(events, tiers, q, at);
const code = (c) => (err) => err.code === c;

describe('discoverability', () => {
  test('drafts and events that already started are never returned', () => {
    const all = ids(search({}));
    assert.ok(!all.includes('e-draft'));
    assert.ok(!all.includes('e-past'));
    assert.equal(all.length, 4);
  });

  test('default sort is soonest first', () => {
    assert.deepEqual(ids(search({})), ['e-jazz', 'e-free', 'e-summit', 'e-gospel']);
  });
});

describe('text search', () => {
  test('matches title, description, venue and city, ignoring case and accents', () => {
    assert.deepEqual(ids(search({ q: 'SUMMIT' })), ['e-summit']);
    assert.deepEqual(ids(search({ q: 'cloud' })), ['e-summit']);
    assert.deepEqual(ids(search({ q: 'cafe lumiere' })), ['e-jazz']);
    assert.deepEqual(ids(search({ q: 'enugu' })), ['e-free']);
  });

  test('every word must match (AND) and blank queries return everything', () => {
    assert.deepEqual(ids(search({ q: 'lagos tech' })), ['e-summit']);
    assert.deepEqual(ids(search({ q: 'lagos jazz' })), []);
    assert.equal(search({ q: '   ' }).total, 4);
  });

  test('text search never leaks drafts', () => {
    assert.deepEqual(ids(search({ q: 'secret' })), []);
  });
});

describe('filters', () => {
  test('category and city (city is case-insensitive)', () => {
    assert.deepEqual(ids(search({ category: 'music' })), ['e-jazz']);
    assert.deepEqual(ids(search({ city: 'LAGOS' })), ['e-summit', 'e-gospel']);
    assert.deepEqual(ids(search({ category: 'tech', city: 'Lagos' })), ['e-summit']);
  });

  test('date range; a plain dateTo includes that whole day', () => {
    assert.deepEqual(ids(search({ dateFrom: days(10), dateTo: days(40) })), ['e-free', 'e-summit']);
    const dayOfJazz = days(5).toISOString().slice(0, 10);
    assert.deepEqual(ids(search({ dateTo: dayOfJazz })), ['e-jazz']);
  });

  test('price range matches events with at least one tier in range, free included', () => {
    assert.deepEqual(ids(search({ maxPriceMinor: 0 })), ['e-free']);
    assert.deepEqual(ids(search({ minPriceMinor: 900_000, maxPriceMinor: 1_000_000 })), ['e-gospel']);
    assert.deepEqual(ids(search({ minPriceMinor: '2000000' })), ['e-summit']);
  });

  test('availableOnly hides sold-out events', () => {
    assert.ok(ids(search({})).includes('e-jazz'));
    assert.ok(!ids(search({ availableOnly: 'true' })).includes('e-jazz'));
  });

  test('filters combine with text search', () => {
    assert.deepEqual(ids(search({ q: 'concert', city: 'lagos', maxPriceMinor: 200_000 })), ['e-gospel']);
  });
});

describe('sorting', () => {
  test('price ascending and descending use the cheapest tier', () => {
    assert.deepEqual(ids(search({ sort: 'price_asc' })), ['e-free', 'e-gospel', 'e-jazz', 'e-summit']);
    assert.deepEqual(ids(search({ sort: 'price_desc' })), ['e-summit', 'e-jazz', 'e-gospel', 'e-free']);
  });

  test('date descending, title and newest-published', () => {
    assert.deepEqual(ids(search({ sort: 'date_desc' })), ['e-gospel', 'e-summit', 'e-free', 'e-jazz']);
    assert.deepEqual(ids(search({ sort: 'title_asc' })), ['e-gospel', 'e-jazz', 'e-summit', 'e-free']);
    assert.deepEqual(ids(search({ sort: 'newest' })), ['e-jazz', 'e-free', 'e-summit', 'e-gospel']);
  });

  test('ties are broken by date then id so order is stable', () => {
    const a = { id: 'b', title: 'Same', startsAt: days(1), minPriceMinor: 100, publishedAt: null };
    const b = { id: 'a', title: 'Same', startsAt: days(1), minPriceMinor: 100, publishedAt: null };
    assert.deepEqual(sortSummaries([a, b], 'price_asc').map((s) => s.id), ['a', 'b']);
    assert.deepEqual(sortSummaries([b, a], 'price_asc').map((s) => s.id), ['a', 'b']);
  });

  test('sorting does not change the input array', () => {
    const input = search({}).items.slice();
    const before = input.map((s) => s.id);
    sortSummaries(input, 'title_asc');
    assert.deepEqual(input.map((s) => s.id), before);
  });
});

describe('pagination', () => {
  test('pages slice the sorted results and report totals', () => {
    const p1 = search({ pageSize: 3 });
    const p2 = search({ pageSize: 3, page: 2 });
    assert.deepEqual(ids(p1), ['e-jazz', 'e-free', 'e-summit']);
    assert.deepEqual(ids(p2), ['e-gospel']);
    assert.equal(p1.total, 4);
    assert.equal(p1.totalPages, 2);
  });

  test('a page past the end is empty, not an error', () => {
    const r = search({ page: 9 });
    assert.deepEqual(r.items, []);
    assert.equal(r.total, 4);
  });

  test('no results still reports one page', () => {
    assert.equal(search({ q: 'nothing-matches' }).totalPages, 1);
  });
});

describe('query validation', () => {
  test('rejects unknown sort, unknown category and bad dates', () => {
    assert.throws(() => parseSearchQuery({ sort: 'random' }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => parseSearchQuery({ category: 'parties' }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => parseSearchQuery({ dateFrom: 'tomorrow' }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => parseSearchQuery({ dateFrom: days(5), dateTo: days(1) }), code(ErrorCodes.VALIDATION_ERROR));
  });

  test('rejects negative or decimal prices and reversed price ranges', () => {
    assert.throws(() => parseSearchQuery({ minPriceMinor: -1 }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => parseSearchQuery({ minPriceMinor: '25.50' }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => parseSearchQuery({ minPriceMinor: 500, maxPriceMinor: 100 }), code(ErrorCodes.VALIDATION_ERROR));
  });

  test('rejects bad paging and booleans; caps page size', () => {
    assert.throws(() => parseSearchQuery({ page: 0 }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => parseSearchQuery({ pageSize: '2.5' }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => parseSearchQuery({ pageSize: MAX_PAGE_SIZE + 1 }), code(ErrorCodes.VALIDATION_ERROR));
    assert.throws(() => parseSearchQuery({ availableOnly: 'yes' }), code(ErrorCodes.VALIDATION_ERROR));
  });

  test('accepts URL-style strings and applies defaults', () => {
    const q = parseSearchQuery({ q: '  Tech  SUMMIT ', page: '2', pageSize: '5', category: 'Tech' });
    assert.deepEqual(q.terms, ['tech', 'summit']);
    assert.equal(q.page, 2);
    assert.equal(q.pageSize, 5);
    assert.equal(q.category, 'tech');
    assert.equal(parseSearchQuery({}).sort, 'date_asc');
  });
});

describe('summaries and discovery', () => {
  test('summary shows price range, seats left and sold-out flag', () => {
    const summit = summarizeEvent(events.find((e) => e.id === 'e-summit'), tiers);
    assert.equal(summit.minPriceMinor, 500_000);
    assert.equal(summit.maxPriceMinor, 2_500_000);
    assert.equal(summit.availableSeats, 110);
    assert.equal(summit.soldOut, false);
    assert.equal(summarizeEvent(events.find((e) => e.id === 'e-jazz'), tiers).soldOut, true);
  });

  test('discovery lists upcoming events and filter counts', () => {
    const d = discoverEvents(events, tiers, { now: at, upcomingLimit: 2 });
    assert.deepEqual(d.upcoming.map((e) => e.id), ['e-jazz', 'e-free']);
    assert.equal(d.totalEvents, 4);
    assert.deepEqual(d.categories[0], { value: 'tech', count: 2 });
    // "Lagos" and "lagos" are grouped as one city
    assert.deepEqual(d.cities[0], { value: 'Lagos', count: 2 });
    assert.equal(d.cities.length, 3);
  });

  test('normalizeText lowercases and removes accents', () => {
    assert.equal(normalizeText('  Café LUMIÈRE '), 'cafe lumiere');
    assert.equal(normalizeText(undefined), '');
  });
});
