import { HttpError } from './errors.js';

/**
 * TEMPORARY identity for Build 4 - NOT SECURE.
 *
 * Until login exists (Build 7), the client says who it is with two headers:
 *   X-User-Id:   ada            (letters, digits, _ and -; max 64)
 *   X-User-Role: organizer | attendee | staff
 *
 * Anyone can send any header, so this only lets us build and test ownership
 * rules now. Build 7 replaces getIdentity() with a real session lookup; the
 * routes that call requireRole() will not need to change.
 */
export const ROLES = Object.freeze(['organizer', 'attendee', 'staff']);
const USER_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function getIdentity(req) {
  const id = req.headers['x-user-id'];
  const role = req.headers['x-user-role'];
  if (id === undefined && role === undefined) return null;
  if (typeof id !== 'string' || !USER_ID.test(id)) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'X-User-Id header is missing or invalid');
  }
  if (typeof role !== 'string' || !ROLES.includes(role)) {
    throw new HttpError(401, 'UNAUTHENTICATED', `X-User-Role must be one of: ${ROLES.join(', ')}`);
  }
  return Object.freeze({ id, role });
}

/** Throws 401 if nobody is identified, 403 if the role is not allowed. */
export function requireRole(req, ...roles) {
  const user = getIdentity(req);
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'You must identify yourself to do this');
  if (roles.length > 0 && !roles.includes(user.role)) {
    throw new HttpError(403, 'FORBIDDEN', `Only ${roles.join(' or ')} accounts can do this`);
  }
  return user;
}
