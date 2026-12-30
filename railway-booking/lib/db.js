import { neon } from '@neondatabase/serverless';

let sql = null;

// One client per function instance. The connection string comes only from the environment.
export function getSql() {
  if (!sql) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    sql = neon(process.env.DATABASE_URL);
  }
  return sql;
}
