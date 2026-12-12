import { request } from 'node:http';
import { loadConfig } from '../../src/config.js';
import { buildServer, listen } from '../../src/server.js';

/**
 * Start a real server on a random free port for one test file.
 * Returns the base URL and a close() function.
 */
export async function startTestServer(options = {}) {
  const config = options.config ?? loadConfig({ PORT: '0', LOG_REQUESTS: 'false', DATABASE_PATH: ':memory:' });
  const { server, app } = buildServer({ ...options, config });
  const { port } = await listen(server, 0, '127.0.0.1');
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    port,
    app,
    close: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections?.();
    }),
  };
}

/**
 * Send a request exactly as written. fetch() cleans up paths like "/../x",
 * so path-traversal tests need this raw version.
 */
export function rawRequest(port, { method = 'GET', path = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}
