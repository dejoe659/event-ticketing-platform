import { readJsonBody } from '../http/request.js';
import { sendJson } from '../http/response.js';
import { requireRole } from '../http/identity.js';

export function registerBookingRoutes(router) {
  // Attendee: book tickets. Seats are held until paymentDueAt.
  router.post('/api/bookings', async (req, res, ctx) => {
    const user = requireRole(req, 'attendee');
    const body = await readJsonBody(req);
    const booking = ctx.services.bookings.create(user, body);
    sendJson(req, res, 201, booking, { Location: `/api/bookings/${booking.reference}` });
  });

  // Attendee: my booking history
  router.get('/api/bookings', (req, res, ctx) => {
    const user = requireRole(req, 'attendee');
    sendJson(req, res, 200, { items: ctx.services.bookings.listMine(user) });
  });

  // The attendee who booked, or the event's organizer
  router.get('/api/bookings/:reference', (req, res, ctx) => {
    const user = requireRole(req, 'attendee', 'organizer');
    sendJson(req, res, 200, ctx.services.bookings.get(user, ctx.params.reference));
  });

  // Attendee: simulated payment. Test cards: 4242424242424242 succeeds, 4000000000000002 is declined.
  router.post('/api/bookings/:reference/pay', async (req, res, ctx) => {
    const user = requireRole(req, 'attendee');
    const body = await readJsonBody(req);
    sendJson(req, res, 200, ctx.services.bookings.pay(user, ctx.params.reference, body));
  });
}
