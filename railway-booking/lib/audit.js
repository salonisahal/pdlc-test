import { getSql } from './db.js';
import { clientIp } from './http.js';
import { hashIp, sha256Hex } from './security.js';

function ipKey() {
  // A dedicated key if one is set, otherwise a key derived from a secret the app already holds.
  // Either way the key never leaves the server and the raw IP is never stored.
  return process.env.AUDIT_HASH_KEY || sha256Hex(`audit-ip-key:v1:${process.env.DATABASE_URL || ''}`);
}

export function requestIpHash(req) {
  return hashIp(clientIp(req), ipKey());
}

// Writes one audit event. Only the event name, the PNR and the hashed IP are stored.
export async function audit(event, bookingRef, req) {
  try {
    await getSql().query(
      'INSERT INTO audit_log (event, booking_ref, ip_hash) VALUES ($1, $2, $3)',
      [event, bookingRef || null, req ? requestIpHash(req) : null],
    );
  } catch (err) {
    console.error(JSON.stringify({ fn: 'audit', event, error: err?.name || 'Error', code: err?.code || null }));
  }
}

// Failed-lookup limits: per client IP and per PNR, over a 15-minute window.
export const LOOKUP_LIMIT_PER_IP = 10;
export const LOOKUP_LIMIT_PER_PNR = 5;

export async function isLookupLimited(req, pnr) {
  const ipHash = requestIpHash(req);
  const rows = await getSql().query(
    `SELECT
       count(*) FILTER (WHERE ip_hash = $1)::int AS by_ip,
       count(*) FILTER (WHERE booking_ref = $2)::int AS by_pnr
     FROM audit_log
     WHERE event = 'lookup_failed' AND created_at > now() - interval '15 minutes'`,
    [ipHash, pnr],
  );
  const { by_ip: byIp, by_pnr: byPnr } = rows[0];
  return (ipHash !== null && byIp >= LOOKUP_LIMIT_PER_IP) || byPnr >= LOOKUP_LIMIT_PER_PNR;
}
