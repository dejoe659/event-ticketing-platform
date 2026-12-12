import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DomainError, ErrorCodes } from '../../src/domain/index.js';
import { DOMAIN_STATUS, HttpError, toErrorResponse } from '../../src/http/errors.js';

test('every domain error code has an HTTP status', () => {
  for (const code of Object.values(ErrorCodes)) {
    assert.ok(DOMAIN_STATUS[code], `missing HTTP status for ${code}`);
  }
});

test('domain errors map to meaningful statuses with the same code and details', () => {
  const cases = [
    [ErrorCodes.VALIDATION_ERROR, 400],
    [ErrorCodes.NOT_FOUND, 404],
    [ErrorCodes.SOLD_OUT, 409],
    [ErrorCodes.ALREADY_CANCELLED, 409],
  ];
  for (const [code, status] of cases) {
    const out = toErrorResponse(new DomainError(code, 'msg', { available: 0 }));
    assert.equal(out.status, status);
    assert.deepEqual(out.body, { error: { code, message: 'msg', details: { available: 0 } } });
  }
});

test('HttpError keeps its status and extra headers', () => {
  const out = toErrorResponse(new HttpError(405, 'METHOD_NOT_ALLOWED', 'no', {}, { Allow: 'GET' }));
  assert.equal(out.status, 405);
  assert.equal(out.headers.Allow, 'GET');
});

test('unexpected errors become a generic 500 that leaks nothing', () => {
  const out = toErrorResponse(new Error('database password is hunter2'));
  assert.equal(out.status, 500);
  assert.equal(out.body.error.code, 'INTERNAL_ERROR');
  assert.ok(!JSON.stringify(out.body).includes('hunter2'));
});
