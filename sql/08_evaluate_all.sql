-- 08_evaluate_all.sql : score every detector against the hidden answer key, including the decoys.
-- Truck-level faults are scored per truck, load-level faults per load.
WITH planted AS (
  SELECT fault_type, COALESCE(NULLIF(load_ref, ''), substring(detail FROM 'truck (T[0-9]+)')) AS entity_id
  FROM eval.answer_key
  WHERE fault_type IN ('overloaded','missing_trip','under_declared','under_declaring_truck','fuel_anomaly','skimming_truck','fuel_siphoning')
), found AS (
  SELECT anomaly_type AS fault_type, entity_id FROM gold.fact_anomaly
), types(fault_type) AS (
  VALUES ('overloaded'),('missing_trip'),('under_declared'),('under_declaring_truck'),('fuel_anomaly'),('skimming_truck'),('fuel_siphoning')
), scored AS (
  SELECT t.fault_type,
         (SELECT count(*) FROM planted p WHERE p.fault_type = t.fault_type) AS planted,
         (SELECT count(*) FROM found f WHERE f.fault_type = t.fault_type) AS detected,
         (SELECT count(*) FROM found f JOIN planted p USING (fault_type, entity_id) WHERE f.fault_type = t.fault_type) AS correct
  FROM types t
)
SELECT fault_type, planted, detected, correct, detected - correct AS false_alarms,
       round(100.0 * correct / NULLIF(detected, 0), 1) AS precision_pct,
       round(100.0 * correct / NULLIF(planted, 0), 1) AS recall_pct
FROM scored ORDER BY fault_type;

-- Which false alarms were the honest scale glitches we planted as decoys?
SELECT f.entity_id AS load_ref, k.fault_type AS planted_as
FROM gold.fact_anomaly f
LEFT JOIN eval.answer_key k ON k.load_ref = f.entity_id AND k.fault_type = 'scale_glitch'
WHERE f.anomaly_type = 'under_declared'
  AND NOT EXISTS (SELECT 1 FROM eval.answer_key a WHERE a.load_ref = f.entity_id AND a.fault_type = 'under_declared')
ORDER BY 1;
