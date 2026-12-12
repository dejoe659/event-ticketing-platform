import { HttpError } from './errors.js';

/**
 * A tiny router: register handlers for a method and a path pattern such as
 * "/api/events/:id". No framework needed.
 *
 *   const router = createRouter();
 *   router.get('/health', handler);
 *   const match = router.match('GET', '/health');
 *
 * match() returns { handler, params }, or throws:
 * - 404 NOT_FOUND when no pattern matches the path
 * - 405 METHOD_NOT_ALLOWED (with an Allow header) when the path exists but not for that method
 */
export function createRouter() {
  const routes = [];

  function add(method, pattern, handler) {
    if (!pattern.startsWith('/')) throw new Error(`Route pattern must start with "/": ${pattern}`);
    routes.push({ method: method.toUpperCase(), pattern, segments: split(pattern), handler });
    return api;
  }

  function match(method, pathname) {
    const parts = split(pathname);
    const allowed = new Set();
    for (const route of routes) {
      const params = matchSegments(route.segments, parts);
      if (!params) continue;
      if (route.method === method) return { handler: route.handler, params, pattern: route.pattern };
      // A GET route also answers HEAD requests.
      if (route.method === 'GET' && method === 'HEAD') return { handler: route.handler, params, pattern: route.pattern };
      allowed.add(route.method);
      if (route.method === 'GET') allowed.add('HEAD');
    }
    if (allowed.size > 0) {
      const allow = [...allowed].sort().join(', ');
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', `${method} is not allowed on ${pathname}`, { allow: [...allowed].sort() }, { Allow: allow });
    }
    throw new HttpError(404, 'NOT_FOUND', `No route for ${pathname}`);
  }

  const api = {
    get: (p, h) => add('GET', p, h),
    post: (p, h) => add('POST', p, h),
    put: (p, h) => add('PUT', p, h),
    patch: (p, h) => add('PATCH', p, h),
    delete: (p, h) => add('DELETE', p, h),
    add,
    match,
    routes: () => routes.map(({ method, pattern }) => ({ method, pattern })),
  };
  return api;
}

function split(path) {
  return path.split('/').filter(Boolean);
}

function matchSegments(patternParts, pathParts) {
  if (patternParts.length !== pathParts.length) return null;
  const params = {};
  for (let i = 0; i < patternParts.length; i++) {
    const p = patternParts[i];
    if (p.startsWith(':')) {
      let value;
      try {
        value = decodeURIComponent(pathParts[i]);
      } catch {
        return null; // broken %-encoding never matches
      }
      params[p.slice(1)] = value;
    } else if (p !== pathParts[i]) {
      return null;
    }
  }
  return params;
}
