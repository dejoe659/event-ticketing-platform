import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

// src/domain must stay free of I/O, HTTP and database code.
test('src/domain imports no Node built-ins or packages', async () => {
  const dir = new URL('../../src/domain/', import.meta.url);
  for (const file of await readdir(dir)) {
    const src = await readFile(new URL(file, dir), 'utf8');
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const spec of imports) assert.ok(spec.startsWith('./'), `${file} imports "${spec}"`);
    assert.ok(!/console\.|process\.|fetch\(/.test(src), `${file} uses I/O`);
  }
});
