import { DomainError, ErrorCodes } from './errors.js';
import { requireNonEmptyString, requirePositiveInteger } from './validation.js';

/**
 * First-in-first-out waitlist for one ticket tier.
 * Pure functions: each returns a new waitlist object.
 * Order is kept by an increasing `sequence` number, not by timestamps,
 * so two people joining in the same millisecond still have a fixed order.
 * (Timed offers and automatic progression are added in Build 8.)
 */
export function createWaitlist(tierId) {
  return Object.freeze({ tierId: requireNonEmptyString(tierId, 'tierId'), entries: Object.freeze([]), nextSequence: 1 });
}

export function joinWaitlist(waitlist, { attendeeId, quantity = 1, now = new Date() }) {
  const id = requireNonEmptyString(attendeeId, 'attendeeId');
  requirePositiveInteger(quantity, 'quantity');
  if (waitlist.entries.some((e) => e.attendeeId === id)) {
    throw new DomainError(ErrorCodes.ALREADY_ON_WAITLIST, 'You are already on this waitlist', { attendeeId: id });
  }
  const entry = Object.freeze({ attendeeId: id, quantity, sequence: waitlist.nextSequence, joinedAt: new Date(now.getTime()) });
  return Object.freeze({
    ...waitlist,
    entries: Object.freeze([...waitlist.entries, entry]),
    nextSequence: waitlist.nextSequence + 1,
  });
}

/** 1-based position, or null when not on the list. */
export function waitlistPosition(waitlist, attendeeId) {
  const index = waitlist.entries.findIndex((e) => e.attendeeId === attendeeId);
  return index === -1 ? null : index + 1;
}

export function peekWaitlist(waitlist) {
  return waitlist.entries[0] ?? null;
}

/** Remove and return the person who has waited longest. */
export function dequeueWaitlist(waitlist) {
  const [first, ...rest] = waitlist.entries;
  if (!first) throw new DomainError(ErrorCodes.NOT_FOUND, 'The waitlist is empty');
  return { entry: first, waitlist: Object.freeze({ ...waitlist, entries: Object.freeze(rest) }) };
}

export function leaveWaitlist(waitlist, attendeeId) {
  if (waitlistPosition(waitlist, attendeeId) === null) {
    throw new DomainError(ErrorCodes.NOT_FOUND, 'You are not on this waitlist', { attendeeId });
  }
  return Object.freeze({ ...waitlist, entries: Object.freeze(waitlist.entries.filter((e) => e.attendeeId !== attendeeId)) });
}

export function waitlistSize(waitlist) {
  return waitlist.entries.length;
}
