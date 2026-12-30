import { requireAdmin } from '../../lib/admin.js';
import { audit } from '../../lib/audit.js';
import { getSql } from '../../lib/db.js';
import { allowMethods, readJsonBody, sendJson, withErrors } from '../../lib/http.js';
import { validateAdminTrip } from '../../lib/validate.js';

// POST /api/admin/trips (Authorization: Bearer <ADMIN_API_KEY>)
// Adds a trip, or updates the arrival, seats and fare of the same train, departure and class.
// Seats cannot drop below the highest seat number already booked.
export default withErrors('admin-trips', async (req, res) => {
  if (!allowMethods(req, res, ['POST'])) return;
  await requireAdmin(req);
  const t = validateAdminTrip(readJsonBody(req));
  const sql = getSql();

  const refs = await sql.query(
    `SELECT (SELECT id FROM trains WHERE number = $1) AS train_id,
            (SELECT id FROM stations WHERE code = $2) AS origin_id,
            (SELECT id FROM stations WHERE code = $3) AS destination_id`,
    [t.trainNumber, t.from, t.to],
  );
  const { train_id: trainId, origin_id: originId, destination_id: destinationId } = refs[0];
  if (!trainId) return sendJson(res, 400, { error: 'Unknown trainNumber' });
  if (!originId || !destinationId) return sendJson(res, 400, { error: 'Unknown station code' });

  const rows = await sql.query(
    `INSERT INTO trips (train_id, origin_station_id, destination_station_id, departs_at, arrives_at, class, total_seats, fare_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (train_id, departs_at, class) DO UPDATE
       SET arrives_at = EXCLUDED.arrives_at, total_seats = EXCLUDED.total_seats, fare_cents = EXCLUDED.fare_cents
       WHERE trips.origin_station_id = EXCLUDED.origin_station_id
         AND trips.destination_station_id = EXCLUDED.destination_station_id
         AND EXCLUDED.total_seats >= (SELECT coalesce(max(seat_number), 0) FROM passengers p WHERE p.trip_id = trips.id AND NOT p.cancelled)
     RETURNING id, (xmax = 0) AS inserted`,
    [trainId, originId, destinationId, t.departsAt, t.arrivesAt, t.class, t.totalSeats, t.fareCents],
  );
  if (rows.length === 0) {
    return sendJson(res, 409, { error: 'That trip exists with a different route, or seats are already booked above totalSeats' });
  }
  await audit('admin_action', `trip:${rows[0].id}`, req);
  sendJson(res, rows[0].inserted ? 201 : 200, { id: rows[0].id, created: rows[0].inserted });
});
