// Append-only audit trail. Detail holds ids and field names, never personal values.
import { query } from './db.js';
import { ipPrefix } from './security.js';
import { clientIp } from './http.js';

export async function audit(req, { userId = null, action, entity = null, entityId = null, detail = null }) {
  await query(
    'INSERT INTO audit_log (user_id, action, entity, entity_id, detail, ip_prefix) VALUES ($1, $2, $3, $4, $5, $6)',
    [userId, action, entity, entityId, detail ? JSON.stringify(detail) : null, req ? ipPrefix(String(clientIp(req))) : null],
  );
}
