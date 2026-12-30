import { query } from '../lib/db.js';
import { send, methodNotAllowed } from '../lib/http.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return methodNotAllowed(res, ['GET', 'HEAD']);
  try {
    await query('select 1');
    return send(res, 200, { ok: true, db: true });
  } catch {
    return send(res, 503, { ok: false, db: false });
  }
}
