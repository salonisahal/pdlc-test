// Database access. The connection string comes only from the DATABASE_URL environment variable.
import { neon } from '@neondatabase/serverless';

let sql = null;

export function db() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  if (!sql) sql = neon(process.env.DATABASE_URL);
  return sql;
}

// Parameterised query only: text uses $1, $2 placeholders, values go in params.
export async function query(text, params = []) {
  return db().query(text, params);
}
