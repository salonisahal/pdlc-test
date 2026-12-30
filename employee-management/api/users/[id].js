import { query } from '../../lib/db.js';
import { send, methodNotAllowed, readBody, handleError } from '../../lib/http.js';
import { requireUser } from '../../lib/auth.js';
import { audit } from '../../lib/audit.js';
import { requireUuid, validateUserUpdate, single, ValidationError } from '../../lib/validate.js';
import { hashPassword } from '../../lib/security.js';

export default async function handler(req, res) {
  if (req.method !== 'PUT') return methodNotAllowed(res, ['PUT']);
  try {
    const admin = await requireUser(req, res, ['admin']);
    if (!admin) return;
    const id = requireUuid(single(req.query?.id));
    const changes = validateUserUpdate(readBody(req));

    // An admin cannot lock themselves out by demoting or deactivating their own account.
    if (id === admin.id && (changes.active === false || changes.role === 'hr')) {
      throw new ValidationError('You cannot demote or deactivate your own account');
    }

    const sets = [];
    const params = [id];
    if ('role' in changes) {
      params.push(changes.role);
      sets.push(`role = $${params.length}`);
    }
    if ('active' in changes) {
      params.push(changes.active);
      sets.push(`active = $${params.length}`);
    }
    if ('password' in changes) {
      params.push(await hashPassword(changes.password));
      sets.push(`password_hash = $${params.length}`, 'failed_logins = 0', 'locked_until = NULL');
    }
    const rows = await query(
      `UPDATE users SET ${sets.join(', ')} WHERE id = $1
       RETURNING id, email, role, active, created_at, (locked_until IS NOT NULL AND locked_until > now()) AS locked`,
      params,
    );
    if (!rows.length) return send(res, 404, { error: 'User not found' });

    // A role change, deactivation or password reset ends the user's open sessions.
    if (id !== admin.id || 'password' in changes) {
      await query('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [id, admin.session_id]);
    }
    await audit(req, {
      userId: admin.id,
      action: 'user_change',
      entity: 'user',
      entityId: id,
      detail: {
        change: 'updated',
        fields: Object.keys(changes),
        ...('role' in changes ? { role: changes.role } : {}),
        ...('active' in changes ? { active: changes.active } : {}),
      },
    });
    return send(res, 200, { user: rows[0] });
  } catch (err) {
    return handleError(res, err, 'users/[id]');
  }
}
