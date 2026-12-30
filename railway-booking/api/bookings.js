import { randomUUID } from 'node:crypto';
import { requestIpHash } from '../lib/audit.js';
import { getSql } from '../lib/db.js';
import { allowMethods, readJsonBody, sendJson, withErrors } from '../lib/http.js';
import { generateManageToken, generatePnr, hashToken } from '../lib/security.js';
import { validateBooking } from '../lib/validate.js';

const INSERT_BOOKING = `
  INSERT INTO bookings (id, pnr, trip_id, contact_email, contact_phone, manage_token_hash, status, total_cents)
  SELECT $1, $2, tr.id, $4, $5, $6, 'confirmed', tr.fare_cents * $7
  FROM trips tr WHERE tr.id = $3 AND tr.departs_at > now()`;

// Seats picked by the customer. A seat someone else holds breaks the unique index: 409.
const INSERT_CHOSEN = `
  INSERT INTO passengers (booking_id, trip_id, full_name, age, gender, seat_number)
  SELECT $1, $3, p.full_name, p.age, p.gender, p.seat
  FROM jsonb_to_recordset($2::jsonb) AS p(idx int, full_name text, age int, gender text, seat int)
  JOIN trips tr ON tr.id = $3 AND p.seat BETWEEN 1 AND tr.total_seats`;

// No seats picked: take the lowest free seat numbers.
const INSERT_AUTO = `
  WITH p AS (
    SELECT * FROM jsonb_to_recordset($2::jsonb) AS x(idx int, full_name text, age int, gender text, seat int)
  ), free AS (
    SELECT s AS seat_number, row_number() OVER (ORDER BY s) AS rn
    FROM trips tr CROSS JOIN generate_series(1, tr.total_seats) AS s
    WHERE tr.id = $3
      AND NOT EXISTS (SELECT 1 FROM passengers q WHERE q.trip_id = $3 AND q.seat_number = s AND NOT q.cancelled)
  )
  INSERT INTO passengers (booking_id, trip_id, full_name, age, gender, seat_number)
  SELECT $1, $3, p.full_name, p.age, p.gender, f.seat_number
  FROM p JOIN free f ON f.rn = p.idx`;

// Fails the whole transaction (division by zero) unless every passenger got a seat.
const CHECK_ALL_SEATED = `
  SELECT 1 / (SELECT CASE WHEN count(*) = $2 THEN 1 ELSE 0 END FROM passengers WHERE booking_id = $1) AS ok`;

const SEATS_OF_BOOKING = 'SELECT seat_number FROM passengers WHERE booking_id = $1 ORDER BY seat_number';

function isSeatConflict(err) {
  return (err?.code === '23505' && err?.constraint === 'passengers_trip_seat_live_uq')
    || err?.code === '22012' // not every passenger could be seated
    || err?.code === '23503'; // the trip departed between the check and the insert
}

export default withErrors('bookings', async (req, res) => {
  if (!allowMethods(req, res, ['POST'])) return;
  const input = validateBooking(readJsonBody(req));
  const sql = getSql();

  const trips = await sql.query('SELECT id, total_seats, departs_at > now() AS bookable FROM trips WHERE id = $1', [input.tripId]);
  if (trips.length === 0) return sendJson(res, 404, { error: 'Trip not found' });
  if (!trips[0].bookable) return sendJson(res, 409, { error: 'This train has already departed' });
  if (input.seatNumbers && input.seatNumbers.some((s) => s > trips[0].total_seats)) {
    return sendJson(res, 400, { error: `Seat numbers must be from 1 to ${trips[0].total_seats}` });
  }

  const passengersJson = JSON.stringify(input.passengers.map((p, i) => ({
    idx: i + 1,
    full_name: p.fullName,
    age: p.age,
    gender: p.gender,
    seat: input.seatNumbers ? input.seatNumbers[i] : null,
  })));
  const count = input.passengers.length;
  const ipHash = requestIpHash(req);

  // Retries cover a PNR collision, and a race for the same free seats when seats are auto-assigned.
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const id = randomUUID();
    const pnr = generatePnr();
    const manageToken = generateManageToken();
    try {
      const results = await sql.transaction([
        sql.query(INSERT_BOOKING, [id, pnr, input.tripId, input.contactEmail, input.contactPhone, hashToken(manageToken), count]),
        sql.query(input.seatNumbers ? INSERT_CHOSEN : INSERT_AUTO, [id, passengersJson, input.tripId]),
        sql.query(CHECK_ALL_SEATED, [id, count]),
        sql.query("INSERT INTO audit_log (event, booking_ref, ip_hash) VALUES ('booking_created', $1, $2)", [pnr, ipHash]),
        sql.query('SELECT total_cents FROM bookings WHERE id = $1', [id]),
        sql.query(SEATS_OF_BOOKING, [id]),
      ]);
      const totalCents = results[4][0].total_cents;
      const seats = results[5].map((r) => r.seat_number);
      return sendJson(res, 201, { pnr, manageToken, seats, totalCents });
    } catch (err) {
      const pnrClash = err?.code === '23505' && err?.constraint === 'bookings_pnr_key';
      const retryableSeatRace = !input.seatNumbers && err?.code === '23505' && err?.constraint === 'passengers_trip_seat_live_uq';
      if ((pnrClash || retryableSeatRace) && attempt < 3) continue;
      if (isSeatConflict(err)) {
        return sendJson(res, 409, {
          error: input.seatNumbers
            ? 'One or more of those seats was just taken. Pick other seats.'
            : 'Not enough seats are left on this train.',
        });
      }
      throw err;
    }
  }
  return sendJson(res, 409, { error: 'Not enough seats are left on this train.' });
});
