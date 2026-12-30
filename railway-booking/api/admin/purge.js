import { requireAdmin } from '../../lib/admin.js';
import { audit } from '../../lib/audit.js';
import { getSql } from '../../lib/db.js';
import { allowMethods, sendJson, withErrors } from '../../lib/http.js';
import { retentionDays } from '../../lib/validate.js';

// Deletes data past its retention period (RETENTION_DAYS, default 365, after the train arrives):
// bookings with their passengers, trips with no bookings left, and old audit events.
// Runs daily from Vercel Cron (GET with CRON_SECRET) or by an admin (POST with ADMIN_API_KEY).
export default withErrors('admin-purge', async (req, res) => {
  if (!allowMethods(req, res, ['GET', 'POST'])) return;
  await requireAdmin(req, { allowCron: req.method === 'GET' });
  const days = retentionDays(process.env.RETENTION_DAYS);
  const sql = getSql();
  const [bookings, trips, events] = await sql.transaction([
    sql.query(
      `DELETE FROM bookings b USING trips tr
       WHERE tr.id = b.trip_id AND tr.arrives_at < now() - make_interval(days => $1)
       RETURNING b.id`,
      [days],
    ),
    sql.query(
      `DELETE FROM trips tr
       WHERE tr.arrives_at < now() - make_interval(days => $1)
         AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.trip_id = tr.id)
       RETURNING tr.id`,
      [days],
    ),
    sql.query('DELETE FROM audit_log WHERE created_at < now() - make_interval(days => $1) RETURNING id', [days]),
  ]);
  const summary = { retentionDays: days, bookingsDeleted: bookings.length, tripsDeleted: trips.length, auditEventsDeleted: events.length };
  await audit('retention_purge', `b:${bookings.length},t:${trips.length},a:${events.length}`, req);
  sendJson(res, 200, summary);
});
