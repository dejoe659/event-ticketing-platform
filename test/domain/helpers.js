import { createEvent, createTicketTier, publishEvent } from '../../src/domain/index.js';

export const NOW = new Date('2026-12-01T10:00:00Z');
export const days = (n) => new Date(NOW.getTime() + n * 86_400_000);

export function draftEvent(overrides = {}) {
  return createEvent({
    id: 'evt-1', organizerId: 'org-1', title: 'Lagos Tech Summit', venue: 'Landmark Centre',
    city: 'Lagos', category: 'tech', startsAt: days(30), endsAt: days(31), ...overrides,
  });
}

export function tier(overrides = {}) {
  return createTicketTier({ id: 'tier-1', eventId: 'evt-1', name: 'Regular', priceMinor: 500_000, capacity: 3, ...overrides });
}

export function publishedEventWithTier(tierOverrides = {}) {
  const t = tier(tierOverrides);
  return { event: publishEvent(draftEvent(), [t], NOW), tier: t };
}

/** Deterministic "random" source for references: cycles through a sequence. */
export function sequenceRandom() {
  let i = 0;
  return (max) => i++ % max;
}
