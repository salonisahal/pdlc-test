-- Railway booking schema. Forward only: add a new migration, never edit this one.

CREATE TABLE IF NOT EXISTS stations (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z]{2,5}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  city text NOT NULL CHECK (char_length(city) BETWEEN 1 AND 80)
);

CREATE TABLE IF NOT EXISTS trains (
  id serial PRIMARY KEY,
  number text NOT NULL UNIQUE CHECK (number ~ '^[0-9]{4,5}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80)
);

CREATE TABLE IF NOT EXISTS trips (
  id serial PRIMARY KEY,
  train_id int NOT NULL REFERENCES trains(id),
  origin_station_id int NOT NULL REFERENCES stations(id),
  destination_station_id int NOT NULL REFERENCES stations(id),
  departs_at timestamptz NOT NULL,
  arrives_at timestamptz NOT NULL,
  class text NOT NULL CHECK (class IN ('SL', '3A', '2A', '1A')),
  total_seats int NOT NULL CHECK (total_seats BETWEEN 1 AND 500),
  fare_cents int NOT NULL CHECK (fare_cents BETWEEN 0 AND 100000000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (origin_station_id <> destination_station_id),
  CHECK (arrives_at > departs_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS trips_train_departure_class_uq ON trips (train_id, departs_at, class);

CREATE INDEX IF NOT EXISTS trips_route_departure_idx ON trips (origin_station_id, destination_station_id, departs_at);

CREATE TABLE IF NOT EXISTS bookings (
  id uuid PRIMARY KEY,
  pnr text NOT NULL UNIQUE CHECK (pnr ~ '^[A-Z0-9]{10}$'),
  trip_id int NOT NULL REFERENCES trips(id),
  contact_email text NOT NULL CHECK (char_length(contact_email) <= 254),
  contact_phone text CHECK (contact_phone IS NULL OR char_length(contact_phone) <= 20),
  manage_token_hash text NOT NULL,
  status text NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
  total_cents int NOT NULL CHECK (total_cents >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz
);

CREATE INDEX IF NOT EXISTS bookings_trip_idx ON bookings (trip_id);

CREATE TABLE IF NOT EXISTS passengers (
  id serial PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  trip_id int NOT NULL REFERENCES trips(id),
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 80),
  age int NOT NULL CHECK (age BETWEEN 0 AND 120),
  gender text CHECK (gender IS NULL OR gender IN ('F', 'M', 'X')),
  seat_number int NOT NULL CHECK (seat_number >= 1),
  cancelled boolean NOT NULL DEFAULT false
);

-- One live passenger per seat per trip. Cancelling a booking sets cancelled = true, which frees the seat.
CREATE UNIQUE INDEX IF NOT EXISTS passengers_trip_seat_live_uq ON passengers (trip_id, seat_number) WHERE NOT cancelled;

CREATE INDEX IF NOT EXISTS passengers_booking_idx ON passengers (booking_id);

-- Audit events. No personal data: the PNR and a keyed hash of the client IP only.
CREATE TABLE IF NOT EXISTS audit_log (
  id bigserial PRIMARY KEY,
  event text NOT NULL CHECK (event IN ('booking_created', 'booking_viewed', 'booking_cancelled', 'lookup_failed', 'rate_limited', 'admin_action', 'admin_auth_failed', 'retention_purge')),
  booking_ref text CHECK (booking_ref IS NULL OR char_length(booking_ref) <= 40),
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_log_created_idx ON audit_log (created_at);

CREATE INDEX IF NOT EXISTS audit_log_event_ip_idx ON audit_log (event, ip_hash, created_at);
