import { query } from '../../lib/db.js';
import { send, methodNotAllowed, readBody, handleError } from '../../lib/http.js';
import { requireUser } from '../../lib/auth.js';
import { audit } from '../../lib/audit.js';
import { validateUserCreate } from '../../lib/validate.js';
import { hashPassword } from '../../lib/security.js';

export default async function handler(req, res) {
  try {
    if (!['GET', 'POST'].includes(req.method)) return methodNotAllowed(res, ['GET', 'POST']);
    const user = await requireUser(req, res, ['admin']);
    if (!user) return;

    if (req.method === 'GET') {
      const rows = await query(
        `SELECT id, email, role, active, created_at,
                (locked_until IS NOT NULL AND locked_until > now()) AS locked
           FROM users ORDER BY role, email`,
      );
      return send(res, 200, { items: rows });
    }

    const u = validateUserCreate(readBody(req));
    const hash = await hashPassword(u.password);
    const rows = await query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id, email, role, active, created_at',
      [u.email, hash, u.role],
    );
    await audit(req, {
      userId: user.id,
      action: 'user_change',
      entity: 'user',
      entityId: rows[0].id,
      detail: { change: 'created', role: u.role },
    });
    return send(res, 201, { user: { ...rows[0], locked: false } });
  } catch (err) {
    return handleError(res, err, 'users');
  }
}
