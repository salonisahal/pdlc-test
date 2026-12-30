// Pure input checks. No database, no I/O: tested with `node --test`.

export const CLASSES = ['SL', '3A', '2A', '1A'];
export const GENDERS = ['F', 'M', 'X'];
export const MAX_PASSENGERS = 6;

const STATION_RE = /^[A-Z]{2,5}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PNR_RE = /^[A-Z0-9]{10}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const EMAIL_RE = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const PHONE_RE = /^\+?[0-9]{7,15}$/;
const TRAIN_RE = /^[0-9]{4,5}$/;

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

function fail(message) {
  throw new ValidationError(message);
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function parseStationCode(value, field) {
  if (typeof value !== 'string') fail(`${field} is required`);
  const code = value.trim().toUpperCase();
  if (!STATION_RE.test(code)) fail(`${field} must be a station code of 2 to 5 letters`);
  return code;
}

export function parseDate(value, field = 'date') {
  if (typeof value !== 'string' || !DATE_RE.test(value)) fail(`${field} must be YYYY-MM-DD`);
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) fail(`${field} is not a real date`);
  return value;
}

export function parsePositiveInt(value, field, max = 2147483647) {
  const n = typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : value;
  if (!Number.isInteger(n) || n < 1 || n > max) fail(`${field} must be a whole number from 1 to ${max}`);
  return n;
}

export function validateSearch(query) {
  const q = isPlainObject(query) ? query : {};
  const from = parseStationCode(q.from, 'from');
  const to = parseStationCode(q.to, 'to');
  if (from === to) fail('from and to must be different stations');
  const date = parseDate(q.date);
  return { from, to, date };
}

export function cleanName(value) {
  if (typeof value !== 'string') fail('fullName is required');
  const name = value.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (name.length < 1 || name.length > 80) fail('fullName must be 1 to 80 characters');
  if (/[\u0000-\u001f\u007f<>]/.test(name)) fail('fullName has characters that are not allowed');
  return name;
}

export function validateEmail(value) {
  if (typeof value !== 'string') fail('contactEmail is required');
  const email = value.trim();
  if (email.length > 254 || !EMAIL_RE.test(email)) fail('contactEmail is not a valid email address');
  return email.toLowerCase();
}

export function validatePhone(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') fail('contactPhone must be text');
  const phone = value.replace(/[\s()-]/g, '');
  if (!PHONE_RE.test(phone)) fail('contactPhone must be 7 to 15 digits, optionally starting with +');
  return phone;
}

export function validatePassenger(p, i) {
  if (!isPlainObject(p)) fail(`passengers[${i}] must be an object`);
  const fullName = cleanName(p.fullName);
  const age = typeof p.age === 'string' && /^\d{1,3}$/.test(p.age) ? Number(p.age) : p.age;
  if (!Number.isInteger(age) || age < 0 || age > 120) fail(`passengers[${i}].age must be a whole number from 0 to 120`);
  let gender = null;
  if (p.gender !== undefined && p.gender !== null && p.gender !== '') {
    if (typeof p.gender !== 'string' || !GENDERS.includes(p.gender)) fail(`passengers[${i}].gender must be F, M or X`);
    gender = p.gender;
  }
  return { fullName, age, gender };
}

export function validateBooking(body) {
  if (!isPlainObject(body)) fail('Request body must be a JSON object');
  const tripId = parsePositiveInt(body.tripId, 'tripId');
  const contactEmail = validateEmail(body.contactEmail);
  const contactPhone = validatePhone(body.contactPhone);
  if (!Array.isArray(body.passengers) || body.passengers.length < 1) fail('passengers must list at least one passenger');
  if (body.passengers.length > MAX_PASSENGERS) fail(`A booking can have at most ${MAX_PASSENGERS} passengers`);
  const passengers = body.passengers.map(validatePassenger);

  let seatNumbers = null;
  if (body.seatNumbers !== undefined && body.seatNumbers !== null) {
    if (!Array.isArray(body.seatNumbers)) fail('seatNumbers must be a list');
    if (body.seatNumbers.length !== passengers.length) fail('seatNumbers must have one seat per passenger');
    seatNumbers = body.seatNumbers.map((s, i) => parsePositiveInt(s, `seatNumbers[${i}]`, 500));
    if (new Set(seatNumbers).size !== seatNumbers.length) fail('seatNumbers must not repeat a seat');
  }
  return { tripId, contactEmail, contactPhone, passengers, seatNumbers };
}

export function validateManage(body) {
  if (!isPlainObject(body)) fail('Request body must be a JSON object');
  if (typeof body.pnr !== 'string') fail('pnr is required');
  const pnr = body.pnr.trim().toUpperCase();
  if (!PNR_RE.test(pnr)) fail('pnr must be 10 letters or digits');
  if (typeof body.manageToken !== 'string' || !TOKEN_RE.test(body.manageToken.trim())) fail('manageToken is not valid');
  return { pnr, manageToken: body.manageToken.trim() };
}

export function validateAdminTrip(body) {
  if (!isPlainObject(body)) fail('Request body must be a JSON object');
  if (typeof body.trainNumber !== 'string' || !TRAIN_RE.test(body.trainNumber)) fail('trainNumber must be 4 or 5 digits');
  const from = parseStationCode(body.from, 'from');
  const to = parseStationCode(body.to, 'to');
  if (from === to) fail('from and to must be different stations');
  const departsAt = parseInstant(body.departsAt, 'departsAt');
  const arrivesAt = parseInstant(body.arrivesAt, 'arrivesAt');
  if (new Date(arrivesAt) <= new Date(departsAt)) fail('arrivesAt must be after departsAt');
  if (typeof body.class !== 'string' || !CLASSES.includes(body.class)) fail(`class must be one of ${CLASSES.join(', ')}`);
  const totalSeats = parsePositiveInt(body.totalSeats, 'totalSeats', 500);
  const fareCents = body.fareCents === 0 ? 0 : parsePositiveInt(body.fareCents, 'fareCents', 100000000);
  return { trainNumber: body.trainNumber, from, to, departsAt, arrivesAt, class: body.class, totalSeats, fareCents };
}

// Retention period in days from the environment: default 365, never below 30 or above 3650.
export function retentionDays(value) {
  const n = Number.parseInt(value ?? '', 10);
  if (!Number.isInteger(n)) return 365;
  return Math.min(3650, Math.max(30, n));
}

function parseInstant(value, field) {
  // ISO 8601 with an explicit offset, so the time is never read in the server's zone.
  if (typeof value !== 'string' || value.length > 40 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) {
    fail(`${field} must be an ISO date-time with a time zone, e.g. 2027-01-15T06:00:00+05:30`);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) fail(`${field} is not a real date-time`);
  return d.toISOString();
}
