import { DomainError, ErrorCodes, validationError } from './errors.js';
import { requireDate, requireNonEmptyString } from './validation.js';

export const EventStatus = Object.freeze({
  DRAFT: 'draft',
  PUBLISHED: 'published',
  CANCELLED: 'cancelled',
});

export const EVENT_CATEGORIES = Object.freeze([
  'music', 'tech', 'business', 'sports', 'arts', 'education', 'food', 'religion', 'other',
]);

function validateTimes(startsAt, endsAt) {
  if (endsAt.getTime() <= startsAt.getTime()) {
    throw validationError('endsAt must be after startsAt', { field: 'endsAt' });
  }
}

function validateCategory(category) {
  if (!EVENT_CATEGORIES.includes(category)) {
    throw validationError(`category must be one of: ${EVENT_CATEGORIES.join(', ')}`, { field: 'category' });
  }
  return category;
}

/** New events always start as drafts that attendees cannot see. */
export function createEvent({ id, organizerId, title, description = '', venue, city, category, startsAt, endsAt }) {
  const start = requireDate(startsAt, 'startsAt');
  const end = requireDate(endsAt, 'endsAt');
  validateTimes(start, end);
  return Object.freeze({
    id: requireNonEmptyString(id, 'id'),
    organizerId: requireNonEmptyString(organizerId, 'organizerId'),
    title: requireNonEmptyString(title, 'title', { max: 120 }),
    description: typeof description === 'string' ? description.trim().slice(0, 5000) : '',
    venue: requireNonEmptyString(venue, 'venue', { max: 120 }),
    city: requireNonEmptyString(city, 'city', { max: 60 }),
    category: validateCategory(category),
    startsAt: start,
    endsAt: end,
    status: EventStatus.DRAFT,
    publishedAt: null,
  });
}

const EDITABLE_FIELDS = ['title', 'description', 'venue', 'city', 'category', 'startsAt', 'endsAt'];

export function updateEvent(event, changes) {
  if (event.status === EventStatus.CANCELLED) {
    throw new DomainError(ErrorCodes.INVALID_STATE, 'A cancelled event cannot be edited');
  }
  for (const key of Object.keys(changes)) {
    if (!EDITABLE_FIELDS.includes(key)) throw validationError(`${key} cannot be edited`, { field: key });
  }
  const next = { ...event };
  if (changes.title !== undefined) next.title = requireNonEmptyString(changes.title, 'title', { max: 120 });
  if (changes.description !== undefined) next.description = String(changes.description).trim().slice(0, 5000);
  if (changes.venue !== undefined) next.venue = requireNonEmptyString(changes.venue, 'venue', { max: 120 });
  if (changes.city !== undefined) next.city = requireNonEmptyString(changes.city, 'city', { max: 60 });
  if (changes.category !== undefined) next.category = validateCategory(changes.category);
  if (changes.startsAt !== undefined) next.startsAt = requireDate(changes.startsAt, 'startsAt');
  if (changes.endsAt !== undefined) next.endsAt = requireDate(changes.endsAt, 'endsAt');
  validateTimes(next.startsAt, next.endsAt);
  return Object.freeze(next);
}

/**
 * Publishing makes an event bookable. Rules:
 * - only drafts can be published
 * - it needs at least one ticket tier
 * - it must start in the future (`now` is passed in so tests control the clock)
 */
export function publishEvent(event, tiers, now = new Date()) {
  if (event.status !== EventStatus.DRAFT) {
    throw new DomainError(ErrorCodes.INVALID_STATE, `Only draft events can be published (status is ${event.status})`);
  }
  const ownTiers = tiers.filter((t) => t.eventId === event.id);
  if (ownTiers.length === 0) {
    throw new DomainError(ErrorCodes.INVALID_STATE, 'An event needs at least one ticket tier before publishing');
  }
  if (event.startsAt.getTime() <= now.getTime()) {
    throw new DomainError(ErrorCodes.INVALID_STATE, 'Cannot publish an event that has already started');
  }
  return Object.freeze({ ...event, status: EventStatus.PUBLISHED, publishedAt: new Date(now.getTime()) });
}

export function cancelEvent(event) {
  if (event.status === EventStatus.CANCELLED) {
    throw new DomainError(ErrorCodes.ALREADY_CANCELLED, 'Event is already cancelled');
  }
  return Object.freeze({ ...event, status: EventStatus.CANCELLED });
}

export function isBookable(event, now = new Date()) {
  return event.status === EventStatus.PUBLISHED && event.startsAt.getTime() > now.getTime();
}
