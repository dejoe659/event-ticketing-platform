import { sendJson } from '../http/response.js';

/**
 * GET /health - used by people, uptime monitors and CI to see that the server
 * is running and its storage is reachable. Never cached.
 * Returns 200 when healthy and 503 when the store does not respond.
 */
export function registerHealthRoutes(router) {
  router.get('/health', (req, res, ctx) => {
    let storageOk = false;
    try {
      storageOk = ctx.store.ping() === true;
    } catch {
      storageOk = false;
    }
    const status = storageOk ? 'ok' : 'degraded';
    sendJson(req, res, storageOk ? 200 : 503, {
      status,
      service: ctx.config.name,
      version: ctx.config.version,
      uptimeSeconds: Math.floor((ctx.clock().getTime() - ctx.startedAt.getTime()) / 1000),
      timestamp: ctx.clock().toISOString(),
      storage: { kind: ctx.store.kind, ok: storageOk },
    });
  });
}
