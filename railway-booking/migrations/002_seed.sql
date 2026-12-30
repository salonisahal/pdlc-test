-- Demo data: stations, trains and 60 days of trips from the day this migration runs.
-- Safe to run again: every insert skips rows that already exist.

INSERT INTO stations (code, name, city) VALUES
  ('NDLS', 'New Delhi', 'Delhi'),
  ('BCT', 'Mumbai Central', 'Mumbai'),
  ('HWH', 'Howrah Junction', 'Kolkata'),
  ('MAS', 'Chennai Central', 'Chennai'),
  ('SBC', 'KSR Bengaluru', 'Bengaluru'),
  ('JP', 'Jaipur Junction', 'Jaipur')
ON CONFLICT (code) DO NOTHING;

INSERT INTO trains (number, name) VALUES
  ('12951', 'Mumbai Rajdhani'),
  ('12952', 'New Delhi Rajdhani'),
  ('12301', 'Howrah Rajdhani'),
  ('12302', 'New Delhi Rajdhani via Howrah'),
  ('12007', 'Chennai Shatabdi'),
  ('12008', 'Bengaluru Shatabdi'),
  ('12015', 'Ajmer Shatabdi'),
  ('12016', 'New Delhi Shatabdi via Jaipur')
ON CONFLICT (number) DO NOTHING;

INSERT INTO trips (train_id, origin_station_id, destination_station_id, departs_at, arrives_at, class, total_seats, fare_cents)
SELECT t.id, o.id, d.id,
       ((current_date + g.day)::timestamp + r.dep) AT TIME ZONE 'Asia/Kolkata',
       ((current_date + g.day)::timestamp + r.dep + r.dur) AT TIME ZONE 'Asia/Kolkata',
       c.class, c.seats, (r.base_fare * c.multiplier)::int
FROM (VALUES
  ('12951', 'BCT', 'NDLS', interval '17 hours', interval '15 hours 50 minutes', 180000),
  ('12952', 'NDLS', 'BCT', interval '16 hours 55 minutes', interval '15 hours 37 minutes', 180000),
  ('12301', 'HWH', 'NDLS', interval '16 hours 50 minutes', interval '17 hours 5 minutes', 190000),
  ('12302', 'NDLS', 'HWH', interval '16 hours 55 minutes', interval '17 hours 20 minutes', 190000),
  ('12007', 'MAS', 'SBC', interval '6 hours', interval '5 hours', 90000),
  ('12008', 'SBC', 'MAS', interval '16 hours 30 minutes', interval '5 hours', 90000),
  ('12015', 'NDLS', 'JP', interval '6 hours 10 minutes', interval '4 hours 30 minutes', 80000),
  ('12016', 'JP', 'NDLS', interval '17 hours 40 minutes', interval '4 hours 35 minutes', 80000)
) AS r(train_number, origin, destination, dep, dur, base_fare)
JOIN trains t ON t.number = r.train_number
JOIN stations o ON o.code = r.origin
JOIN stations d ON d.code = r.destination
CROSS JOIN (VALUES ('SL', 72, 0.4), ('3A', 64, 1.0), ('2A', 48, 1.45), ('1A', 24, 2.4)) AS c(class, seats, multiplier)
CROSS JOIN generate_series(0, 59) AS g(day)
ON CONFLICT (train_id, departs_at, class) DO NOTHING;
