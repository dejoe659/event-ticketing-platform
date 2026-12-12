import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

/**
 * Create (but do not start) the HTTP server. Tests call this with port 0 so
 * the operating system picks a free port.
 */
export function buildServer(options = {}) {
  const config = options.config ?? loadConfig();
  const app = createApp({ ...options, config });
  const server = createServer((req, res) => {
    app.handle(req, res);
  });
  // Drop clients that open a connection and send nothing.
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  server.on('close', () => app.close());
  return { server, app, config };
}

/** Start listening and resolve with the real address once ready. */
export function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve(server.address());
    });
  });
}

// Only start the server when this file is run directly (`npm start`),
// not when tests import it.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  const logger = config.logRequests ? console : { info() {}, error: console.error };
  const { server, app } = buildServer({ config, logger });

  // Every 30 seconds, release seats held by bookings that were never paid.
  const sweeper = setInterval(() => {
    const released = app.services.bookings.expireOverdue();
    if (released > 0) logger.info(`Released ${released} seat(s) from expired unpaid bookings`);
  }, 30_000);
  sweeper.unref();
  server.on('close', () => clearInterval(sweeper));

  const address = await listen(server, config.port, config.host);
  console.log(`Event Ticketing Platform v${config.version} running at http://${address.address}:${address.port}`);
  console.log(`Health check: http://${address.address}:${address.port}/health`);
  console.log(`Database: ${config.databasePath}`);

  // Finish in-flight requests before exiting on Ctrl+C or a stop signal.
  const shutdown = (signal) => {
    console.log(`\n${signal} received, shutting down...`);
    server.close(() => process.exit(0));
    server.closeIdleConnections?.();
    setTimeout(() => process.exit(1), 5_000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
