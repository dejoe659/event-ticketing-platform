import { validationError } from './errors.js';
import { EVENT_CATEGORIES, EventStatus } from './event.js';
import { assertMinorUnits } from './money.js';
import { availableSeats } from './ticketTier.js';

/**
 * Event search, filtering, sorting and discovery.
 * Pure functions over plain arrays: no database yet (Build 5 moves the heavy
 * lifting into SQL, but these rules and their tests stay the source of truth).
 */

export const SORT_OPTIONS = Object.freeze(['date_asc', 'date_desc', 'price_asc', 'price_desc', 'title_asc', 'newest']);
export const DEFAULT_PAGE_SIZE = 12;
export const MAX_PAGE_SIZE = 50;

/** Lowercase and strip accents so "Café" matches "cafe". */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Build the public summary of one event: what an event card needs.
 * Price range and seats come from the event's own tiers only.
 */
export function summarizeEvent(event, tiers) {
  const own = tiers.filter((t) => t.eventId === event.id);
  const prices = own.map((t) => t.priceMinor);
  const seats = own.reduce((sum, t) => sum + availableSeats(t), 0);
  return Object.freeze({
    ...event,
    tierCount: own.length,
    minPriceMinor: prices.length ? Math.min(...prices) : null,
    maxPriceMinor: prices.length ? Math.max(...prices) : null,
    availableSeats: seats,
    soldOut: own.length > 0 && seats === 0,
  });
}

/** Only published events that have not started are discoverable by attendees. */
export function isDiscoverable(event, now) {
  return event.status === EventStatus.PUBLISHED && event.startsAt.getTime() > now.getTime();
}

function optionalDate(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const d = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(d.getTime())) throw validationError(`${field} must be a valid date`, { field });
  return d;
}

function optionalMoney(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  return assertMinorUnits(n, field);
}

function optionalPositiveInt(value, field, fallback, max = Infinity) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (!Number.isSafeInteger(n) || n < 1) throw validationError(`${field} must be a positive whole number`, { field });
  if (n > max) throw validationError(`${field} must be at most ${max}`, { field });
  return n;
}

function optionalBoolean(value, field) {
  if (value === undefined || value === null || value === '') return false;
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  throw validationError(`${field} must be true or false`, { field });
}

/**
 * Validate and normalise search options. Accepts real values or raw strings,
 * so Build 4 can pass URL query parameters straight in.
 */
export function parseSearchQuery(raw = {}) {
  const category = raw.category ? normalizeText(raw.category) : null;
  if (category && !EVENT_CATEGORIES.includes(category)) {
    throw validationError(`category must be one of: ${EVENT_CATEGORIES.join(', ')}`, { field: 'category' });
  }
  const sort = raw.sort ? String(raw.sort) : 'date_asc';
  if (!SORT_OPTIONS.includes(sort)) {
    throw validationError(`sort must be one of: ${SORT_OPTIONS.join(', ')}`, { field: 'sort' });
  }
  const dateFrom = optionalDate(raw.dateFrom, 'dateFrom');
  let dateTo = optionalDate(raw.dateTo, 'dateTo');
  // A plain date like "2026-12-31" means "up to the end of that day" (UTC).
  if (dateTo && typeof raw.dateTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateTo.trim())) {
    dateTo = new Date(dateTo.getTime() + 86_400_000 - 1);
  }
  if (dateFrom && dateTo && dateTo < dateFrom) throw validationError('dateTo must be on or after dateFrom', { field: 'dateTo' });
  const minPriceMinor = optionalMoney(raw.minPriceMinor, 'minPriceMinor');
  const maxPriceMinor = optionalMoney(raw.maxPriceMinor, 'maxPriceMinor');
  if (minPriceMinor !== null && maxPriceMinor !== null && maxPriceMinor < minPriceMinor) {
    throw validationError('maxPriceMinor must be at least minPriceMinor', { field: 'maxPriceMinor' });
  }
  const q = normalizeText(raw.q).slice(0, 100);
  return Object.freeze({
    terms: q ? q.split(/\s+/) : [],
    category,
    city: raw.city ? normalizeText(raw.city) : null,
    dateFrom,
    dateTo,
    minPriceMinor,
    maxPriceMinor,
    availableOnly: optionalBoolean(raw.availableOnly, 'availableOnly'),
    sort,
    page: optionalPositiveInt(raw.page, 'page', 1),
    pageSize: optionalPositiveInt(raw.pageSize, 'pageSize', DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE),
  });
}

function matchesText(summary, terms) {
  if (terms.length === 0) return true;
  const haystack = normalizeText([summary.title, summary.description, summary.venue, summary.city, summary.category].join(' '));
  return terms.every((term) => haystack.includes(term)); // every word must appear (AND search)
}

function matchesPrice(summary, tiers, min, max) {
  if (min === null && max === null) return true;
  return tiers.some(
    (t) => t.eventId === summary.id && (min === null || t.priceMinor >= min) && (max === null || t.priceMinor <= max),
  );
}

function matches(summary, tiers, query) {
  if (query.category && summary.category !== query.category) return false;
  if (query.city && normalizeText(summary.city) !== query.city) return false;
  if (query.dateFrom && summary.startsAt < query.dateFrom) return false;
  if (query.dateTo && summary.startsAt > query.dateTo) return false;
  if (query.availableOnly && summary.availableSeats === 0) return false;
  if (!matchesPrice(summary, tiers, query.minPriceMinor, query.maxPriceMinor)) return false;
  return matchesText(summary, query.terms);
}

const byDate = (a, b) => a.startsAt - b.startsAt;
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const nullsLast = (a, b, dir) => {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return dir * (a - b);
};

const COMPARATORS = {
  date_asc: byDate,
  date_desc: (a, b) => b.startsAt - a.startsAt,
  price_asc: (a, b) => nullsLast(a.minPriceMinor, b.minPriceMinor, 1),
  price_desc: (a, b) => nullsLast(a.minPriceMinor, b.minPriceMinor, -1),
  title_asc: (a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }),
  newest: (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
};

/** Sort with tie-breakers (date, then id) so results never shuffle between requests. */
export function sortSummaries(summaries, sort = 'date_asc') {
  const compare = COMPARATORS[sort];
  if (!compare) throw validationError(`sort must be one of: ${SORT_OPTIONS.join(', ')}`, { field: 'sort' });
  return [...summaries].sort((a, b) => compare(a, b) || byDate(a, b) || byId(a, b));
}

/**
 * Search discoverable events.
 * Returns { items, total, page, pageSize, totalPages }.
 */
export function searchEvents(events, tiers, rawQuery = {}, now = new Date()) {
  const query = parseSearchQuery(rawQuery);
  const found = events
    .filter((e) => isDiscoverable(e, now))
    .map((e) => summarizeEvent(e, tiers))
    .filter((s) => matches(s, tiers, query));
  const sorted = sortSummaries(found, query.sort);
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const start = (query.page - 1) * query.pageSize;
  return Object.freeze({
    items: Object.freeze(sorted.slice(start, start + query.pageSize)),
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages,
  });
}

/**
 * Discovery data for the landing page: the next few events, plus how many
 * discoverable events exist per category and per city (for filter menus).
 */
export function discoverEvents(events, tiers, { now = new Date(), upcomingLimit = 6 } = {}) {
  const visible = events.filter((e) => isDiscoverable(e, now));
  // Group case-insensitively so "Lagos" and "lagos" count as one city.
  const count = (key) => {
    const map = new Map();
    for (const e of visible) {
      const k = normalizeText(e[key]);
      const entry = map.get(k) ?? { value: e[key], count: 0 };
      entry.count += 1;
      map.set(k, entry);
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  };
  return Object.freeze({
    upcoming: sortSummaries(visible.map((e) => summarizeEvent(e, tiers)), 'date_asc').slice(0, upcomingLimit),
    categories: count('category'),
    cities: count('city'),
    totalEvents: visible.length,
  });
}
