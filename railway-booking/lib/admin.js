import { audit } from './audit.js';
import { HttpError } from './http.js';
import { safeEqual } from './security.js';

function bearer(req) {
  const h = req.headers?.authorization;
  if (typeof h !== 'string' || !h.startsWith('Bearer ')) return null;
  return h.slice(7).trim();
}

// Admin routes need `Authorization: Bearer <ADMIN_API_KEY>`. With no key configured they stay closed.
// `allowCron` also accepts Vercel Cron's `Bearer <CRON_SECRET>` for scheduled jobs.
export async function requireAdmin(req, { allowCron = false } = {}) {
  const given = bearer(req);
  const adminKey = process.env.ADMIN_API_KEY;
  const cronKey = process.env.CRON_SECRET;
  const ok = given !== null && (
    (adminKey && adminKey.length >= 32 && safeEqual(given, adminKey))
    || (allowCron && cronKey && cronKey.length >= 16 && safeEqual(given, cronKey))
  );
  if (!ok) {
    await audit('admin_auth_failed', null, req);
    throw new HttpError(401, 'Unauthorised');
  }
}
