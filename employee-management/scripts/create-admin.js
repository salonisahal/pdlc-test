// Creates the first admin user, so someone can sign in and add the others.
// The password is read from the terminal without echo; it is never a command-line argument.
// Usage (DATABASE_URL set in the environment):
//   node scripts/create-admin.js admin@example.com
import { createInterface } from 'node:readline';
import { query } from '../lib/db.js';
import { email as checkEmail, password as checkPassword } from '../lib/validate.js';
import { hashPassword, maskEmail } from '../lib/security.js';

function askHidden(prompt) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.startsWith(prompt)) rl.output.write(prompt);
    };
    rl.question(prompt, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

const email = checkEmail(process.argv[2] || '');
const pw = checkPassword(await askHidden('Password (12 to 128 characters): '));
if ((await askHidden('Repeat password: ')) !== pw) {
  console.error('Passwords do not match');
  process.exit(1);
}
const rows = await query(
  `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin')
   ON CONFLICT (email) DO NOTHING RETURNING id`,
  [email, await hashPassword(pw)],
);
if (!rows.length) {
  console.error(`A user with email ${maskEmail(email)} already exists`);
  process.exit(1);
}
await query(
  `INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (NULL, 'user_change', 'user', $1, $2)`,
  [rows[0].id, JSON.stringify({ change: 'created', role: 'admin', via: 'create-admin script' })],
);
console.log(`Admin ${maskEmail(email)} created`);
