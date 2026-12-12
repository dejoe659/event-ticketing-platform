import { HttpError } from './errors.js';

export const MAX_BODY_BYTES = 100 * 1024; // 100 KB is plenty for any form in this app

/** Turn URLSearchParams into a plain object. Repeated keys keep the last value. */
export function queryToObject(searchParams) {
  const out = {};
  for (const [key, value] of searchParams) out[key] = value;
  return out;
}

/**
 * Read and parse a JSON request body.
 * - 415 if the client did not say it is sending JSON
 * - 413 if the body is larger than the limit
 * - 400 if the JSON is broken or is not an object
 * An empty body becomes {}.
 */
export async function readJsonBody(req, { limit = MAX_BODY_BYTES } = {}) {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > limit) throw tooLarge(limit);

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw tooLarge(limit);
    chunks.push(chunk);
  }
  if (size === 0) return {};

  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') {
    throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Request body must be JSON (Content-Type: application/json)');
  }

  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body is not valid JSON');
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must be a JSON object');
  }
  return parsed;
}

function tooLarge(limit) {
  return new HttpError(413, 'PAYLOAD_TOO_LARGE', `Request body must be at most ${limit} bytes`, { limit });
}
