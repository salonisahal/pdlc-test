// Daily retention job, called by Vercel Cron (vercel.json). Vercel sends
// "Authorization: Bearer <CRON_SECRET>"; CRON_SECRET lives only in Vercel environment variables.
import { timingSafeEqual } from 'node:crypto';
import { query } from '../../lib/db.js';
import { send, methodNotAllowed, handleError } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';

export const RETENTION_DAYS = 90;

function authorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(String(req.headers.authorization || ''));
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  if (!authorized(req)) return send(res, 401, { error: 'Unauthorized' });
  try {
    const purged = await query(
      `DELETE FROM employees WHERE deleted_at IS NOT NULL AND deleted_at < now() - make_interval(days => $1) RETURNING id`,
      [RETENTION_DAYS],
    );
    const sessions = await query('DELETE FROM sessions WHERE expires_at < now() RETURNING id');
    await audit(null, {
      action: 'purge',
      entity: 'employee',
      detail: { employees: purged.length, expired_sessions: sessions.length, retention_days: RETENTION_DAYS },
    });
    return send(res, 200, { ok: true, employees: purged.length, sessions: sessions.length });
  } catch (err) {
    return handleError(res, err, 'cron/purge');
  }
}
