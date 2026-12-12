import { sendJson } from '../http/response.js';
import { registerHealthRoutes } from './health.js';
import { registerEventRoutes } from './events.js';
import { registerBookingRoutes } from './bookings.js';

/**
 * Every route the app knows about is registered here, grouped by feature.
 * Each feature registers its own routes from its own file.
 */
export function registerRoutes(router) {
  registerHealthRoutes(router);
  registerEventRoutes(router);
  registerBookingRoutes(router);

  router.get('/api', (req, res, ctx) => {
    sendJson(req, res, 200, {
      name: ctx.config.name,
      version: ctx.config.version,
      routes: router.routes(),
    });
  });
}
