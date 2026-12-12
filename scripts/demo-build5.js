// Build 5 SQLite demo: run with `npm run demo:db`.
// Uses a temporary database FILE (deleted at the end) to show:
//   1. the data survives a server restart,
//   2. 60 simultaneous requests for the last 3 seats -> exactly 3 bookings,
//   3. the database itself refuses an oversold tier,
//   4. sold seats always match active bookings (inventory audit).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.js';
import { buildServer, listen } from '../src/server.js';

const dir = mkdtempSync(join(tmpdir(), 'etp-demo-'));
const DATABASE_PATH = join(dir, 'demo.db');
const organizer = { 'X-User-Id': 'org-ada', 'X-User-Role': 'organizer' };

async function start() {
  const { server, app } = buildServer({ config: loadConfig({ PORT: '0', LOG_REQUESTS: 'false', DATABASE_PATH }) });
  const { port } = await listen(server, 0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  const call = async (method, path, headers = {}, body) => {
    const res = await fetch(base + path, { method, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const stop = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  return { app, call, stop };
}

try {
  console.log(`Database file: ${DATABASE_PATH}\n`);
  let s = await start();
  const startsAt = new Date(Date.now() + 30 * 86_400_000);
  const created = await s.call('POST', '/api/events', organizer, {
    title: 'Afrobeats Live', venue: 'Eko Hotel', city: 'Lagos', category: 'music', startsAt,
    endsAt: new Date(startsAt.getTime() + 4 * 3_600_000), tiers: [{ name: 'Front Row', priceMinor: 1_500_000, capacity: 3 }],
  });
  await s.call('POST', `/api/events/${created.body.id}/publish`, organizer);
  console.log(`1. Created and published "${created.body.title}" (Front Row: 3 seats). Restarting the server...`);
  await s.stop();

  s = await start();
  const reloaded = await s.call('GET', `/api/events/${created.body.id}`);
  console.log(`   After restart the event is still there: "${reloaded.body.title}", status ${reloaded.body.status}\n`);

  const tierId = reloaded.body.tiers[0].id;
  console.log('2. 60 attendees press "Book" at the same moment for the 3 seats...');
  const results = await Promise.all(Array.from({ length: 60 }, (_, i) => s.call('POST', '/api/bookings',
    { 'X-User-Id': `fan-${i}`, 'X-User-Role': 'attendee' }, { eventId: created.body.id, tierId, quantity: 1 })));
  const tally = {};
  for (const r of results) { const key = r.status === 201 ? '201 booked' : `${r.status} ${r.body.error.code}`; tally[key] = (tally[key] ?? 0) + 1; }
  console.log('  ', tally, '\n');

  console.log('3. Trying to force "sold = 4" straight into the database...');
  try {
    s.app.store.db.prepare('UPDATE ticket_tiers SET sold = 4 WHERE id = ?').run(tierId);
  } catch (err) {
    console.log(`   Refused by SQLite: ${err.message}\n`);
  }

  console.log('4. Inventory audit (sold must equal active bookings):');
  console.table(s.app.store.inventoryAudit());
  await s.stop();
} finally {
  rmSync(dir, { recursive: true, force: true });
}
