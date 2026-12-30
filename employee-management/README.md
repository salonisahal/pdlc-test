# Peoplebase: employee management

An internal web app for HR staff and administrators to keep employee records, departments and a headcount report.
It has static pages, Vercel serverless functions and Neon Postgres. The stack decision is in the run's `out/01-decide.md`.

## Layout

| Path | What it is |
|---|---|
| `index.html`, `app.js`, `styles.css`, `favicon.svg` | The pages: a single page app with hash routes (sign in, employees, employee detail and form, departments, headcount, users, audit log) |
| `api/` | One Vercel function per endpoint (see below) |
| `lib/` | Shared code: validation, password hashing and masking, sessions and roles, audit, database access |
| `migrations/001_init.sql` | The schema (forward only: add `002_...`, never edit an existing file) |
| `scripts/migrate.js` | Applies the migrations to `DATABASE_URL` |
| `scripts/create-admin.js` | Creates the first admin; asks for the password without echo |
| `test/` | `node --test` unit tests (no database needed) |
| `vercel.json` | Security headers (HSTS, CSP, frame and referrer rules), 10 s function limit, daily purge cron |
| `sbom.cdx.json` | CycloneDX software bill of materials (`npm sbom --sbom-format cyclonedx --omit dev`) |

## API

All endpoints answer JSON. Everything except `health` and `auth/login` needs a signed-in session.
Calls that change data must send the header `X-Requested-With: ems`.

| Method and path | Who | What |
|---|---|---|
| `GET /api/health` | anyone | `200 {"ok":true,"db":true}`, or `503 {"ok":false,"db":false}` |
| `POST /api/auth/login` | anyone | `{email,password}`; sets the session cookie. Locks the account for 15 minutes after 5 failures |
| `POST /api/auth/logout` | signed in | Ends the session |
| `GET /api/auth/me` | signed in | The current user |
| `GET /api/employees?q=&department=&status=&page=` | admin, hr | Paged list, 25 per page. `?lookup=1` gives ids and names for the manager picker |
| `POST /api/employees` | admin, hr | Create |
| `GET /api/employees/:id` | admin, hr | One record |
| `PUT /api/employees/:id` | admin, hr | Update the fields sent |
| `DELETE /api/employees/:id` | admin | Soft delete; purged after 90 days |
| `GET /api/departments`, `POST /api/departments` | read: admin, hr; create: admin | List with counts, or add `{name}` |
| `GET /api/reports/headcount` | admin, hr | Active employees per department |
| `GET /api/users`, `POST /api/users`, `PUT /api/users/:id` | admin | Manage sign-in users: role, active, password reset |
| `GET /api/audit?page=` | admin | Audit log, 50 per page, newest first |
| `GET /api/cron/purge` | Vercel Cron (`CRON_SECRET`) | Purges employees deleted over 90 days ago and expired sessions |

Bad input gets `400 {"error":"..."}`, a duplicate unique value `409`, an unknown method `405`.

## Tables

`departments`, `employees`, `users`, `sessions`, `audit_log` (see `migrations/001_init.sql`).
`audit_log` is append-only: database rules discard any `UPDATE` or `DELETE` on it.

## Environment variables (set in Vercel, never in a file)

| Name | Use |
|---|---|
| `DATABASE_URL` | Neon connection string, with `sslmode=require` |
| `CRON_SECRET` | Random value of 32 or more characters. Vercel Cron sends it to `/api/cron/purge` |

## Run it

```sh
npm install
npm test                      # unit tests, no database

# With DATABASE_URL set in your shell environment (for example from `vercel env pull`, kept out of git):
npm run migrate               # apply migrations
npm run create-admin -- admin@yourcompany.example   # asks for the password
npx vercel dev                # pages and API at http://localhost:3000
```

Sign in as the admin, add departments, then add HR users on the Users page.

## Security notes

- Passwords are scrypt hashes with a per-user salt. Session tokens are random. The database keeps only their SHA-256 hash.
  The cookie is `HttpOnly; Secure; SameSite=Strict` and lasts 8 hours.
- Role checks run on the server for every endpoint. Every query uses `$n` parameters, and column names come from a fixed list.
- The page sets all text with `textContent`, never HTML. The CSP allows only same-origin scripts, styles and connections.
- The audit log records ids, actions and the names of changed fields, never field values. User emails are masked on the audit page.
  Client addresses are cut to /24 (IPv4) or /48 (IPv6).
- System fonts only, so no third-party font host gets user traffic.
