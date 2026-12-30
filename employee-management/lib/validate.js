// Pure input validation. No database, no I/O: tested with `node --test`.

export const STATUSES = ['active', 'on_leave', 'terminated'];
export const ROLES = ['admin', 'hr'];
export const PAGE_SIZE = 25;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
const CODE_RE = /^[A-Za-z0-9-]{1,20}$/;
const PHONE_RE = /^\+?[0-9 ()-]{7,20}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

function fail(message) {
  throw new ValidationError(message);
}

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function requireUuid(value, field = 'id') {
  if (!isUuid(value)) fail(`${field} is not a valid id`);
  return value.toLowerCase();
}

// A trimmed string between min and max characters. Rejects control characters.
export function text(value, field, { min = 1, max = 120 } = {}) {
  if (typeof value !== 'string') fail(`${field} must be text`);
  const v = value.trim();
  if (v.length < min) fail(min === 1 ? `${field} is required` : `${field} must be at least ${min} characters`);
  if (v.length > max) fail(`${field} must be at most ${max} characters`);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(v)) fail(`${field} contains invalid characters`);
  return v;
}

export function email(value, field = 'email') {
  const v = text(value, field, { min: 3, max: 254 }).toLowerCase();
  if (!EMAIL_RE.test(v)) fail(`${field} is not a valid email address`);
  return v;
}

export function isoDate(value, field) {
  if (typeof value !== 'string') fail(`${field} must be a date (YYYY-MM-DD)`);
  const m = DATE_RE.exec(value.trim());
  if (!m) fail(`${field} must be a date (YYYY-MM-DD)`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    fail(`${field} is not a real date`);
  }
  if (y < 1950 || y > 2100) fail(`${field} is out of range`);
  return m[0];
}

function optional(value) {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

export function oneOf(value, allowed, field) {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    fail(`${field} must be one of: ${allowed.join(', ')}`);
  }
  return value;
}

export function requireObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Request body must be a JSON object');
  return body;
}

const EMPLOYEE_FIELDS = {
  employee_code: (v) => {
    const c = text(v, 'employee_code', { max: 20 });
    if (!CODE_RE.test(c)) fail('employee_code may contain only letters, digits and "-"');
    return c.toUpperCase();
  },
  full_name: (v) => text(v, 'full_name', { max: 120 }),
  work_email: (v) => email(v, 'work_email'),
  phone: (v) => {
    if (optional(v)) return null;
    const p = text(v, 'phone', { min: 7, max: 20 });
    if (!PHONE_RE.test(p)) fail('phone may contain only digits, spaces, "+", "-" and brackets');
    return p;
  },
  job_title: (v) => text(v, 'job_title', { max: 120 }),
  department_id: (v) => (optional(v) ? null : requireUuid(v, 'department_id')),
  manager_id: (v) => (optional(v) ? null : requireUuid(v, 'manager_id')),
  hire_date: (v) => isoDate(v, 'hire_date'),
  status: (v) => oneOf(v, STATUSES, 'status'),
};

export const EMPLOYEE_FIELD_NAMES = Object.keys(EMPLOYEE_FIELDS);
const REQUIRED_EMPLOYEE = ['employee_code', 'full_name', 'work_email', 'job_title', 'hire_date'];

// Full record for create. Unknown fields are rejected so typos do not pass silently.
export function validateEmployeeCreate(body) {
  requireObject(body);
  rejectUnknown(body, EMPLOYEE_FIELD_NAMES);
  const out = {};
  for (const f of REQUIRED_EMPLOYEE) {
    if (optional(body[f])) fail(`${f} is required`);
  }
  for (const [f, check] of Object.entries(EMPLOYEE_FIELDS)) {
    if (f === 'status' && optional(body[f])) {
      out.status = 'active';
      continue;
    }
    out[f] = check(body[f]);
  }
  return out;
}

// Partial record for update: only the fields sent are checked and returned.
export function validateEmployeeUpdate(body) {
  requireObject(body);
  rejectUnknown(body, EMPLOYEE_FIELD_NAMES);
  const out = {};
  for (const [f, check] of Object.entries(EMPLOYEE_FIELDS)) {
    if (!(f in body)) continue;
    if (REQUIRED_EMPLOYEE.includes(f) && optional(body[f])) fail(`${f} is required`);
    out[f] = check(body[f]);
  }
  if (Object.keys(out).length === 0) fail('No fields to update');
  return out;
}

export function validateDepartment(body) {
  requireObject(body);
  rejectUnknown(body, ['name']);
  return { name: text(body.name, 'name', { max: 80 }) };
}

export function password(value, field = 'password') {
  if (typeof value !== 'string') fail(`${field} must be text`);
  if (value.length < 12) fail(`${field} must be at least 12 characters`);
  if (value.length > 128) fail(`${field} must be at most 128 characters`);
  return value;
}

export function validateLogin(body) {
  requireObject(body);
  if (typeof body.email !== 'string' || typeof body.password !== 'string') fail('email and password are required');
  if (body.email.length > 254 || body.password.length > 128 || body.password.length === 0) {
    fail('email and password are required');
  }
  return { email: body.email.trim().toLowerCase(), password: body.password };
}

export function validateUserCreate(body) {
  requireObject(body);
  rejectUnknown(body, ['email', 'password', 'role']);
  return {
    email: email(body.email),
    password: password(body.password),
    role: oneOf(body.role, ROLES, 'role'),
  };
}

export function validateUserUpdate(body) {
  requireObject(body);
  rejectUnknown(body, ['role', 'active', 'password']);
  const out = {};
  if ('role' in body) out.role = oneOf(body.role, ROLES, 'role');
  if ('active' in body) {
    if (typeof body.active !== 'boolean') fail('active must be true or false');
    out.active = body.active;
  }
  if ('password' in body) out.password = password(body.password);
  if (Object.keys(out).length === 0) fail('No fields to update');
  return out;
}

export function pageNumber(value) {
  if (value === undefined || value === '') return 1;
  const s = String(value);
  if (!/^\d{1,5}$/.test(s)) fail('page must be a positive number');
  const n = Number(s);
  if (n < 1) fail('page must be a positive number');
  return n;
}

// Query string for the employee list.
export function validateEmployeeQuery(query = {}) {
  const out = { q: null, department: null, status: null, page: pageNumber(single(query.page)) };
  const q = single(query.q);
  if (!optional(q)) out.q = text(q, 'q', { max: 80 });
  const dep = single(query.department);
  if (!optional(dep)) out.department = requireUuid(dep, 'department');
  const st = single(query.status);
  if (!optional(st)) out.status = oneOf(st, STATUSES, 'status');
  return out;
}

// Vercel gives repeated query keys as arrays; take the first one.
export function single(v) {
  return Array.isArray(v) ? v[0] : v;
}

function rejectUnknown(body, allowed) {
  for (const k of Object.keys(body)) {
    if (!allowed.includes(k)) fail(`Unknown field: ${String(k).slice(0, 40)}`);
  }
}

// Escape LIKE wildcards so a search for "50%" matches the text, not a pattern.
export function likePattern(q) {
  return `%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
