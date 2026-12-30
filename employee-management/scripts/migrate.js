// Applies migrations/*.sql in order to the database in DATABASE_URL.
// Usage: DATABASE_URL must be set in the environment (never pass it on the command line).
//   node scripts/migrate.js
// Every statement is idempotent (IF NOT EXISTS / OR REPLACE), so re-running is safe.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { query } from '../lib/db.js';
import { splitStatements } from '../lib/sql.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const files = readdirSync(dir).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();

for (const file of files) {
  const statements = splitStatements(readFileSync(join(dir, file), 'utf8'));
  for (const s of statements) await query(s);
  console.log(`applied ${file} (${statements.length} statements)`);
}
