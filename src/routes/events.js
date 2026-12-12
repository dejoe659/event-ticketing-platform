import { readJsonBody } from '../http/request.js';
import { sendJson } from '../http/response.js';
import { getIdentity, requireRole } from '../http/identity.js';

/**
 * Event endpoints. Handlers stay thin: read the request, call the service,
 * send the response. Rules live in the domain, steps live in the service.
 */
export function registerEventRoutes(router) {
  // Public: search published events, e.g. /api/events?q=jazz&city=Lagos&sort=price_asc
  router.get('/api/events', (req, res, ctx) => {
    sendJson(req, res, 200, ctx.services.events.search(ctx.query));
  });

  // Public: data for the landing page (upcoming events, category and city counts)
  router.get('/api/events/discover', (req, res, ctx) => {
    sendJson(req, res, 200, ctx.services.events.discover());
  });

  // Organizer: my events, drafts included
  router.get('/api/organizer/events', (req, res, ctx) => {
    const user = requireRole(req, 'organizer');
    sendJson(req, res, 200, { items: ctx.services.events.listMine(user) });
  });

  router.post('/api/events', async (req, res, ctx) => {
    const user = requireRole(req, 'organizer');
    const body = await readJsonBody(req);
    const event = ctx.services.events.create(user, body);
    sendJson(req, res, 201, event, { Location: `/api/events/${event.id}` });
  });

  // Public for published events; drafts only for their organizer
  router.get('/api/events/:id', (req, res, ctx) => {
    sendJson(req, res, 200, ctx.services.events.get(ctx.params.id, getIdentity(req)));
  });

  router.patch('/api/events/:id', async (req, res, ctx) => {
    const user = requireRole(req, 'organizer');
    const body = await readJsonBody(req);
    sendJson(req, res, 200, ctx.services.events.update(user, ctx.params.id, body));
  });

  router.post('/api/events/:id/publish', (req, res, ctx) => {
    const user = requireRole(req, 'organizer');
    sendJson(req, res, 200, ctx.services.events.publish(user, ctx.params.id));
  });

  router.post('/api/events/:id/tiers', async (req, res, ctx) => {
    const user = requireRole(req, 'organizer');
    const body = await readJsonBody(req);
    const tier = ctx.services.events.addTier(user, ctx.params.id, body);
    sendJson(req, res, 201, tier, { Location: `/api/events/${ctx.params.id}/tiers/${tier.id}` });
  });

  router.patch('/api/events/:id/tiers/:tierId', async (req, res, ctx) => {
    const user = requireRole(req, 'organizer');
    const body = await readJsonBody(req);
    sendJson(req, res, 200, ctx.services.events.updateTier(user, ctx.params.id, ctx.params.tierId, body));
  });

  // Organizer: bookings for one of my events
  router.get('/api/events/:id/bookings', (req, res, ctx) => {
    const user = requireRole(req, 'organizer');
    sendJson(req, res, 200, { items: ctx.services.bookings.listForEvent(user, ctx.params.id) });
  });
}
