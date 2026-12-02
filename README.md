# Mine-to-Market

**Load reconciliation for mines, quarries and haulage contractors.**
Mine-to-Market matches weighbridge tickets, GPS trips, fuel records and plant receipts for every truck, then ranks the exceptions so a team can see where tonnes go missing.

**Live demo:** https://mine-to-market.onrender.com (free hosting, so the first load after idle can take about a minute)

> All data in this project is **synthetic**. No real customer or mine data is used.

## The problem

Tonnes are recorded four times, by four systems owned by different teams: the weighbridge, the GPS tracker, the fuel log and the plant. Each is correct on its own, but nothing ties a ticket, a trip and a receipt to the same load. Reconciliation is done by hand at month end, so losses are found weeks after the truck is gone.

## Architecture

```mermaid
flowchart LR
    A["Weighbridge tickets"] --> R
    B["GPS pings"] --> R
    C["Fuel logs"] --> R
    D["Plant receipts"] --> R
    subgraph Neon["Neon PostgreSQL"]
        R["raw schema - text, as received"] --> CL["cleaned schema - typed, deduplicated, plates resolved"]
        CL --> G["gold schema - star schema, trips, anomalies"]
        G --> T["app schema - mines, users, tenant tags"]
    end
    T --> API["FastAPI - auth, roles, per-mine queries"]
    API --> UI["Web dashboard - vanilla JS, Leaflet map"]
```

**Layers**

| Layer | What happens |
|---|---|
| raw | Source files loaded as text, exactly as received |
| cleaned | Types applied, duplicate tickets removed, number plates resolved (Levenshtein distance and a canonical plate key), late tickets flagged |
| gold | Star schema (dim_truck, dim_date, fact_load, fact_trip, fact_fuel_daily, fact_anomaly), GPS trips rebuilt with the haversine distance, geofence check against the plant, anomaly detection |
| app | Mines, users and truck-to-mine mapping for multi-tenancy |

**Anomalies detected:** overloaded loads, missing trips (no plant receipt), under-declared loads, trucks that under-declare or skim small amounts on most loads, unusual or siphoned fuel use, and duplicate tickets (removed in the cleaning layer).

## Detection accuracy

Detection is scored against a hidden answer key. The generator has a `--hard` mode with subtle faults and noise, and `bench_accuracy.py` rebuilds the whole pipeline on many random datasets, so the result does not depend on one lucky seed.

Results over 20 random datasets (12 trucks and 7 days each), with the detector thresholds tuned on a separate seed:

| Fault | How it is detected | Precision | Recall |
|---|---|---|---|
| Overloaded load | Net weight above the 36 t limit | 100% | 100% |
| Missing trip | No plant receipt and the GPS trace never reached the plant | 100% | 100% |
| Under-declared load | Plant received more than 1 t less than the weighbridge | 77.9% | 100% |
| Under-declaring truck | Average shortfall above 0.8 t over at least 10 loads | 100% | 100% |
| Skimming truck (0.3 to 0.7 t per load) | Mean shortfall more than 4 standard errors below the fleet median | 100% | 100% |
| Fuel anomaly (+35% per trip) | Litres per trip more than 25% above the fleet median | 100% | 100% |
| Fuel siphoning (+12% per trip) | Robust z-score (median and MAD) above 3.5 | 100% | 100% |

**How to read this.** Under-declared loads have lower precision on purpose: the generator plants honest scale glitches that look exactly like theft, and noisier plant scales add a few more. About one flag in five is a false alarm, which is why a real deployment needs a human review step. The 100% rows come from clean synthetic data with one offender per fault type, so they show the detectors work, not that they would score 100% on a real mine.

## Engineering decisions

- **Multi-tenant by design.** Every gold table carries a `mine_id`. Every dashboard query filters by the logged-in user's mine, read from the database and never from the request, so one mine cannot see another's data.
- **Security basics.** Passwords are salted scrypt hashes. Sessions are signed JWTs in HttpOnly, SameSite cookies. Login attempts are rate limited and login errors are generic. Only the `web/` folder is served as static files.
- **Evaluation harness.** The synthetic generator plants known faults and writes an answer key to an `eval` schema, so detection can be scored against ground truth.
- **Statistics over fixed thresholds.** Faults too small for a fixed limit are found by comparing each truck with the fleet, using standard errors and a median-based z-score, so ordinary noise does not trigger alerts.

## Honest limitations

- The data is synthetic, with one offender per fault type. Real mines have more drivers, messier records and more kinds of fraud, so real-world accuracy will be lower than the table above.
- A flag is evidence for a person to investigate, not proof of theft. The system cannot see inside a truck and compares weights, GPS traces and fuel use.
- A newly registered mine has no data yet because the upload page is not built.
- Rate limiting and caching are in memory, and there is no password reset or email verification yet.

## Tech stack

Python, SQL, PostgreSQL (Neon), FastAPI, Uvicorn, PyJWT, psycopg, vanilla JavaScript, Leaflet and OpenStreetMap, hosted on Render.

## Project layout

```
generate_data.py      synthetic data and answer key (--hard for subtle faults)
load_to_neon.py       loads CSVs into the raw schema
run_sql.py            runs a .sql file against Neon
bench_accuracy.py     measures accuracy over many random datasets (scratch database only)
sql/                  01_clean, 02_evaluate, 03_gold, 04_evaluate_gold, 05_tenants,
                      06_tag_gold, 07_detect_subtle, 08_evaluate_all
auth_utils.py         password hashing and input checks
setup_tenants.py      creates demo mines and admin accounts
dashboard_data.py     builds one mine's dashboard JSON
server.py             API and static file server
web/                  home page, login, dashboard pages
render.yaml           deployment config
```

## Run it locally

1. Create a Neon database and put its connection string in a `.env` file: `DATABASE_URL=postgresql://...`
2. Install dependencies: `pip install -r requirements.txt`
3. Generate and load data: `python generate_data.py --hard` then `python load_to_neon.py`
4. Build the layers, in order, with `python run_sql.py <file>`: `sql/01_clean.sql`, `sql/03_gold.sql`, `sql/07_detect_subtle.sql`, then `python setup_tenants.py` (creates the demo mines and prints the admin passwords once; run it again after any rebuild of the gold layer)
5. Score detection: `python run_sql.py sql/08_evaluate_all.sql`
6. Start the app: `python -m uvicorn server:app` and open http://127.0.0.1:8000

To measure accuracy over many datasets, create a separate scratch database, set `BENCH_DATABASE_URL` to its connection string, and run `python bench_accuracy.py 20`. It rebuilds the schemas on every run, so it refuses to use your real `DATABASE_URL`.

## Roadmap

- Next: data upload page, automated tests, password reset
- Later: report delivery by email or WhatsApp, a pilot on one real site's data

## Author

Built by Menzi Kgapane, BICT student at the University of Mpumalanga, Mpumalanga, South Africa.