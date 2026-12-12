import { availableSeats, summarizeEvent } from '../domain/index.js';

/** Shape of a ticket tier in API responses. `sold` is shown to the owner only. */
export function tierView(tier, { owner = false } = {}) {
  const view = {
    id: tier.id,
    eventId: tier.eventId,
    name: tier.name,
    priceMinor: tier.priceMinor,
    capacity: tier.capacity,
    availableSeats: availableSeats(tier),
    soldOut: availableSeats(tier) === 0,
  };
  if (owner) view.sold = tier.sold;
  return view;
}

/** Full event details: the summary from Build 2 plus the list of tiers. */
export function eventView(event, tiers, { owner = false, now = new Date() } = {}) {
  const own = tiers.filter((t) => t.eventId === event.id);
  return {
    ...summarizeEvent(event, own),
    bookable: event.status === 'published' && event.startsAt.getTime() > now.getTime(),
    tiers: own.map((t) => tierView(t, { owner })),
  };
}

export function bookingView(booking) {
  return { ...booking };
}

export function paymentView(payment) {
  return { ...payment };
}
