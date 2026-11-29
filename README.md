# Mine-to-Market Reconciliation Platform

A data platform that reconciles truck tonnage across weighbridge, GPS, fuel and plant records for small mines, quarries and haulage contractors.

**Status:** working prototype on synthetic data. The pipeline runs end to end: generate data, load it into Neon (PostgreSQL), clean it, build a star schema, detect anomalies, and show the results in HTML pages.

## How it works
```
generate_data.py  ->  data/raw/*.csv         synthetic data with planted faults + answer key
load_to_neon.py   ->  raw.* tables           loaded as received (all text)
sql/01_clean.sql  ->  cleaned.*              types, plate matching, duplicates, late tickets
sql/03_gold.sql   ->  gold.*                 star schema, GPS trip reconstruction, anomalies
export_dashboard_data.py -> data.js          numbers for the HTML pages
index.html etc.   ->  reads data.js          no numbers are typed into the HTML
```
The answer key goes to a separate `eval` schema so the pipeline cannot use it. `sql/02_evaluate.sql` and `sql/04_evaluate_gold.sql` score the results against it.

## Run it
1. `pip install "psycopg[binary]"`
2. Put your Neon connection string in `.env`: `DATABASE_URL=postgresql://...` (`.env` is git-ignored)
3. Run in order:
```
python generate_data.py
python load_to_neon.py
python run_sql.py sql/01_clean.sql
python run_sql.py sql/02_evaluate.sql
python run_sql.py sql/03_gold.sql
python run_sql.py sql/04_evaluate_gold.sql
python export_dashboard_data.py
```
4. Open `index.html` in a browser.

## Pages
- `index.html`: overview, tonnes lost and why, exceptions, fuel per trip
- `reconciliation.html`: every load with filters and an evidence panel
- `trips.html`: GPS traces against the plant geofence
- `pipeline.html`: row counts per layer and what cleaning fixed
- `report.html`: layout of the daily phone summary (sending is not built yet)

## Docs
`docs/Mine_to_Market_Reconciliation_Platform.pdf`: problem statement, solution and technology plan.

## Limits
Faults in the synthetic data are simple, so detection scores are high. The next step is harder faults and honest accuracy numbers.
