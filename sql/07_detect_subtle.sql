-- 07_detect_subtle.sql : statistical detectors for faults too small for fixed thresholds.
-- Run after sql/03_gold.sql and before sql/05_tenants.sql / 06_tag_gold.sql.

-- 6. Skimming truck: a small shortfall on most loads (for example 0.5 t), too small for the
--    1 t per-load rule. Compare each truck's mean variance with the fleet median, and ask how
--    many standard errors apart they are, so ordinary scale noise does not trigger it.
INSERT INTO gold.fact_anomaly
WITH per_truck AS (
  SELECT truck_id, avg(variance_t) AS m, stddev_samp(variance_t) AS s, count(*) AS n
  FROM gold.fact_load WHERE has_plant_receipt
  GROUP BY truck_id HAVING count(*) >= 10
), base AS (
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY m) AS b FROM per_truck
)
SELECT 'skimming_truck', 'truck', p.truck_id,
       'average variance ' || round(p.m::numeric, 2) || ' t over ' || p.n || ' loads vs fleet median '
       || round(b.b::numeric, 2) || ' t (' || round(((p.m - b.b) / (p.s / sqrt(p.n)))::numeric, 1) || ' standard errors)'
FROM per_truck p CROSS JOIN base b
WHERE (p.m - b.b) / NULLIF(p.s / sqrt(p.n), 0) < -4
  AND p.m < b.b - 0.25
  AND NOT EXISTS (SELECT 1 FROM gold.fact_anomaly a
                  WHERE a.anomaly_type = 'under_declaring_truck' AND a.entity_id = p.truck_id);

-- 7. Fuel siphoning: fuel per trip well above the fleet but below the 25% rule. Uses a robust
--    z-score (median and MAD) so one bad truck cannot hide itself by inflating the average.
INSERT INTO gold.fact_anomaly
WITH per_truck AS (
  SELECT truck_id, sum(litres) / sum(trips_logged) AS lpt FROM gold.fact_fuel_daily GROUP BY truck_id
), med AS (
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY lpt) AS m FROM per_truck
), mad AS (
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY abs(p.lpt - m.m)) AS d
  FROM per_truck p CROSS JOIN med m
)
SELECT 'fuel_siphoning', 'truck', p.truck_id,
       round(p.lpt::numeric, 1) || ' L per trip vs fleet median ' || round(m.m::numeric, 1)
       || ' (robust z ' || round((0.6745 * (p.lpt - m.m) / d.d)::numeric, 1) || ')'
FROM per_truck p CROSS JOIN med m CROSS JOIN mad d
WHERE p.lpt > 1.06 * m.m
  AND 0.6745 * (p.lpt - m.m) / NULLIF(d.d, 0) > 3.5
  AND NOT EXISTS (SELECT 1 FROM gold.fact_anomaly a WHERE a.anomaly_type = 'fuel_anomaly' AND a.entity_id = p.truck_id);

SELECT anomaly_type, entity_id, detail FROM gold.fact_anomaly
WHERE anomaly_type IN ('skimming_truck', 'fuel_siphoning') ORDER BY 1, 2;
