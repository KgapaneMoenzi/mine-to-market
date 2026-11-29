-- 03_gold.sql : CLEANED -> GOLD (star schema + anomaly detection)
-- Business-ready tables: dim_truck, dim_date, fact_trip, fact_load, fact_fuel_daily, fact_anomaly,
-- and a daily_reconciliation view for dashboards. Safe to re-run.

DROP SCHEMA IF EXISTS gold CASCADE;
CREATE SCHEMA gold;

-- Great-circle distance in km between two GPS points (haversine formula)
CREATE FUNCTION gold.km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
RETURNS double precision LANGUAGE sql IMMUTABLE AS $$
  SELECT 6371 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)))
$$;

-- ---------- dimensions ----------
CREATE TABLE gold.dim_truck AS
SELECT truck_id, plate, contractor, driver_nickname, tare_t FROM cleaned.trucks;
ALTER TABLE gold.dim_truck ADD PRIMARY KEY (truck_id);

CREATE TABLE gold.dim_date AS
SELECT d::date AS date_key, to_char(d, 'Dy') AS weekday, extract(isodow FROM d)::int AS iso_weekday
FROM generate_series(
       (SELECT min(weighed_at)::date FROM cleaned.weighbridge_tickets),
       (SELECT max(weighed_at)::date FROM cleaned.weighbridge_tickets),
       interval '1 day') AS d;
ALTER TABLE gold.dim_date ADD PRIMARY KEY (date_key);

-- ---------- trip reconstruction from GPS ----------
-- For each load, take the truck's GPS pings between just before weighing and just before the
-- truck's next weighing, and look at where the LAST ping is. Within 0.5 km of the plant
-- (-26.02, 29.20) means the truck arrived; otherwise it did not.
CREATE TABLE gold.fact_trip AS
WITH t AS (
  SELECT w.load_ref, w.truck_id, tr.device_id, w.weighed_at,
         lead(w.weighed_at) OVER (PARTITION BY w.truck_id ORDER BY w.weighed_at) AS next_weighed_at
  FROM cleaned.weighbridge_tickets w
  JOIN cleaned.trucks tr USING (truck_id)
), last_ping AS (
  SELECT t.load_ref, t.truck_id, g.ts, g.lat, g.lon, g.n_pings
  FROM t
  LEFT JOIN LATERAL (
    SELECT p.ts, p.lat, p.lon, count(*) OVER () AS n_pings
    FROM cleaned.gps_pings p
    WHERE p.device_id = t.device_id
      AND p.ts BETWEEN t.weighed_at - interval '35 minutes'
                   AND LEAST(t.weighed_at + interval '100 minutes',
                             COALESCE(t.next_weighed_at - interval '35 minutes', 'infinity'::timestamp))
    ORDER BY p.ts DESC
    LIMIT 1
  ) g ON true
)
SELECT load_ref, truck_id, ts AS last_ping_at, lat AS last_lat, lon AS last_lon, n_pings,
       round(gold.km(lat, lon, -26.02, 29.20)::numeric, 2) AS km_from_plant,
       COALESCE(gold.km(lat, lon, -26.02, 29.20) <= 0.5, false) AS reached_plant
FROM last_ping;
ALTER TABLE gold.fact_trip ADD PRIMARY KEY (load_ref);

-- ---------- fact_load: one row per load ----------
CREATE TABLE gold.fact_load AS
SELECT w.load_ref, w.truck_id, w.weighed_at::date AS date_key, w.pit, w.weighed_at,
       w.net_t AS weighbridge_net_t,
       r.received_t AS plant_received_t,
       r.received_t - w.net_t AS variance_t,
       round(100 * (r.received_t - w.net_t) / w.net_t, 2) AS variance_pct,
       (r.receipt_no IS NOT NULL) AS has_plant_receipt,
       tp.reached_plant, tp.km_from_plant,
       w.is_late AS late_ticket, w.plate_match_method
FROM cleaned.weighbridge_tickets w
LEFT JOIN cleaned.plant_receipts r ON r.load_ref = w.load_ref
LEFT JOIN gold.fact_trip tp ON tp.load_ref = w.load_ref;
ALTER TABLE gold.fact_load ADD PRIMARY KEY (load_ref);
CREATE INDEX ON gold.fact_load (truck_id);
CREATE INDEX ON gold.fact_load (date_key);

CREATE TABLE gold.fact_fuel_daily AS
SELECT truck_id, date AS date_key, litres, trips_logged,
       round(litres / NULLIF(trips_logged, 0), 1) AS litres_per_trip
FROM cleaned.fuel_logs;

-- ---------- anomaly detection ----------
CREATE TABLE gold.fact_anomaly (
  anomaly_type text, entity_type text, entity_id text, detail text
);

-- 1. Overloaded: weighbridge net above the 36 t limit
INSERT INTO gold.fact_anomaly
SELECT 'overloaded', 'load', load_ref, 'net ' || weighbridge_net_t || ' t, above 36 t limit'
FROM gold.fact_load WHERE weighbridge_net_t > 36;

-- 2. Missing trip: no plant receipt AND the GPS trace did not end at the plant
INSERT INTO gold.fact_anomaly
SELECT 'missing_trip', 'load', load_ref,
       'no plant receipt; last GPS ping ' || COALESCE(km_from_plant::text, 'n/a') || ' km from plant'
FROM gold.fact_load
WHERE NOT has_plant_receipt AND NOT COALESCE(reached_plant, false);

-- 3. Under-declared load: plant received more than 1 t less than the weighbridge net
--    (normal measurement noise is about 0.2 t)
INSERT INTO gold.fact_anomaly
SELECT 'under_declared', 'load', load_ref,
       'plant ' || plant_received_t || ' t vs weighbridge ' || weighbridge_net_t || ' t'
FROM gold.fact_load WHERE variance_t < -1.0;

-- 4. Under-declaring truck: average shortfall above 0.8 t across at least 10 loads
INSERT INTO gold.fact_anomaly
SELECT 'under_declaring_truck', 'truck', truck_id,
       'average variance ' || round(avg(variance_t), 2) || ' t over ' || count(*) || ' loads'
FROM gold.fact_load WHERE has_plant_receipt
GROUP BY truck_id
HAVING avg(variance_t) < -0.8 AND count(*) >= 10;

-- 5. Fuel anomaly: litres per trip more than 25% above the fleet median
INSERT INTO gold.fact_anomaly
WITH per_truck AS (
  SELECT truck_id, sum(litres) / sum(trips_logged) AS lpt FROM gold.fact_fuel_daily GROUP BY truck_id
), fleet AS (
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY lpt) AS median_lpt FROM per_truck
)
SELECT 'fuel_anomaly', 'truck', p.truck_id,
       round(p.lpt::numeric, 1) || ' L per trip vs fleet median ' || round(f.median_lpt::numeric, 1)
FROM per_truck p CROSS JOIN fleet f
WHERE p.lpt > 1.25 * f.median_lpt;

-- ---------- dashboard view ----------
CREATE VIEW gold.daily_reconciliation AS
SELECT d.date_key, d.weekday,
       count(l.load_ref) AS loads,
       round(sum(l.weighbridge_net_t), 1) AS weighbridge_t,
       round(sum(l.plant_received_t), 1) AS plant_t,
       round(sum(l.variance_t), 1) AS variance_t,
       round(100 * sum(l.variance_t) / NULLIF(sum(l.weighbridge_net_t) FILTER (WHERE l.has_plant_receipt), 0), 2) AS variance_pct,
       count(*) FILTER (WHERE NOT l.has_plant_receipt) AS loads_without_receipt
FROM gold.dim_date d
LEFT JOIN gold.fact_load l ON l.date_key = d.date_key
GROUP BY d.date_key, d.weekday
ORDER BY d.date_key;

-- ---------- summary ----------
SELECT anomaly_type, entity_type, count(*) AS detected
FROM gold.fact_anomaly GROUP BY 1, 2 ORDER BY 3 DESC;
