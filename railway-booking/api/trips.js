import { getSql } from '../lib/db.js';
import { allowMethods, sendJson, withErrors } from '../lib/http.js';
import { validateSearch } from '../lib/validate.js';

// GET /api/trips?from=NDLS&to=BCT&date=2027-01-15
// Dates are calendar days in India Standard Time.
export default withErrors('trips', async (req, res) => {
  if (!allowMethods(req, res, ['GET'])) return;
  const { from, to, date } = validateSearch(req.query);
  const rows = await getSql().query(
    `SELECT tr.id, t.number AS train_number, t.name AS train_name,
            o.code AS from_code, o.name AS from_name, d.code AS to_code, d.name AS to_name,
            tr.departs_at, tr.arrives_at, tr.class, tr.fare_cents, tr.total_seats,
            tr.total_seats - (SELECT count(*) FROM passengers p WHERE p.trip_id = tr.id AND NOT p.cancelled)::int AS seats_left
     FROM trips tr
     JOIN trains t ON t.id = tr.train_id
     JOIN stations o ON o.id = tr.origin_station_id
     JOIN stations d ON d.id = tr.destination_station_id
     WHERE o.code = $1 AND d.code = $2
       AND tr.departs_at >= ($3::date)::timestamp AT TIME ZONE 'Asia/Kolkata'
       AND tr.departs_at < ($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
       AND tr.departs_at > now()
     ORDER BY tr.departs_at, t.number, array_position(ARRAY['SL','3A','2A','1A'], tr.class)
     LIMIT 200`,
    [from, to, date],
  );
  sendJson(res, 200, {
    trips: rows.map((r) => ({
      id: r.id,
      trainNumber: r.train_number,
      trainName: r.train_name,
      from: { code: r.from_code, name: r.from_name },
      to: { code: r.to_code, name: r.to_name },
      departsAt: new Date(r.departs_at).toISOString(),
      arrivesAt: new Date(r.arrives_at).toISOString(),
      class: r.class,
      fareCents: r.fare_cents,
      totalSeats: r.total_seats,
      seatsLeft: Math.max(0, r.seats_left),
    })),
  });
});
