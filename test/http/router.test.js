import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRouter } from '../../src/http/router.js';
import { HttpError } from '../../src/http/errors.js';

describe('router', () => {
  const noop = () => {};

  test('matches exact paths and ignores a trailing slash', () => {
    const r = createRouter().get('/health', noop);
    assert.equal(r.match('GET', '/health').handler, noop);
    assert.equal(r.match('GET', '/health/').handler, noop);
  });

  test('extracts and decodes path parameters', () => {
    const r = createRouter().get('/api/events/:id/tiers/:tierId', noop);
    const { params } = r.match('GET', '/api/events/evt%201/tiers/t-9');
    assert.deepEqual(params, { id: 'evt 1', tierId: 't-9' });
  });

  test('GET routes also answer HEAD', () => {
    const r = createRouter().get('/health', noop);
    assert.equal(r.match('HEAD', '/health').handler, noop);
  });

  test('unknown path is a 404 NOT_FOUND', () => {
    const r = createRouter().get('/health', noop);
    assert.throws(() => r.match('GET', '/nope'), (e) => e instanceof HttpError && e.status === 404 && e.code === 'NOT_FOUND');
  });

  test('known path with the wrong method is a 405 with an Allow header', () => {
    const r = createRouter().get('/api/events', noop).post('/api/events', noop);
    assert.throws(() => r.match('DELETE', '/api/events'), (e) => {
      assert.equal(e.status, 405);
      assert.equal(e.code, 'METHOD_NOT_ALLOWED');
      assert.equal(e.headers.Allow, 'GET, HEAD, POST');
      return true;
    });
  });

  test('a fixed segment wins only when it matches exactly; segment counts must match', () => {
    const a = () => 'a';
    const r = createRouter().get('/api/events/search', a).get('/api/events/:id', noop);
    assert.equal(r.match('GET', '/api/events/search').handler, a);
    assert.equal(r.match('GET', '/api/events/e1').handler, noop);
    assert.throws(() => r.match('GET', '/api/events/e1/extra'), { status: 404 });
  });

  test('broken %-encoding in a parameter does not crash, it just does not match', () => {
    const r = createRouter().get('/api/events/:id', noop);
    assert.throws(() => r.match('GET', '/api/events/%E0%A4%A'), { status: 404 });
  });

  test('rejects patterns that do not start with "/"', () => {
    assert.throws(() => createRouter().get('health', noop), /must start with/);
  });
});
