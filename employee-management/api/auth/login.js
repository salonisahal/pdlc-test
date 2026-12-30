import { query } from '../../lib/db.js';
import { send, methodNotAllowed, readBody, handleError, checkCsrf } from '../../lib/http.js';
import { validateLogin } from '../../lib/validate.js';
import {
  verifyPassword,
  DUMMY_HASH,
  newSessionToken,
  hashToken,
  sessionCookie,
  maskEmail,
  SESSION_HOURS,
} from '../../lib/security.js';
import { audit } from '../../lib/audit.js';

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
// One message for every failure, so the response does not say whether an account exists.
const GENERIC = 'Email or password is wrong, or the account is locked. Try again later.';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  if (!checkCsrf(req)) return send(res, 403, { error: 'Missing request header' });
  try {
    const { email, password } = validateLogin(readBody(req));
    const rows = await query(
      `SELECT id, password_hash, role, active, failed_logins,
              (locked_until IS NOT NULL AND locked_until > now()) AS locked
         FROM users WHERE email = $1`,
      [email],
    );
    const user = rows[0];
    const ok = await verifyPassword(password, user ? user.password_hash : DUMMY_HASH);

    if (!user || !user.active || user.locked || !ok) {
      let reason = 'bad_credentials';
      if (user && !user.active) reason = 'inactive';
      else if (user && user.locked) reason = 'locked';
      if (user && user.active && !user.locked && !ok) {
        const updated = await query(
          `UPDATE users
              SET failed_logins = CASE WHEN failed_logins + 1 >= $2 THEN 0 ELSE failed_logins + 1 END,
                  locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE locked_until END
            WHERE id = $1
        RETURNING locked_until IS NOT NULL AND locked_until > now() AS locked`,
          [user.id, MAX_FAILURES, LOCK_MINUTES],
        );
        if (updated[0]?.locked) reason = 'locked_now';
      }
      await audit(req, {
        userId: user ? user.id : null,
        action: 'login_failed',
        entity: 'user',
        entityId: user ? user.id : null,
        detail: { reason, email: maskEmail(email) },
      });
      return send(res, 401, { error: GENERIC });
    }

    const token = newSessionToken();
    await query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1', [user.id]);
    await query(
      `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(hours => $3))`,
      [hashToken(token), user.id, SESSION_HOURS],
    );
    await audit(req, { userId: user.id, action: 'login', entity: 'user', entityId: user.id });
    res.setHeader('Set-Cookie', sessionCookie(token));
    return send(res, 200, { user: { id: user.id, email, role: user.role } });
  } catch (err) {
    return handleError(res, err, 'auth/login');
  }
}
