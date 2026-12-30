import { getSql } from '../../../lib/db.js';
import { allowMethods, sendJson, withErrors } from '../../../lib/http.js';
import { parsePositiveInt } from '../../../lib/validate.js';

// GET /api/trips/:id/seats -> the trip and its taken seat numbers.
export default withErrors('seats', async (req, res) => {
  if (!allowMethods(req, res, ['GET'])) return;
  const id = parsePositiveInt(req.query?.id, 'id');
  const sql = getSql();
  const trips = await sql.query(
    `SELECT tr.id, tr.total_seats, tr.class, tr.fare_cents, tr.departs_at, tr.arrives_at,
            t.number AS train_number, t.name AS train_name,
            o.code AS from_code, o.name AS from_name, d.code AS to_code, d.name AS to_name
     FROM trips tr
     JOIN trains t ON t.id = tr.train_id
     JOIN stations o ON o.id = tr.origin_station_id
     JOIN stations d ON d.id = tr.destination_station_id
     WHERE tr.id = $1`,
    [id],
  );
  if (trips.length === 0) return sendJson(res, 404, { error: 'Trip not found' });
  const taken = await sql.query(
    'SELECT seat_number FROM passengers WHERE trip_id = $1 AND NOT cancelled ORDER BY seat_number',
    [id],
  );
  const t = trips[0];
  sendJson(res, 200, {
    trip: {
      id: t.id,
      trainNumber: t.train_number,
      trainName: t.train_name,
      from: { code: t.from_code, name: t.from_name },
      to: { code: t.to_code, name: t.to_name },
      departsAt: new Date(t.departs_at).toISOString(),
      arrivesAt: new Date(t.arrives_at).toISOString(),
      class: t.class,
      fareCents: t.fare_cents,
      bookable: new Date(t.departs_at) > new Date(),
    },
    totalSeats: t.total_seats,
    taken: taken.map((r) => r.seat_number),
  });
});
