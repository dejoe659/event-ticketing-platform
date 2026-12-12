import { startTestServer } from '../http/helpers.js';

export const ORGANIZER = { id: 'org-ada', role: 'organizer' };
export const OTHER_ORGANIZER = { id: 'org-bayo', role: 'organizer' };
export const ATTENDEE = { id: 'chidi', role: 'attendee' };
export const OTHER_ATTENDEE = { id: 'dami', role: 'attendee' };

/**
 * Start a server with a controllable clock and return a small client:
 *   const { call, setNow } = await startApi();
 *   const res = await call('POST', '/api/events', { as: ORGANIZER, body: {...} });
 *   res.status, res.body
 */
export async function startApi({ now = new Date('2026-12-01T10:00:00Z') } = {}) {
  let current = now;
  const t = await startTestServer({ clock: () => current });
  async function call(method, path, { as, body, headers = {} } = {}) {
    const h = { ...headers };
    if (as) Object.assign(h, { 'X-User-Id': as.id, 'X-User-Role': as.role });
    if (body !== undefined) h['Content-Type'] = 'application/json';
    const res = await fetch(t.baseUrl + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  }
  return {
    ...t,
    call,
    setNow: (d) => { current = d; },
    advanceMinutes: (m) => { current = new Date(current.getTime() + m * 60_000); },
    now: () => current,
  };
}

export function eventBody(overrides = {}) {
  return {
    title: 'Lagos Tech Summit',
    description: 'AI and cloud talks',
    venue: 'Landmark Centre',
    city: 'Lagos',
    category: 'tech',
    startsAt: '2027-01-15T09:00:00Z',
    endsAt: '2027-01-15T17:00:00Z',
    tiers: [
      { name: 'Regular', priceMinor: 500_000, capacity: 100 },
      { name: 'VIP', priceMinor: 2_500_000, capacity: 2 },
    ],
    ...overrides,
  };
}

/** Create and publish an event; returns the event as the API sees it. */
export async function publishedEvent(api, overrides = {}) {
  const created = await api.call('POST', '/api/events', { as: ORGANIZER, body: eventBody(overrides) });
  if (created.status !== 201) throw new Error(`create failed: ${JSON.stringify(created.body)}`);
  const published = await api.call('POST', `/api/events/${created.body.id}/publish`, { as: ORGANIZER });
  if (published.status !== 200) throw new Error(`publish failed: ${JSON.stringify(published.body)}`);
  return published.body;
}
