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

**Anomalies detected:** under-declared loads, overloaded trucks, missing trips (no plant receipt), duplicate tickets, unusual fuel use per truck.

## Engineering decisions

- **Multi-tenant by design.** Every gold table carries a `mine_id`. Every dashboard query filters by the logged-in user's mine, read from the database and never from the request, so one mine cannot see another's data.
- **Security basics.** Passwords are salted scrypt hashes. Sessions are signed JWTs in HttpOnly, SameSite cookies. Login attempts are rate limited and login errors are generic. Only the `web/` folder is served as static files.
- **Evaluation harness.** The synthetic generator plants known faults and writes an answer key to an `eval` schema, so detection can be scored against ground truth.

## Honest limitations

- The faults in the generator are simple, so the current detection score (100%) only shows the pipeline is wired correctly. It is **not** a real-world accuracy figure. Harder faults and noisier data are planned.
- A newly registered mine has no data yet because the upload page is not built.
- Rate limiting and caching are in memory, and there is no password reset or email verification yet.

## Tech stack

Python, SQL, PostgreSQL (Neon), FastAPI, Uvicorn, PyJWT, psycopg, vanilla JavaScript, Leaflet and OpenStreetMap, hosted on Render.

## Project layout

```
generate_data.py      synthetic data and answer key
load_to_neon.py       loads CSVs into the raw schema
run_sql.py            runs a .sql file against Neon
sql/                  01_clean, 02_evaluate, 03_gold, 04_evaluate_gold, 05_tenants, 06_tag_gold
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
3. Generate and load data: `python generate_data.py` then `python load_to_neon.py`
4. Build the layers, in order: run `sql/01_clean.sql`, `02_evaluate.sql`, `03_gold.sql`, `04_evaluate_gold.sql`, `05_tenants.sql`, `06_tag_gold.sql` with `python run_sql.py <file>`
5. Create the demo mines: `python setup_tenants.py` (prints the admin passwords once; run again after any rebuild of the gold layer)
6. Start the app: `python -m uvicorn server:app` and open http://127.0.0.1:8000

## Roadmap

- Next: data upload page, harder test faults with measured accuracy, automated tests, password reset
- Later: report delivery by email or WhatsApp, a pilot on one real site's data

## Author

Built by Menzi Kgapane, BICT student at the University of Mpumalanga, Mpumalanga, South Africa.