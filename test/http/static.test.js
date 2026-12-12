import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { resolveStaticPath } from '../../src/http/static.js';

const root = path.resolve('/srv/public');

test('maps URL paths to files inside the public folder', () => {
  assert.equal(resolveStaticPath(root, '/css/styles.css'), path.join(root, 'css', 'styles.css'));
  assert.equal(resolveStaticPath(root, '/'), path.join(root, 'index.html'));
  assert.equal(resolveStaticPath(root, '/docs/'), path.join(root, 'docs', 'index.html'));
});

test('cannot escape the public folder with ../, encoded or not', () => {
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/css/../../src/app.js', '/..%2f..%2fetc/passwd']) {
    const resolved = resolveStaticPath(root, p);
    assert.ok(resolved === null || resolved.startsWith(root + path.sep), `${p} -> ${resolved}`);
  }
});

test('refuses hidden files, NUL bytes and broken encoding', () => {
  assert.equal(resolveStaticPath(root, '/.env'), null);
  assert.equal(resolveStaticPath(root, '/css/.secret'), null);
  assert.equal(resolveStaticPath(root, '/index.html%00.js'), null);
  assert.equal(resolveStaticPath(root, '/%E0%A4%A'), null);
});
