// Employee queries shared by the list and detail endpoints.
import { query } from './db.js';
import { ValidationError } from './validate.js';

export const EMPLOYEE_SELECT = `
  SELECT e.id, e.employee_code, e.full_name, e.work_email, e.phone, e.job_title,
         e.department_id, d.name AS department_name,
         e.manager_id, m.full_name AS manager_name,
         to_char(e.hire_date, 'YYYY-MM-DD') AS hire_date, e.status, e.created_at, e.updated_at
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN employees m ON m.id = e.manager_id AND m.deleted_at IS NULL`;

export async function getEmployee(id) {
  const rows = await query(`${EMPLOYEE_SELECT} WHERE e.id = $1 AND e.deleted_at IS NULL`, [id]);
  return rows[0] || null;
}

// The department and manager must exist; a manager cannot be the employee or one of their reports.
export async function checkReferences({ department_id, manager_id }, selfId = null) {
  if (department_id) {
    const d = await query('SELECT 1 FROM departments WHERE id = $1', [department_id]);
    if (!d.length) throw new ValidationError('department_id does not match a department');
  }
  if (manager_id) {
    if (selfId && manager_id === selfId) throw new ValidationError('An employee cannot be their own manager');
    const m = await query('SELECT 1 FROM employees WHERE id = $1 AND deleted_at IS NULL', [manager_id]);
    if (!m.length) throw new ValidationError('manager_id does not match an employee');
    if (selfId) {
      const loop = await query(
        `WITH RECURSIVE chain(id, depth) AS (
           SELECT manager_id, 1 FROM employees WHERE id = $1
           UNION ALL
           SELECT e.manager_id, c.depth + 1 FROM employees e JOIN chain c ON e.id = c.id
            WHERE c.id IS NOT NULL AND c.depth < 50
         )
         SELECT 1 FROM chain WHERE id = $2 LIMIT 1`,
        [manager_id, selfId],
      );
      if (loop.length) throw new ValidationError('That manager reports to this employee');
    }
  }
}
