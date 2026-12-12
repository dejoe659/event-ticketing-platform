import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteStore } from '../../src/state/sqliteStore.js';
import { publishedEventWithTier } from '../domain/helpers.js';

/** A fresh temporary folder for a database file; call cleanup() when done. */
export function tempDbPath() {
  const dir = mkdtempSync(join(tmpdir(), 'etp-db-'));
  return { path: join(dir, 'test.db'), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/** An in-memory SQLite store with one published event and one tier saved. */
export function seededStore(tierOverrides = {}, path = ':memory:') {
  const store = createSqliteStore({ path });
  const { event, tier } = publishedEventWithTier(tierOverrides);
  store.saveEvent(event);
  store.saveTier(tier);
  return { store, event, tier };
}
