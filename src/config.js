import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

/**
 * All settings in one place, read from environment variables with safe
 * defaults. Nothing secret lives here; secrets will come from .env (never committed).
 */
export function loadConfig(env = process.env) {
  const port = env.PORT === undefined || env.PORT === '' ? 3000 : Number(env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT must be a whole number between 0 and 65535, got "${env.PORT}"`);
  }
  return Object.freeze({
    name: pkg.name,
    version: pkg.version,
    host: env.HOST || '127.0.0.1',
    port,
    publicDir: fileURLToPath(new URL('../public/', import.meta.url)), // works on Windows too
    logRequests: env.LOG_REQUESTS !== 'false',
    // SQLite file. ':memory:' keeps everything in RAM (used by tests). data/ is git-ignored.
    databasePath: databasePath(env.DATABASE_PATH),
  });
}

function databasePath(value) {
  if (value === undefined || value === '') return resolve(projectRoot, 'data', 'events.db');
  if (value === ':memory:' || isAbsolute(value)) return value;
  return resolve(projectRoot, value);
}
