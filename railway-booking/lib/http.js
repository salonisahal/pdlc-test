import { ValidationError } from './validate.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

// Answers 405 and returns false when the method is not allowed.
export function allowMethods(req, res, methods) {
  if (methods.includes(req.method)) return true;
  res.setHeader('Allow', methods.join(', '));
  sendJson(res, 405, { error: 'Method not allowed' });
  return false;
}

export function readJsonBody(req) {
  const type = String(req.headers['content-type'] || '');
  if (!type.toLowerCase().startsWith('application/json')) throw new HttpError(415, 'Content-Type must be application/json');
  let body;
  try {
    body = req.body; // Vercel parses JSON lazily and throws on malformed input
  } catch {
    throw new ValidationError('Request body is not valid JSON');
  }
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string') {
    if (body.length > 20000) throw new HttpError(413, 'Request body is too large');
    try {
      body = JSON.parse(body);
    } catch {
      throw new ValidationError('Request body is not valid JSON');
    }
  }
  if (body === undefined || body === null) throw new ValidationError('Request body is required');
  return body;
}

export function clientIp(req) {
  const h = req.headers || {};
  const real = h['x-real-ip'];
  if (typeof real === 'string' && real) return real.trim();
  const fwd = h['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || null;
}

// Wraps a handler: input errors become 400, known HTTP errors keep their status,
// anything else becomes a generic 500. Logs carry no request data and no personal data.
export function withErrors(name, fn) {
  return async function handler(req, res) {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof ValidationError) return sendJson(res, 400, { error: err.message });
      if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message });
      console.error(JSON.stringify({ fn: name, error: err?.name || 'Error', code: err?.code || null }));
      return sendJson(res, 500, { error: 'Something went wrong. Please try again.' });
    }
  };
}
