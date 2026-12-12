import { DomainError, ErrorCodes } from './errors.js';
import { availableSeats } from './ticketTier.js';
import { requirePositiveInteger } from './validation.js';

/**
 * Pure inventory rules. They return a NEW tier instead of changing the old one,
 * so a failed operation can never leave inventory half-updated.
 * (Build 5 enforces the same rule inside a SQLite transaction for concurrency.)
 */
export function reserveSeats(tier, quantity) {
  requirePositiveInteger(quantity, 'quantity');
  const available = availableSeats(tier);
  if (quantity > available) {
    throw new DomainError(
      ErrorCodes.SOLD_OUT,
      available === 0
        ? `"${tier.name}" is sold out`
        : `Only ${available} "${tier.name}" seat(s) left, requested ${quantity}`,
      { tierId: tier.id, available, requested: quantity },
    );
  }
  return Object.freeze({ ...tier, sold: tier.sold + quantity });
}

export function releaseSeats(tier, quantity) {
  requirePositiveInteger(quantity, 'quantity');
  if (quantity > tier.sold) {
    throw new DomainError(ErrorCodes.INVALID_STATE, 'Cannot release more seats than were sold', {
      tierId: tier.id,
      sold: tier.sold,
      requested: quantity,
    });
  }
  return Object.freeze({ ...tier, sold: tier.sold - quantity });
}
