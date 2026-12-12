import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';

export const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
});

/**
 * Work out which file in publicDir a URL path points at, or null if it is
 * unsafe (tries to escape the folder with "..", contains a NUL byte, or has
 * broken %-encoding). "/" and "/folder/" map to index.html.
 */
export function resolveStaticPath(publicDir, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  if (decoded.endsWith('/')) decoded += 'index.html';
  const root = path.resolve(publicDir);
  const target = path.resolve(root, '.' + path.posix.normalize('/' + decoded));
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  // Never serve hidden files such as .env
  if (path.relative(root, target).split(path.sep).some((part) => part.startsWith('.'))) return null;
  return target;
}

/**
 * Serve a file from publicDir for GET/HEAD. Returns true if a response was
 * sent, false if there is no such file (so the caller can send a 404).
 */
export async function serveStatic(req, res, publicDir, urlPath) {
  const filePath = resolveStaticPath(publicDir, urlPath);
  if (!filePath) return false;
  let info;
  try {
    info = await stat(filePath);
  } catch {
    return false;
  }
  if (info.isDirectory()) return serveStatic(req, res, publicDir, urlPath.replace(/\/?$/, '/'));
  if (!info.isFile()) return false;

  const type = MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': info.size,
    'Cache-Control': type.startsWith('text/html') ? 'no-cache' : 'public, max-age=300',
    'Last-Modified': info.mtime.toUTCString(),
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  await new Promise((resolve, reject) => {
    const stream = createReadStream(filePath);
    stream.on('error', reject);
    res.on('finish', resolve);
    res.on('close', resolve);
    stream.pipe(res);
  });
  return true;
}
