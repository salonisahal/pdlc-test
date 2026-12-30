import { query } from '../../lib/db.js';
import { send, methodNotAllowed, readBody, handleError } from '../../lib/http.js';
import { requireUser } from '../../lib/auth.js';
import { audit } from '../../lib/audit.js';
import { requireUuid, validateEmployeeUpdate, single } from '../../lib/validate.js';
import { getEmployee, checkReferences } from '../../lib/employees.js';

export default async function handler(req, res) {
  try {
    if (!['GET', 'PUT', 'DELETE'].includes(req.method)) return methodNotAllowed(res, ['GET', 'PUT', 'DELETE']);
    const roles = req.method === 'DELETE' ? ['admin'] : ['admin', 'hr'];
    const user = await requireUser(req, res, roles);
    if (!user) return;
    const id = requireUuid(single(req.query?.id));

    if (req.method === 'GET') {
      const employee = await getEmployee(id);
      if (!employee) return send(res, 404, { error: 'Employee not found' });
      return send(res, 200, { employee });
    }

    if (req.method === 'PUT') {
      const changes = validateEmployeeUpdate(readBody(req));
      const current = await getEmployee(id);
      if (!current) return send(res, 404, { error: 'Employee not found' });
      await checkReferences(changes, id);
      const cols = Object.keys(changes);
      const sets = cols.map((c, i) => `${c} = $${i + 2}`).join(', ');
      const rows = await query(
        `UPDATE employees SET ${sets}, updated_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
        [id, ...cols.map((c) => changes[c])],
      );
      if (!rows.length) return send(res, 404, { error: 'Employee not found' });
      const changed = cols.filter((c) => String(current[c] ?? '') !== String(changes[c] ?? ''));
      await audit(req, { userId: user.id, action: 'update', entity: 'employee', entityId: id, detail: { fields: changed } });
      return send(res, 200, { employee: await getEmployee(id) });
    }

    // DELETE: soft delete. The record is purged after the retention period (api/cron/purge.js).
    const rows = await query(
      'UPDATE employees SET deleted_at = now(), updated_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING id',
      [id],
    );
    if (!rows.length) return send(res, 404, { error: 'Employee not found' });
    await audit(req, { userId: user.id, action: 'delete', entity: 'employee', entityId: id });
    return send(res, 200, { ok: true });
  } catch (err) {
    return handleError(res, err, 'employees/[id]');
  }
}
