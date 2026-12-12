// Build 4 API demo: run with `npm run demo:api`.
// Starts the server on a free port and walks through the API with fetch(),
// printing each request and response. Nothing is kept afterwards.
import { loadConfig } from '../src/config.js';
import { buildServer, listen } from '../src/server.js';

const { server } = buildServer({ config: loadConfig({ PORT: '0', LOG_REQUESTS: 'false', DATABASE_PATH: ':memory:' }) });
const { port } = await listen(server, 0, '127.0.0.1');
const base = `http://127.0.0.1:${port}`;
const organizer = { 'X-User-Id': 'org-ada', 'X-User-Role': 'organizer' };
const attendee = { 'X-User-Id': 'chidi', 'X-User-Role': 'attendee' };

async function call(label, method, path, { headers = {}, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  console.log(`\n== ${label}\n${method} ${path} -> ${res.status}`);
  console.log(JSON.stringify(data.error ?? summary(data), null, 2));
  return data;
}

function summary(data) {
  if (data.items) return { total: data.total ?? data.items.length, titles: data.items.map((i) => i.title ?? i.reference) };
  if (data.booking) return { status: data.booking.status, payment: { status: data.payment.status, amountMinor: data.payment.amountMinor, cardLast4: data.payment.cardLast4 } };
  const { id, title, status, reference, totalMinor, paymentDueAt, tiers } = data;
  return Object.fromEntries(Object.entries({ id, title, status, reference, totalMinor, paymentDueAt,
    tiers: tiers?.map((t) => `${t.name}: ${t.availableSeats} left at ${t.priceMinor} kobo`) }).filter(([, v]) => v !== undefined));
}

const startsAt = new Date(Date.now() + 30 * 86_400_000);
const endsAt = new Date(startsAt.getTime() + 8 * 3_600_000);

const event = await call('Organizer creates a draft event with two tiers', 'POST', '/api/events', {
  headers: organizer,
  body: { title: 'Lagos Tech Summit', venue: 'Landmark Centre', city: 'Lagos', category: 'tech', startsAt, endsAt,
    tiers: [{ name: 'Regular', priceMinor: 500_000, capacity: 100 }, { name: 'VIP', priceMinor: 2_500_000, capacity: 1 }] },
});
await call('The public cannot see the draft yet', 'GET', `/api/events/${event.id}`);
await call('Organizer publishes it', 'POST', `/api/events/${event.id}/publish`, { headers: organizer });
await call('Anyone can search for it', 'GET', '/api/events?q=tech&city=lagos');
const vip = event.tiers.find((t) => t.name === 'VIP');
const booking = await call('Attendee books the last VIP seat', 'POST', '/api/bookings', {
  headers: attendee, body: { eventId: event.id, tierId: vip.id, quantity: 1 },
});
await call('Someone else tries to book VIP', 'POST', '/api/bookings', {
  headers: { 'X-User-Id': 'dami', 'X-User-Role': 'attendee' }, body: { eventId: event.id, tierId: vip.id, quantity: 1 },
});
await call('Attendee pays with the decline test card', 'POST', `/api/bookings/${booking.reference}/pay`, {
  headers: attendee, body: { cardNumber: '4000 0000 0000 0002' },
});
await call('Attendee pays with the success test card', 'POST', `/api/bookings/${booking.reference}/pay`, {
  headers: attendee, body: { cardNumber: '4242 4242 4242 4242' },
});
await call('Attendee views their booking history', 'GET', '/api/bookings', { headers: attendee });
await call('Organizer views bookings for their event', 'GET', `/api/events/${event.id}/bookings`, { headers: organizer });

server.close();
server.closeAllConnections?.();
