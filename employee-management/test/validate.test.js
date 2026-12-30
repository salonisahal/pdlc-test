import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateEmployeeCreate,
  validateEmployeeUpdate,
  validateEmployeeQuery,
  validateDepartment,
  validateLogin,
  validateUserCreate,
  validateUserUpdate,
  requireUuid,
  pageNumber,
  likePattern,
  isoDate,
  ValidationError,
} from '../lib/validate.js';

const good = {
  employee_code: 'emp-001',
  full_name: '  Asha Rao ',
  work_email: 'Asha.Rao@Example.com',
  phone: '+91 98765 43210',
  job_title: 'Engineer',
  department_id: '',
  manager_id: null,
  hire_date: '2024-02-29',
};

test('create: normalises a valid employee', () => {
  const e = validateEmployeeCreate(good);
  assert.equal(e.employee_code, 'EMP-001');
  assert.equal(e.full_name, 'Asha Rao');
  assert.equal(e.work_email, 'asha.rao@example.com');
  assert.equal(e.department_id, null);
  assert.equal(e.manager_id, null);
  assert.equal(e.status, 'active');
});

test('create: rejects missing required fields', () => {
  for (const f of ['employee_code', 'full_name', 'work_email', 'job_title', 'hire_date']) {
    assert.throws(() => validateEmployeeCreate({ ...good, [f]: '' }), ValidationError, f);
  }
});

test('create: rejects bad values', () => {
  const bad = [
    { work_email: 'not-an-email' },
    { work_email: 'a@b' },
    { employee_code: 'EMP 001' },
    { employee_code: "1'; DROP TABLE employees" },
    { phone: 'call me' },
    { hire_date: '2023-02-29' },
    { hire_date: '29/02/2024' },
    { status: 'retired' },
    { department_id: 'nope' },
    { full_name: 'x'.repeat(121) },
    { full_name: 'tab\there' },
    { full_name: 42 },
  ];
  for (const b of bad) {
    assert.throws(() => validateEmployeeCreate({ ...good, ...b }), ValidationError, JSON.stringify(b));
  }
});

test('create: rejects unknown fields and non-objects', () => {
  assert.throws(() => validateEmployeeCreate({ ...good, salary: 1 }), /Unknown field/);
  assert.throws(() => validateEmployeeCreate(null), ValidationError);
  assert.throws(() => validateEmployeeCreate([]), ValidationError);
});

test('update: returns only sent fields and refuses empty updates', () => {
  assert.deepEqual(validateEmployeeUpdate({ status: 'on_leave' }), { status: 'on_leave' });
  assert.deepEqual(validateEmployeeUpdate({ phone: '' }), { phone: null });
  assert.throws(() => validateEmployeeUpdate({}), /No fields/);
  assert.throws(() => validateEmployeeUpdate({ full_name: '' }), /required/);
});

test('query: validates filters and page', () => {
  const id = '3f1c2b9e-1d2a-4b7c-9e8f-0a1b2c3d4e5f';
  assert.deepEqual(validateEmployeeQuery({ q: ' asha ', department: id, status: 'active', page: '2' }), {
    q: 'asha',
    department: id,
    status: 'active',
    page: 2,
  });
  assert.deepEqual(validateEmployeeQuery({}), { q: null, department: null, status: null, page: 1 });
  assert.throws(() => validateEmployeeQuery({ page: '-1' }), ValidationError);
  assert.throws(() => validateEmployeeQuery({ page: '1e9' }), ValidationError);
  assert.throws(() => validateEmployeeQuery({ status: 'x' }), ValidationError);
  assert.equal(validateEmployeeQuery({ page: ['3', '4'] }).page, 3);
});

test('likePattern escapes wildcards', () => {
  assert.equal(likePattern('50%_A\\'), '%50\\%\\_a\\\\%');
});

test('uuid, page and date helpers', () => {
  assert.equal(requireUuid('3F1C2B9E-1D2A-4B7C-9E8F-0A1B2C3D4E5F'), '3f1c2b9e-1d2a-4b7c-9e8f-0a1b2c3d4e5f');
  assert.throws(() => requireUuid('1 OR 1=1'), ValidationError);
  assert.equal(pageNumber(undefined), 1);
  assert.throws(() => pageNumber('0'), ValidationError);
  assert.equal(isoDate('2025-12-31', 'd'), '2025-12-31');
  assert.throws(() => isoDate('2025-13-01', 'd'), ValidationError);
});

test('department, login and users', () => {
  assert.deepEqual(validateDepartment({ name: ' Finance ' }), { name: 'Finance' });
  assert.throws(() => validateDepartment({ name: '' }), ValidationError);
  assert.deepEqual(validateLogin({ email: ' A@B.com ', password: 'x' }), { email: 'a@b.com', password: 'x' });
  assert.throws(() => validateLogin({ email: 'a@b.com' }), ValidationError);
  assert.throws(() => validateLogin({ email: 'a@b.com', password: 'x'.repeat(129) }), ValidationError);
  assert.deepEqual(validateUserCreate({ email: 'hr@example.com', password: 'correct horse battery', role: 'hr' }), {
    email: 'hr@example.com',
    password: 'correct horse battery',
    role: 'hr',
  });
  assert.throws(() => validateUserCreate({ email: 'hr@example.com', password: 'short', role: 'hr' }), /12/);
  assert.throws(() => validateUserCreate({ email: 'hr@example.com', password: 'long enough pw', role: 'root' }), ValidationError);
  assert.deepEqual(validateUserUpdate({ active: false }), { active: false });
  assert.throws(() => validateUserUpdate({ active: 'no' }), ValidationError);
  assert.throws(() => validateUserUpdate({ role: 'admin', is_superuser: true }), /Unknown field/);
});
