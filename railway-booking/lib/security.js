// Tokens, hashes and masking. Pure functions over node:crypto: tested with `node --test`.
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

// No 0/O or 1/I so a PNR read aloud or copied by hand is not misread.
const PNR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generatePnr() {
  let pnr = '';
  for (let i = 0; i < 10; i += 1) pnr += PNR_ALPHABET[randomInt(PNR_ALPHABET.length)];
  return pnr;
}

// 256 random bits, shown to the customer once. Only its hash is stored.
export function generateManageToken() {
  return randomBytes(32).toString('base64url');
}

export function sha256Hex(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hashToken(token) {
  return sha256Hex(`manage-token:v1:${token}`);
}

// Compares two strings in constant time, after hashing so lengths never leak.
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

// Keyed hash of the client IP for the audit log and rate limiting. The raw IP is never stored.
export function hashIp(ip, key) {
  if (!ip || !key) return null;
  return createHmac('sha256', key).update(`ip:v1:${ip}`).digest('hex').slice(0, 32);
}

export function maskEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) return '***';
  const [local, domain] = [email.slice(0, email.lastIndexOf('@')), email.slice(email.lastIndexOf('@') + 1)];
  return `${local.slice(0, 1)}***@${domain}`;
}

export function maskPhone(phone) {
  if (typeof phone !== 'string' || phone.length === 0) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}
