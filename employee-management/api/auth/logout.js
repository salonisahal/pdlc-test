import { query } from '../../lib/db.js';
import { send, methodNotAllowed, handleError } from '../../lib/http.js';
import { clearSessionCookie } from '../../lib/security.js';
import { requireUser } from '../../lib/auth.js';
import { audit } from '../../lib/audit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  try {
    const user = await requireUser(req, res);
    if (!user) return;
    await query('DELETE FROM sessions WHERE id = $1', [user.session_id]);
    await audit(req, { userId: user.id, action: 'logout', entity: 'user', entityId: user.id });
    res.setHeader('Set-Cookie', clearSessionCookie());
    return send(res, 200, { ok: true });
  } catch (err) {
    return handleError(res, err, 'auth/logout');
  }
}
