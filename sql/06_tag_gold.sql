-- 06_tag_gold.sql : stamp every Gold row with the mine that owns it.
-- Run after sql/03_gold.sql (which rebuilds the gold schema) and after setup_tenants.py.
ALTER TABLE gold.dim_truck       ADD COLUMN IF NOT EXISTS mine_id int;
ALTER TABLE gold.fact_load       ADD COLUMN IF NOT EXISTS mine_id int;
ALTER TABLE gold.fact_trip       ADD COLUMN IF NOT EXISTS mine_id int;
ALTER TABLE gold.fact_fuel_daily ADD COLUMN IF NOT EXISTS mine_id int;
ALTER TABLE gold.fact_anomaly    ADD COLUMN IF NOT EXISTS mine_id int;

UPDATE gold.dim_truck       x SET mine_id = m.mine_id FROM app.truck_mine m WHERE m.truck_id = x.truck_id;
UPDATE gold.fact_load       x SET mine_id = m.mine_id FROM app.truck_mine m WHERE m.truck_id = x.truck_id;
UPDATE gold.fact_trip       x SET mine_id = m.mine_id FROM app.truck_mine m WHERE m.truck_id = x.truck_id;
UPDATE gold.fact_fuel_daily x SET mine_id = m.mine_id FROM app.truck_mine m WHERE m.truck_id = x.truck_id;
-- anomalies are about a load (owned via its truck) or a truck
UPDATE gold.fact_anomaly a SET mine_id = COALESCE(
  (SELECT l.mine_id FROM gold.fact_load l  WHERE a.entity_type = 'load'  AND l.load_ref = a.entity_id),
  (SELECT t.mine_id FROM gold.dim_truck t  WHERE a.entity_type = 'truck' AND t.truck_id = a.entity_id));

CREATE INDEX IF NOT EXISTS fact_load_mine       ON gold.fact_load (mine_id);
CREATE INDEX IF NOT EXISTS fact_trip_mine       ON gold.fact_trip (mine_id);
CREATE INDEX IF NOT EXISTS fact_fuel_daily_mine ON gold.fact_fuel_daily (mine_id);
CREATE INDEX IF NOT EXISTS fact_anomaly_mine    ON gold.fact_anomaly (mine_id);

SELECT m.name AS mine, count(DISTINCT t.truck_id) AS trucks, count(DISTINCT l.load_ref) AS loads
FROM app.mines m
LEFT JOIN gold.dim_truck t ON t.mine_id = m.mine_id
LEFT JOIN gold.fact_load l ON l.mine_id = m.mine_id
GROUP BY m.mine_id, m.name ORDER BY m.mine_id;
