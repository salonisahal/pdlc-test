# Railbook: railway ticket booking

Search trains between stations, pick seats, book for up to 6 passengers and manage the booking with a PNR and a
one-time manage code. Static pages plus Vercel serverless functions on Neon Postgres (stack decision: `out/01-decide.md`
of the PDLC run).

## Layout

| Path | What it is |
|---|---|
| `index.html`, `styles.css`, `app.js` | The pages: search, seats and passengers, confirmation, manage booking |
| `api/health.js` | `GET /api/health`: `select 1`, answers `200 {"ok":true,"db":true}` or `503 {"ok":false,"db":false}` |
| `api/stations.js` | `GET /api/stations` |
| `api/trips.js` | `GET /api/trips?from=NDLS&to=BCT&date=YYYY-MM-DD` (date in IST) |
| `api/trips/[id]/seats.js` | `GET /api/trips/:id/seats`: total seats and taken seat numbers |
| `api/bookings.js` | `POST /api/bookings` `{tripId, contactEmail, contactPhone?, passengers:[{fullName, age, gender?}], seatNumbers?}` |
| `api/bookings/lookup.js` | `POST /api/bookings/lookup` `{pnr, manageToken}`: booking with email and phone masked |
| `api/bookings/cancel.js` | `POST /api/bookings/cancel` `{pnr, manageToken}`: cancels and frees the seats |
| `api/admin/trips.js` | `POST /api/admin/trips` with `Authorization: Bearer $ADMIN_API_KEY`: add or update a trip |
| `api/admin/purge.js` | Retention purge: daily Vercel Cron (`GET`, `Bearer $CRON_SECRET`) or admin `POST` |
| `lib/` | Validation, security helpers, audit log, database client |
| `migrations/` | `001_init.sql` schema, `002_seed.sql` demo stations, trains and 60 days of trips. Forward only |
| `test/` | `node --test` unit tests (no database needed) |

## Environment variables (set in Vercel, never in files)

| Name | Needed | Use |
|---|---|---|
| `DATABASE_URL` | yes | Neon connection string with `sslmode=require` |
| `ADMIN_API_KEY` | for admin routes | At least 32 random characters. Admin routes stay closed without it |
| `CRON_SECRET` | for the daily purge | At least 16 random characters. Vercel Cron sends it automatically |
| `RETENTION_DAYS` | no | Days after arrival before bookings are deleted. Default 365, range 30 to 3650 |
| `AUDIT_HASH_KEY` | no | Key for hashing client IPs in the audit log. Derived from `DATABASE_URL` if unset |

## Run it

```sh
npm install
npm test                       # unit tests
npm run sbom && npm run licences   # SBOM and licence allow-list check
# apply migrations in order to the Neon database, e.g. psql "$DATABASE_URL" -f migrations/001_init.sql -f migrations/002_seed.sql
npx vercel dev                 # local pages and functions, reads DATABASE_URL from the environment
```

## Rules the code keeps

- Every query uses `$1` placeholders. Every input is checked; bad input gets `400 {"error": ...}`, other methods `405`.
- A partial unique index on `passengers (trip_id, seat_number) WHERE NOT cancelled` makes double booking impossible.
- The manage code (256 random bits) is shown once and stored only as a SHA-256 hash.
- Email and phone are masked in every response and never logged. The audit log holds the PNR and a keyed IP hash only.
- Failed lookups are limited to 10 per IP and 5 per PNR in 15 minutes.
- No payment is taken. Trains and trips are seed or admin data, not a live railway feed.
