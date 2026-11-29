-- 04_evaluate_gold.sql : score the anomaly detection against the hidden answer key

WITH planted AS (
  SELECT fault_type,
         COALESCE(load_ref, substring(detail FROM 'truck (T[0-9]+)')) AS entity_id
  FROM eval.answer_key
  WHERE fault_type IN ('overloaded', 'missing_trip', 'under_declared', 'under_declaring_truck', 'fuel_anomaly')
), found AS (
  SELECT anomaly_type AS fault_type, entity_id FROM gold.fact_anomaly
), types(fault_type) AS (
  VALUES ('overloaded'), ('missing_trip'), ('under_declared'), ('under_declaring_truck'), ('fuel_anomaly')
), scored AS (
  SELECT t.fault_type,
         (SELECT count(*) FROM planted p WHERE p.fault_type = t.fault_type) AS planted,
         (SELECT count(*) FROM found f WHERE f.fault_type = t.fault_type) AS detected,
         (SELECT count(*) FROM found f JOIN planted p USING (fault_type, entity_id)
           WHERE f.fault_type = t.fault_type) AS correct
  FROM types t
)
SELECT fault_type, planted, detected, correct,
       round(100.0 * correct / NULLIF(detected, 0), 1) AS precision_pct,
       round(100.0 * correct / NULLIF(planted, 0), 1) AS recall_pct
FROM scored
ORDER BY fault_type;
