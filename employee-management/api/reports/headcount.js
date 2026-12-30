import { query } from '../../lib/db.js';
import { send, methodNotAllowed, handleError } from '../../lib/http.js';
import { requireUser } from '../../lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    const user = await requireUser(req, res);
    if (!user) return;
    const rows = await query(
      `SELECT d.id, coalesce(d.name, 'No department') AS department, count(e.id)::int AS active
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
        WHERE e.deleted_at IS NULL AND e.status = 'active'
        GROUP BY d.id, d.name
       UNION ALL
       SELECT d.id, d.name, 0
         FROM departments d
        WHERE NOT EXISTS (SELECT 1 FROM employees e
                           WHERE e.department_id = d.id AND e.deleted_at IS NULL AND e.status = 'active')
        ORDER BY active DESC, department`,
    );
    const total = rows.reduce((n, r) => n + r.active, 0);
    return send(res, 200, { items: rows, total });
  } catch (err) {
    return handleError(res, err, 'reports/headcount');
  }
}
