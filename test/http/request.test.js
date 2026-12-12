import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readJsonBody, queryToObject } from '../../src/http/request.js';
import { toErrorResponse } from '../../src/http/errors.js';
import { listen } from '../../src/server.js';

// A tiny server that echoes the parsed body, or the error it produced.
describe('readJsonBody', () => {
  let server; let base;
  before(async () => {
    server = createServer(async (req, res) => {
      try {
        const body = await readJsonBody(req, { limit: 64 });
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ body }));
      } catch (err) {
        const { status, body } = toErrorResponse(err);
        res.writeHead(status, { 'Content-Type': 'application/json', Connection: 'close' }).end(JSON.stringify(body));
      }
    });
    const { port } = await listen(server, 0, '127.0.0.1');
    base = `http://127.0.0.1:${port}`;
  });
  after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));

  const post = (body, type = 'application/json') =>
    fetch(base, { method: 'POST', headers: { 'Content-Type': type }, body });

  test('parses a JSON object', async () => {
    const res = await post('{"title":"Jazz"}');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { body: { title: 'Jazz' } });
  });

  test('accepts a charset in the content type', async () => {
    const res = await post('{"a":1}', 'application/json; charset=utf-8');
    assert.equal(res.status, 200);
  });

  test('an empty body becomes {}', async () => {
    const res = await fetch(base, { method: 'POST' });
    assert.deepEqual(await res.json(), { body: {} });
  });

  test('broken JSON is 400 INVALID_JSON', async () => {
    const res = await post('{"title":');
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, 'INVALID_JSON');
  });

  test('arrays and plain values are rejected with 400', async () => {
    for (const body of ['[1,2]', '"text"', 'null', '42']) {
      const res = await post(body);
      assert.equal(res.status, 400, body);
    }
  });

  test('non-JSON content type is 415', async () => {
    const res = await post('title=Jazz', 'application/x-www-form-urlencoded');
    assert.equal(res.status, 415);
    assert.equal((await res.json()).error.code, 'UNSUPPORTED_MEDIA_TYPE');
  });

  test('a body over the limit is 413', async () => {
    const res = await post(JSON.stringify({ text: 'x'.repeat(200) }));
    assert.equal(res.status, 413);
    assert.equal((await res.json()).error.code, 'PAYLOAD_TOO_LARGE');
  });
});

test('queryToObject turns URL query parameters into a plain object', () => {
  const params = new URL('http://x/?q=jazz&city=Lagos&page=2').searchParams;
  assert.deepEqual(queryToObject(params), { q: 'jazz', city: 'Lagos', page: '2' });
});
