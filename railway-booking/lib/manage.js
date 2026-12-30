import { audit, isLookupLimited } from './audit.js';
import { getSql } from './db.js';
import { HttpError } from './http.js';
import { hashToken, maskEmail, maskPhone, safeEqual } from './security.js';

const NOT_FOUND = 'No booking matches that PNR and manage code.';

// Proves the caller holds the booking's manage token. Failures are audited and rate-limited.
// The same answer is given for "no such PNR" and "wrong token", so PNRs cannot be probed.
export async function authoriseBooking(req, { pnr, manageToken }) {
  if (await isLookupLimited(req, pnr)) {
    await audit('rate_limited', pnr, req);
    throw new HttpError(429, 'Too many attempts. Wait 15 minutes and try again.');
  }
  const rows = await getSql().query(
    'SELECT id, pnr, manage_token_hash FROM bookings WHERE pnr = $1',
    [pnr],
  );
  const ok = rows.length === 1 && safeEqual(rows[0].manage_token_hash, hashToken(manageToken));
  if (!ok) {
    await audit('lookup_failed', pnr, req);
    throw new HttpError(404, NOT_FOUND);
  }
  return rows[0].id;
}

// The booking as the customer sees it: contact details masked.
export async function bookingView(bookingId) {
  const sql = getSql();
  const [rows, passengers] = await Promise.all([
    sql.query(
      `SELECT b.pnr, b.status, b.total_cents, b.contact_email, b.contact_phone, b.created_at, b.cancelled_at,
              tr.id AS trip_id, tr.departs_at, tr.arrives_at, tr.class, t.number AS train_number, t.name AS train_name,
              o.code AS from_code, o.name AS from_name, d.code AS to_code, d.name AS to_name
       FROM bookings b
       JOIN trips tr ON tr.id = b.trip_id
       JOIN trains t ON t.id = tr.train_id
       JOIN stations o ON o.id = tr.origin_station_id
       JOIN stations d ON d.id = tr.destination_station_id
       WHERE b.id = $1`,
      [bookingId],
    ),
    sql.query('SELECT full_name, age, gender, seat_number FROM passengers WHERE booking_id = $1 ORDER BY seat_number', [bookingId]),
  ]);
  const b = rows[0];
  return {
    pnr: b.pnr,
    status: b.status,
    totalCents: b.total_cents,
    contactEmail: maskEmail(b.contact_email),
    contactPhone: maskPhone(b.contact_phone),
    createdAt: new Date(b.created_at).toISOString(),
    cancelledAt: b.cancelled_at ? new Date(b.cancelled_at).toISOString() : null,
    cancellable: b.status === 'confirmed' && new Date(b.departs_at) > new Date(),
    trip: {
      id: b.trip_id,
      trainNumber: b.train_number,
      trainName: b.train_name,
      from: { code: b.from_code, name: b.from_name },
      to: { code: b.to_code, name: b.to_name },
      departsAt: new Date(b.departs_at).toISOString(),
      arrivesAt: new Date(b.arrives_at).toISOString(),
      class: b.class,
    },
    passengers: passengers.map((p) => ({ fullName: p.full_name, age: p.age, gender: p.gender, seatNumber: p.seat_number })),
  };
}
