// Session lookup and role checks. Every protected endpoint calls requireUser first.
import { query } from './db.js';
import { parseCookies, hashToken, SESSION_COOKIE } from './security.js';
import { send, checkCsrf } from './http.js';

export async function currentUser(req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token || token.length > 100) return null;
  const rows = await query(
    `SELECT u.id, u.email, u.role, s.id AS session_id
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active = true`,
    [hashToken(token)],
  );
  return rows[0] || null;
}

// Returns the user, or sends 401/403 and returns null.
export async function requireUser(req, res, roles = ['admin', 'hr']) {
  if (!checkCsrf(req)) {
    send(res, 403, { error: 'Missing request header' });
    return null;
  }
  const user = await currentUser(req);
  if (!user) {
    send(res, 401, { error: 'Sign in required' });
    return null;
  }
  if (!roles.includes(user.role)) {
    send(res, 403, { error: 'You do not have permission for this action' });
    return null;
  }
  return user;
}
