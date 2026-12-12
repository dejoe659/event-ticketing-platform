/**
 * Small helpers so every JSON response has the same shape and headers.
 * HEAD requests get the same status and headers as GET, with no body.
 */
export function sendJson(req, res, status, data, headers = {}) {
  const body = status === 204 ? '' : JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

export function sendNoContent(res, headers = {}) {
  res.writeHead(204, headers);
  res.end();
}
