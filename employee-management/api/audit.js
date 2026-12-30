import { query } from '../lib/db.js';
import { send, methodNotAllowed, handleError } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { pageNumber, single } from '../lib/validate.js';
import { maskEmail } from '../lib/security.js';

const PAGE = 50;

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    const user = await requireUser(req, res, ['admin']);
    if (!user) return;
    const page = pageNumber(single(req.query?.page));
    const rows = await query(
      `SELECT a.id::text AS id, a.at, a.action, a.entity, a.entity_id, a.detail, a.ip_prefix, u.email AS user_email
         FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
        ORDER BY a.at DESC, a.id DESC
        LIMIT $1 OFFSET $2`,
      [PAGE + 1, (page - 1) * PAGE],
    );
    const hasMore = rows.length > PAGE;
    const items = rows.slice(0, PAGE).map(({ user_email, ...r }) => ({
      ...r,
      user: user_email ? maskEmail(user_email) : null,
    }));
    return send(res, 200, { items, page, pageSize: PAGE, hasMore });
  } catch (err) {
    return handleError(res, err, 'audit');
  }
}
