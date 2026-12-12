import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, rawRequest } from './helpers.js';
import { createMemoryStore } from '../../src/state/memoryStore.js';
import { loadConfig } from '../../src/config.js';

describe('HTTP server', () => {
  let t;
  // A controllable clock: the test decides what time it is.
  let now = new Date('2026-12-01T10:00:00Z');
  before(async () => { t = await startTestServer({ clock: () => now }); });
  after(() => t.close());

  describe('GET /health', () => {
    test('returns 200 with status, version, uptime and storage info', async () => {
      now = new Date('2026-12-01T10:01:05Z'); // 65 seconds after start
      const res = await fetch(`${t.baseUrl}/health`);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type'), /^application\/json/);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      const body = await res.json();
      assert.equal(body.status, 'ok');
      assert.equal(body.service, 'event-ticketing-platform');
      assert.match(body.version, /^\d+\.\d+\.\d+$/);
      assert.equal(body.uptimeSeconds, 65);
      assert.equal(body.timestamp, '2026-12-01T10:01:05.000Z');
      assert.deepEqual(body.storage, { kind: 'sqlite', ok: true });
    });

    test('HEAD /health returns 200 headers and no body', async () => {
      const res = await rawRequest(t.port, { method: 'HEAD', path: '/health' });
      assert.equal(res.status, 200);
      assert.equal(res.body, '');
    });

    test('POST /health is 405 with Allow: GET, HEAD', async () => {
      const res = await fetch(`${t.baseUrl}/health`, { method: 'POST' });
      assert.equal(res.status, 405);
      assert.equal(res.headers.get('allow'), 'GET, HEAD');
      assert.equal((await res.json()).error.code, 'METHOD_NOT_ALLOWED');
    });

    test('every response carries a request id and nosniff header', async () => {
      const res = await fetch(`${t.baseUrl}/health`);
      assert.match(res.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    });
  });

  test('GET /api lists the registered routes', async () => {
    const res = await fetch(`${t.baseUrl}/api`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.routes.some((r) => r.method === 'GET' && r.pattern === '/health'));
  });

  test('unknown API routes return a JSON 404', async () => {
    const res = await fetch(`${t.baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: { code: 'NOT_FOUND', message: 'No route for /api/does-not-exist', details: {} } });
  });

  describe('static files', () => {
    test('/ serves public/index.html as HTML', async () => {
      const res = await fetch(`${t.baseUrl}/`);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type'), /^text\/html/);
      assert.match(await res.text(), /Event Ticketing Platform/);
    });

    test('CSS and JS get the right content types', async () => {
      const css = await fetch(`${t.baseUrl}/css/styles.css`);
      assert.match(css.headers.get('content-type'), /^text\/css/);
      await css.text();
      const js = await fetch(`${t.baseUrl}/js/health.js`);
      assert.match(js.headers.get('content-type'), /^text\/javascript/);
      await js.text();
    });

    test('missing pages are a 404 HTML page', async () => {
      const res = await fetch(`${t.baseUrl}/no-such-page.html`);
      assert.equal(res.status, 404);
      assert.match(res.headers.get('content-type'), /^text\/html/);
      await res.text();
    });

    test('path traversal cannot read files outside public/', async () => {
      for (const path of ['/../package.json', '/%2e%2e/package.json', '/css/..%2f..%2fpackage.json', '/../src/config.js']) {
        const res = await rawRequest(t.port, { path });
        assert.equal(res.status, 404, path);
        assert.ok(!res.body.includes('"engines"'), `${path} leaked package.json`);
      }
    });

    test('POST to a page is 405', async () => {
      const res = await fetch(`${t.baseUrl}/index.html`, { method: 'POST' });
      assert.equal(res.status, 405);
      assert.equal(res.headers.get('allow'), 'GET, HEAD');
    });
  });
});

describe('HTTP server when storage is down', () => {
  let t;
  before(async () => {
    const store = { ...createMemoryStore(), ping() { throw new Error('disk gone'); } };
    t = await startTestServer({ store });
  });
  after(() => t.close());

  test('/health reports 503 degraded instead of crashing', async () => {
    const res = await fetch(`${t.baseUrl}/health`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.status, 'degraded');
    assert.equal(body.storage.ok, false);
  });
});

describe('unexpected errors in a route', () => {
  let t; const logged = [];
  before(async () => {
    t = await startTestServer({ logger: { info() {}, error: (...a) => logged.push(a) } });
    t.app.router.get('/api/boom', () => { throw new Error('secret internals'); });
  });
  after(() => t.close());

  test('become a 500 that hides the details, and are logged', async () => {
    const res = await fetch(`${t.baseUrl}/api/boom`);
    assert.equal(res.status, 500);
    const text = await res.text();
    assert.ok(!text.includes('secret internals'));
    assert.equal(JSON.parse(text).error.code, 'INTERNAL_ERROR');
    assert.equal(logged.length, 1);
  });

  test('the server keeps working afterwards', async () => {
    const res = await fetch(`${t.baseUrl}/health`);
    assert.equal(res.status, 200);
    await res.text();
  });
});

describe('config', () => {
  test('defaults to port 3000 on localhost', () => {
    const c = loadConfig({});
    assert.equal(c.port, 3000);
    assert.equal(c.host, '127.0.0.1');
  });

  test('stores the database in data/events.db unless DATABASE_PATH says otherwise', () => {
    assert.match(loadConfig({}).databasePath, /data[\\/]events\.db$/);
    assert.equal(loadConfig({ DATABASE_PATH: ':memory:' }).databasePath, ':memory:');
    assert.match(loadConfig({ DATABASE_PATH: 'tmp/x.db' }).databasePath, /tmp[\\/]x\.db$/);
  });

  test('rejects an invalid PORT', () => {
    assert.throws(() => loadConfig({ PORT: 'abc' }), /PORT/);
    assert.throws(() => loadConfig({ PORT: '70000' }), /PORT/);
  });
});
