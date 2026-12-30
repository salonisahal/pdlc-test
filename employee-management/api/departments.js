import { query } from '../lib/db.js';
import { send, methodNotAllowed, readBody, handleError } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { validateDepartment } from '../lib/validate.js';

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const user = await requireUser(req, res);
      if (!user) return;
      const rows = await query(
        `SELECT d.id, d.name, count(e.id)::int AS employees
           FROM departments d
           LEFT JOIN employees e ON e.department_id = d.id AND e.deleted_at IS NULL
          GROUP BY d.id ORDER BY lower(d.name)`,
      );
      return send(res, 200, { items: rows });
    }
    if (req.method === 'POST') {
      const user = await requireUser(req, res, ['admin']);
      if (!user) return;
      const { name } = validateDepartment(readBody(req));
      const rows = await query('INSERT INTO departments (name) VALUES ($1) RETURNING id, name', [name]);
      await audit(req, { userId: user.id, action: 'create', entity: 'department', entityId: rows[0].id });
      return send(res, 201, { department: { ...rows[0], employees: 0 } });
    }
    return methodNotAllowed(res, ['GET', 'POST']);
  } catch (err) {
    return handleError(res, err, 'departments');
  }
}
