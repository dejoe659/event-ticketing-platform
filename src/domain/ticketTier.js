import { assertMinorUnits } from './money.js';
import { requireNonEmptyString, requirePositiveInteger } from './validation.js';
import { validationError } from './errors.js';

/**
 * A ticket tier is one kind of ticket for an event, e.g. "Regular" or "VIP".
 * Inventory is tracked with `capacity` (total seats) and `sold` (seats claimed).
 */
export function createTicketTier({ id, eventId, name, priceMinor, capacity }) {
  return Object.freeze({
    id: requireNonEmptyString(id, 'id'),
    eventId: requireNonEmptyString(eventId, 'eventId'),
    name: requireNonEmptyString(name, 'name', { max: 60 }),
    priceMinor: assertMinorUnits(priceMinor, 'priceMinor'),
    capacity: requirePositiveInteger(capacity, 'capacity'),
    sold: 0,
  });
}

export function availableSeats(tier) {
  return Math.max(0, tier.capacity - tier.sold);
}

export function isSoldOut(tier) {
  return availableSeats(tier) === 0;
}

/** Change name, price or capacity. Capacity can never drop below seats already sold. */
export function updateTicketTier(tier, changes) {
  const next = { ...tier };
  if (changes.name !== undefined) next.name = requireNonEmptyString(changes.name, 'name', { max: 60 });
  if (changes.priceMinor !== undefined) next.priceMinor = assertMinorUnits(changes.priceMinor, 'priceMinor');
  if (changes.capacity !== undefined) {
    const capacity = requirePositiveInteger(changes.capacity, 'capacity');
    if (capacity < tier.sold) {
      throw validationError(`capacity cannot be lower than the ${tier.sold} seats already sold`, { field: 'capacity' });
    }
    next.capacity = capacity;
  }
  return Object.freeze(next);
}
