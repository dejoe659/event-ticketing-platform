import { randomUUID } from 'node:crypto';
import { HttpError, toErrorResponse } from './http/errors.js';
import { sendJson } from './http/response.js';
import { queryToObject } from './http/request.js';
import { createRouter } from './http/router.js';
import { serveStatic } from './http/static.js';
import { registerRoutes } from './routes/index.js';
import { createSqliteStore } from './state/sqliteStore.js';
import { createEventService } from './services/eventService.js';
import { createBookingService } from './services/bookingService.js';

const silentLogger = { info() {}, error() {} };

/**
 * Build the request handler. Everything the app depends on is passed in, so
 * tests can use a fake clock, a fresh store and no logging.
 *
 * Request flow:
 *   1. Parse the URL and give the request an id.
 *   2. /api/* and /health go to the router (JSON in, JSON out).
 *   3. Anything else is a static file from public/ (GET and HEAD only).
 *   4. Any thrown error becomes a JSON error response with the right status.
 */
export function createApp({
  config,
  store,
  clock = () => new Date(),
  logger = silentLogger,
} = {}) {
  if (!config) throw new Error('createApp needs a config');
  // Default: the SQLite database from config. Tests may pass any store with the same functions.
  const ownsStore = store === undefined;
  if (ownsStore) store = createSqliteStore({ path: config.databasePath });
  const router = createRouter();
  registerRoutes(router);
  const startedAt = clock();
  const events = createEventService({ store, clock });
  const services = { events, bookings: createBookingService({ store, clock, events }) };

  async function handle(req, res) {
    const started = process.hrtime.bigint();
    const requestId = randomUUID();
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    let pathname = req.url ?? '/';
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      pathname = url.pathname;
      const ctx = { config, store, services, clock, startedAt, requestId, url, query: queryToObject(url.searchParams), params: {} };

      if (isApiPath(pathname)) {
        const { handler, params } = router.match(req.method, pathname);
        ctx.params = params;
        await handler(req, res, ctx);
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        const served = await serveStatic(req, res, config.publicDir, pathname);
        if (!served) sendNotFoundPage(req, res);
      } else {
        throw new HttpError(405, 'METHOD_NOT_ALLOWED', `${req.method} is not allowed on ${pathname}`, { allow: ['GET', 'HEAD'] }, { Allow: 'GET, HEAD' });
      }
    } catch (err) {
      const { status, body, headers } = toErrorResponse(err);
      if (status >= 500) logger.error(`[${requestId}] ${req.method} ${pathname} failed:`, err);
      if (res.headersSent) {
        res.destroy();
      } else {
        sendJson(req, res, status, body, headers);
      }
    } finally {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      logger.info(`${req.method} ${pathname} ${res.statusCode} ${ms.toFixed(1)}ms`);
    }
  }

  /** Close the database if this app opened it. */
  function close() {
    if (ownsStore) store.close();
  }

  return { handle, router, store, services, close };
}

function isApiPath(pathname) {
  return pathname === '/health' || pathname === '/api' || pathname.startsWith('/api/');
}

function sendNotFoundPage(req, res) {
  const body = '<!doctype html><meta charset="utf-8"><title>Not found</title><h1>Page not found</h1><p><a href="/">Back to home</a></p>';
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(req.method === 'HEAD' ? undefined : body);
}
