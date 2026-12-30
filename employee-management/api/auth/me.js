import { send, methodNotAllowed, handleError } from '../../lib/http.js';
import { requireUser } from '../../lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    const user = await requireUser(req, res);
    if (!user) return;
    return send(res, 200, { user: { id: user.id, email: user.email, role: user.role } });
  } catch (err) {
    return handleError(res, err, 'auth/me');
  }
}
