// Build 1 terminal demo: run with `npm run demo`.
// The domain layer is pure; this script is the "outer layer" that supplies
// randomness (crypto.randomInt), the clock, and console output.
import { randomInt } from 'node:crypto';
import {
  createEvent, createTicketTier, publishEvent, createBooking, confirmBooking, cancelBooking,
  availableSeats, generateUniqueBookingReference, formatNaira, DomainError,
  createWaitlist, joinWaitlist, waitlistPosition, dequeueWaitlist,
} from '../src/domain/index.js';

const now = new Date();
const inDays = (d) => new Date(now.getTime() + d * 86_400_000);
const usedRefs = new Set();
const newRef = () => {
  const ref = generateUniqueBookingReference(randomInt, (r) => usedRefs.has(r));
  usedRefs.add(ref);
  return ref;
};
const line = (s = '') => console.log(s);
const step = (s) => line(`\n== ${s}`);

step('1. Organizer creates a draft event');
let event = createEvent({
  id: 'evt-1', organizerId: 'org-1', title: 'Lagos Tech Summit', venue: 'Landmark Centre',
  city: 'Lagos', category: 'tech', startsAt: inDays(30), endsAt: inDays(30.25),
});
line(`${event.title} - status: ${event.status}`);

step('2. Organizer adds a VIP tier with only 2 seats');
let vip = createTicketTier({ id: 'tier-vip', eventId: event.id, name: 'VIP', priceMinor: 2_500_000, capacity: 2 });
line(`${vip.name}: ${formatNaira(vip.priceMinor)}, ${availableSeats(vip)} seats`);

step('3. Publish the event');
event = publishEvent(event, [vip], now);
line(`status: ${event.status}`);

step('4. Ada books 1 seat and pays');
let ada;
({ booking: ada, tier: vip } = createBooking({ event, tier: vip, attendeeId: 'ada', quantity: 1, reference: newRef(), now }));
ada = confirmBooking(ada, now);
line(`${ada.reference} ${ada.status} total ${formatNaira(ada.totalMinor)} | seats left: ${availableSeats(vip)}`);

step('5. Bayo books the last seat');
let bayo;
({ booking: bayo, tier: vip } = createBooking({ event, tier: vip, attendeeId: 'bayo', quantity: 1, reference: newRef(), now }));
line(`${bayo.reference} ${bayo.status} | seats left: ${availableSeats(vip)}`);

step('6. Chidi tries to book - should be SOLD_OUT');
try {
  createBooking({ event, tier: vip, attendeeId: 'chidi', quantity: 1, reference: newRef(), now });
} catch (err) {
  if (!(err instanceof DomainError)) throw err;
  line(`Rejected: ${err.code} - ${err.message}`);
}

step('7. Chidi and Dayo join the waitlist (first in, first out)');
let waitlist = createWaitlist(vip.id);
waitlist = joinWaitlist(waitlist, { attendeeId: 'chidi', now });
waitlist = joinWaitlist(waitlist, { attendeeId: 'dayo', now });
line(`chidi position ${waitlistPosition(waitlist, 'chidi')}, dayo position ${waitlistPosition(waitlist, 'dayo')}`);

step('8. Ada cancels - seat released exactly once');
({ booking: ada, tier: vip } = cancelBooking({ booking: ada, tier: vip, now }));
line(`${ada.reference} ${ada.status} | seats left: ${availableSeats(vip)}`);
try {
  cancelBooking({ booking: ada, tier: vip, now });
} catch (err) {
  line(`Second cancel rejected: ${err.code}`);
}
line(`seats left still: ${availableSeats(vip)}`);

step('9. The longest-waiting person gets the seat');
const { entry, waitlist: rest } = dequeueWaitlist(waitlist);
waitlist = rest;
let chidi;
({ booking: chidi, tier: vip } = createBooking({ event, tier: vip, attendeeId: entry.attendeeId, quantity: 1, reference: newRef(), now }));
line(`${entry.attendeeId} booked ${chidi.reference} | seats left: ${availableSeats(vip)} | dayo now position ${waitlistPosition(waitlist, 'dayo')}`);
line('\nDone.');
