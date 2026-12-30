import { getSql } from '../lib/db.js';
import { allowMethods, sendJson } from '../lib/http.js';

export default async function handler(req, res) {
  if (!allowMethods(req, res, ['GET', 'HEAD'])) return;
  try {
    await getSql().query('select 1');
    sendJson(res, 200, { ok: true, db: true });
  } catch (err) {
    console.error(JSON.stringify({ fn: 'health', error: err?.name || 'Error', code: err?.code || null }));
    sendJson(res, 503, { ok: false, db: false });
  }
}
