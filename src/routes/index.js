import { sendJson } from '../http/response.js';
import { registerHealthRoutes } from './health.js';

/**
 * Every route the app knows about is registered here, grouped by feature.
 * Build 4 adds event, booking and payment routes in their own files.
 */
export function registerRoutes(router) {
  registerHealthRoutes(router);

  router.get('/api', (req, res, ctx) => {
    sendJson(req, res, 200, {
      name: ctx.config.name,
      version: ctx.config.version,
      routes: router.routes(),
    });
  });
}
