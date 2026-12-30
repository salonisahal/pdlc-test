import { requestIpHash } from '../../lib/audit.js';
import { getSql } from '../../lib/db.js';
import { allowMethods, readJsonBody, sendJson, withErrors } from '../../lib/http.js';
import { authoriseBooking, bookingView } from '../../lib/manage.js';
import { validateManage } from '../../lib/validate.js';

// POST /api/bookings/cancel {pnr, manageToken}: cancels the booking and frees its seats.
export default withErrors('cancel', async (req, res) => {
  if (!allowMethods(req, res, ['POST'])) return;
  const input = validateManage(readJsonBody(req));
  const bookingId = await authoriseBooking(req, input);
  const sql = getSql();
  const [updated] = await sql.transaction([
    sql.query(
      `UPDATE bookings b SET status = 'cancelled', cancelled_at = now()
       FROM trips tr
       WHERE b.id = $1 AND b.status = 'confirmed' AND tr.id = b.trip_id AND tr.departs_at > now()
       RETURNING b.id`,
      [bookingId],
    ),
    sql.query(
      `UPDATE passengers p SET cancelled = true
       FROM bookings b
       WHERE p.booking_id = $1 AND b.id = p.booking_id AND b.status = 'cancelled'`,
      [bookingId],
    ),
    sql.query(
      `INSERT INTO audit_log (event, booking_ref, ip_hash)
       SELECT 'booking_cancelled', $2, $3 FROM bookings WHERE id = $1 AND status = 'cancelled' AND cancelled_at = now()`,
      [bookingId, input.pnr, requestIpHash(req)],
    ),
  ]);
  if (updated.length === 0) {
    return sendJson(res, 409, { error: 'This booking cannot be cancelled: it is already cancelled or the train has departed.', booking: await bookingView(bookingId) });
  }
  sendJson(res, 200, { booking: await bookingView(bookingId) });
});
