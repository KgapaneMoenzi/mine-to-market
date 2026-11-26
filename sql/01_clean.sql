-- 01_clean.sql : RAW -> CLEANED
-- Fixes types, resolves plate numbers to trucks (entity resolution), flags late tickets
-- and removes duplicate tickets. Raw tables are never modified. Safe to re-run.

CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;      -- provides levenshtein()
DROP SCHEMA IF EXISTS cleaned CASCADE;
CREATE SCHEMA cleaned;

-- Canonical plate key: upper-case, strip spaces/punctuation, and map look-alike characters
-- (B->8, O->0, I->1) inside the 3-digit core, because OCR and clerks confuse them.
CREATE FUNCTION cleaned.plate_key(p text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT substr(n, 1, 2) || translate(substr(n, 3, 3), 'BOI', '801') || substr(n, 6)
  FROM (SELECT regexp_replace(upper(p), '[^A-Z0-9]', '', 'g') AS n) s
$$;

-- ---------- trucks ----------
CREATE TABLE cleaned.trucks AS
SELECT truck_id, plate, cleaned.plate_key(plate) AS plate_key, device_id, contractor,
       tare_t::numeric AS tare_t, driver_nickname
FROM raw.trucks;
ALTER TABLE cleaned.trucks ADD PRIMARY KEY (truck_id);

-- ---------- entity resolution: weighbridge ticket -> truck ----------
-- Compare every ticket plate with every truck plate by edit distance on the canonical key.
-- Accept a match only if it is within 1 edit AND is the single best candidate (no tie).
CREATE TABLE cleaned.ticket_truck_match AS
WITH cand AS (
  SELECT t.ticket_no, tr.truck_id,
         levenshtein(cleaned.plate_key(t.plate_recorded), tr.plate_key) AS dist
  FROM raw.weighbridge_tickets t CROSS JOIN cleaned.trucks tr
), best AS (
  SELECT *, min(dist) OVER (PARTITION BY ticket_no) AS best_dist FROM cand
), ranked AS (
  SELECT *, count(*) OVER (PARTITION BY ticket_no, dist) AS ties FROM best WHERE dist = best_dist
)
SELECT ticket_no, truck_id, dist AS match_distance
FROM ranked
WHERE ties = 1 AND dist <= 1;

-- ---------- tickets: typed, matched, flagged ----------
CREATE TABLE cleaned.tickets_flagged AS
SELECT
  w.ticket_no, w.load_ref, m.truck_id, w.plate_recorded, tr.plate AS plate_true,
  CASE WHEN m.truck_id IS NULL THEN 'unmatched'
       WHEN w.plate_recorded = tr.plate THEN 'exact'
       WHEN m.match_distance = 0 THEN 'normalised'
       ELSE 'fuzzy' END AS plate_match_method,
  w.material, w.pit,
  w.gross_t::numeric AS gross_t, w.tare_t::numeric AS tare_t, w.net_t::numeric AS net_t,
  w.weighed_at::timestamp AS weighed_at, w.received_at::timestamp AS received_at,
  (w.received_at::timestamp - w.weighed_at::timestamp) > interval '2 hours' AS is_late,
  lag(w.ticket_no)  OVER (PARTITION BY m.truck_id, w.gross_t, w.net_t ORDER BY w.weighed_at::timestamp) AS prev_ticket,
  lag(w.weighed_at::timestamp) OVER (PARTITION BY m.truck_id, w.gross_t, w.net_t ORDER BY w.weighed_at::timestamp) AS prev_weighed_at
FROM raw.weighbridge_tickets w
LEFT JOIN cleaned.ticket_truck_match m USING (ticket_no)
LEFT JOIN cleaned.trucks tr ON tr.truck_id = m.truck_id;

-- A duplicate = same truck, same gross and net, weighed within 15 minutes of an earlier ticket.
CREATE TABLE cleaned.duplicate_tickets AS
SELECT ticket_no, prev_ticket AS duplicate_of, truck_id, net_t, weighed_at
FROM cleaned.tickets_flagged
WHERE prev_ticket IS NOT NULL AND weighed_at - prev_weighed_at <= interval '15 minutes';

CREATE TABLE cleaned.weighbridge_tickets AS
SELECT ticket_no, load_ref, truck_id, plate_recorded, plate_true, plate_match_method,
       material, pit, gross_t, tare_t, net_t, weighed_at, received_at, is_late
FROM cleaned.tickets_flagged
WHERE ticket_no NOT IN (SELECT ticket_no FROM cleaned.duplicate_tickets);
ALTER TABLE cleaned.weighbridge_tickets ADD PRIMARY KEY (ticket_no);

-- ---------- the other sources: proper types ----------
CREATE TABLE cleaned.plant_receipts AS
SELECT receipt_no, load_ref, plate, received_t::numeric AS received_t, received_at::timestamp AS received_at
FROM raw.plant_receipts;

CREATE TABLE cleaned.gps_pings AS
SELECT device_id, ts::timestamp AS ts, lat::double precision AS lat, lon::double precision AS lon,
       speed_kmh::numeric AS speed_kmh
FROM raw.gps_pings;
CREATE INDEX ON cleaned.gps_pings (device_id, ts);

CREATE TABLE cleaned.fuel_logs AS
SELECT truck_id, date::date AS date, litres::numeric AS litres, trips_logged::int AS trips_logged
FROM raw.fuel_logs;

-- ---------- summary ----------
SELECT 'raw tickets' AS step, count(*) AS rows FROM raw.weighbridge_tickets
UNION ALL SELECT 'duplicates removed', count(*) FROM cleaned.duplicate_tickets
UNION ALL SELECT 'cleaned tickets', count(*) FROM cleaned.weighbridge_tickets
UNION ALL SELECT 'plates exact', count(*) FROM cleaned.weighbridge_tickets WHERE plate_match_method = 'exact'
UNION ALL SELECT 'plates corrected (normalised or fuzzy)', count(*) FROM cleaned.weighbridge_tickets WHERE plate_match_method IN ('normalised','fuzzy')
UNION ALL SELECT 'plates unmatched', count(*) FROM cleaned.weighbridge_tickets WHERE plate_match_method = 'unmatched'
UNION ALL SELECT 'late tickets flagged', count(*) FROM cleaned.weighbridge_tickets WHERE is_late;
