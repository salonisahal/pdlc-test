// Request and response helpers shared by the API functions.
import { ValidationError } from './validate.js';

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function methodNotAllowed(res, allowed) {
  res.setHeader('Allow', allowed.join(', '));
  return send(res, 405, { error: 'Method not allowed' });
}

// Vercel parses JSON bodies into req.body; accept a string too and cap its size.
export function readBody(req) {
  const ct = String(req.headers['content-type'] || '');
  if (!ct.toLowerCase().startsWith('application/json')) {
    throw new ValidationError('Content-Type must be application/json');
  }
  let body = req.body;
  if (typeof body === 'string' || Buffer.isBuffer(body)) {
    const s = body.toString();
    if (s.length > 16 * 1024) throw new ValidationError('Request body is too large');
    try {
      body = JSON.parse(s);
    } catch {
      throw new ValidationError('Request body is not valid JSON');
    }
  }
  if (body && typeof body === 'object' && JSON.stringify(body).length > 16 * 1024) {
    throw new ValidationError('Request body is too large');
  }
  return body;
}

// CSRF defence in depth on top of SameSite=Strict: state-changing calls must carry a
// custom header, which a cross-site form cannot set.
export function checkCsrf(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  return req.headers['x-requested-with'] === 'ems';
}

export function clientIp(req) {
  return req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || req.socket?.remoteAddress || '';
}

// Map errors to generic responses. Details never reach the client; logs carry no personal data.
export function handleError(res, err, where) {
  if (err instanceof ValidationError) return send(res, 400, { error: err.message });
  if (err && err.code === '23505') return send(res, 409, { error: 'A record with the same unique value already exists' });
  if (err && err.code === '23503') return send(res, 400, { error: 'A referenced record does not exist' });
  if (err && (err.code === '23514' || err.code === '22P02' || err.code === '22007')) {
    return send(res, 400, { error: 'A value is not valid' });
  }
  console.error(JSON.stringify({ level: 'error', where, name: err?.name, code: err?.code }));
  return send(res, 500, { error: 'Something went wrong' });
}
