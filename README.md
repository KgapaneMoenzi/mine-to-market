# Mine-to-Market Reconciliation Platform

A multi-tenant data platform that reconciles truck tonnage across weighbridge, GPS, fuel and dispatch records for small mines, quarries and haulage contractors.

**Status:** design phase. The HTML screens in this folder are static mockups with sample data. The data pipeline (Python, SQL, PostgreSQL) is the next milestone.

## Screens (open index.html in a browser)
- index.html: overview dashboard
- reconciliation.html: load reconciliation and evidence
- trips.html: trip reconstruction and geofences
- pipeline.html: data pipeline health
- report.html: daily report on a phone

## Docs
- docs/Mine_to_Market_Reconciliation_Platform.pdf: problem statement, solution and technology stack

## Planned build
1. Synthetic data generator with injected faults
2. Python ETL into PostgreSQL (raw, cleaned, business-ready layers)
3. Star schema (fact_load, fact_trip_event, fact_fuel, fact_anomaly + dimensions)
4. Reconciliation queries and anomaly checks
5. Dashboard fed by real queries
