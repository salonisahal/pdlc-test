import { query } from '../../lib/db.js';
import { send, methodNotAllowed, readBody, handleError } from '../../lib/http.js';
import { requireUser } from '../../lib/auth.js';
import { audit } from '../../lib/audit.js';
import {
  validateEmployeeCreate,
  validateEmployeeQuery,
  likePattern,
  single,
  PAGE_SIZE,
  EMPLOYEE_FIELD_NAMES,
} from '../../lib/validate.js';
import { getEmployee, checkReferences } from '../../lib/employees.js';

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') return await list(req, res);
    if (req.method === 'POST') return await create(req, res);
    return methodNotAllowed(res, ['GET', 'POST']);
  } catch (err) {
    return handleError(res, err, 'employees');
  }
}

async function list(req, res) {
  const user = await requireUser(req, res);
  if (!user) return;

  // Lookup mode for the manager picker: ids, codes and names only.
  if (single(req.query?.lookup) === '1') {
    const rows = await query(
      `SELECT id, employee_code, full_name FROM employees
        WHERE deleted_at IS NULL AND status <> 'terminated'
        ORDER BY lower(full_name) LIMIT 500`,
    );
    return send(res, 200, { items: rows });
  }

  const f = validateEmployeeQuery(req.query || {});
  const where = ['e.deleted_at IS NULL'];
  const params = [];
  if (f.q) {
    params.push(likePattern(f.q));
    const p = `$${params.length}`;
    where.push(`(lower(e.full_name) LIKE ${p} OR lower(e.employee_code) LIKE ${p} OR lower(e.job_title) LIKE ${p})`);
  }
  if (f.department) {
    params.push(f.department);
    where.push(`e.department_id = $${params.length}`);
  }
  if (f.status) {
    params.push(f.status);
    where.push(`e.status = $${params.length}`);
  }
  const whereSql = where.join(' AND ');
  params.push(PAGE_SIZE, (f.page - 1) * PAGE_SIZE);
  const rows = await query(
    `SELECT e.id, e.employee_code, e.full_name, e.job_title, e.status,
            d.name AS department_name, count(*) OVER () AS total
       FROM employees e LEFT JOIN departments d ON d.id = e.department_id
      WHERE ${whereSql}
      ORDER BY lower(e.full_name), e.employee_code
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  let total = rows.length ? Number(rows[0].total) : 0;
  if (!rows.length && f.page > 1) {
    const c = await query(`SELECT count(*)::int AS n FROM employees e WHERE ${whereSql}`, params.slice(0, -2));
    total = c[0].n;
  }
  return send(res, 200, {
    items: rows.map(({ total: _t, ...r }) => r),
    page: f.page,
    pageSize: PAGE_SIZE,
    total,
  });
}

async function create(req, res) {
  const user = await requireUser(req, res, ['admin', 'hr']);
  if (!user) return;
  const e = validateEmployeeCreate(readBody(req));
  await checkReferences(e);
  const cols = EMPLOYEE_FIELD_NAMES;
  const rows = await query(
    `INSERT INTO employees (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    cols.map((c) => e[c]),
  );
  const id = rows[0].id;
  await audit(req, { userId: user.id, action: 'create', entity: 'employee', entityId: id, detail: { fields: cols } });
  return send(res, 201, { employee: await getEmployee(id) });
}
