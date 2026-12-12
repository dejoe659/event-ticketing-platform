import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from './schema.js';

/**
 * Open (or create) the SQLite database and bring its schema up to date.
 *
 * node:sqlite is built into Node.js 22.13+, so no npm package is needed.
 * It is synchronous: a query finishes before the next line of JavaScript runs.
 *
 * Settings (PRAGMAs) applied to every connection:
 * - foreign_keys = ON   SQLite ignores REFERENCES unless this is switched on.
 * - journal_mode = WAL  readers don't block the writer and vice versa.
 * - busy_timeout = 5000 if another process holds the write lock, wait up to
 *                       5 s for it instead of failing straight away.
 * - synchronous = NORMAL safe with WAL and much faster than FULL.
 */
export function openDatabase(path, { busyTimeoutMs = 5000 } = {}) {
  if (typeof path !== 'string' || path === '') throw new Error('A database path is required');
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(`PRAGMA busy_timeout = ${Number(busyTimeoutMs)}`);
  if (path !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
  }
  migrate(db);
  return db;
}
