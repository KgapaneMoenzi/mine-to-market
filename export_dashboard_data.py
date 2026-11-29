"""
Export dashboard data from the Neon `gold` schema to data.js.

The HTML pages read data.js, so they always show real numbers from the database and nothing
is typed into the HTML. A browser must never hold your database password, which is why the
export happens here in Python.

    python export_dashboard_data.py        # then open index.html

Run it again whenever the data changes.
"""
import json
import os
import sys
from datetime import datetime

import psycopg
from psycopg.rows import dict_row

from load_to_neon import read_env

# Business rules (not data): how serious each anomaly type is, and its label.
ANOMALY_INFO = {
    "missing_trip":          ("High",   "Missing trips"),
    "overloaded":            ("High",   "Overloaded trucks"),
    "under_declaring_truck": ("High",   "Trucks under-declaring"),
    "under_declared":        ("Medium", "Under-declared loads"),
    "fuel_anomaly":          ("Medium", "Fuel anomalies"),
}
# Fixed site locations used by the data generator (schematic coordinates).
SITE = {
    "plant": {"name": "Plant", "lat": -26.02, "lon": 29.20, "radius_km": 0.5},
    "weighbridge": {"name": "Weighbridge", "lat": -25.99, "lon": 29.15},
    "pits": [{"name": "Pit A", "lat": -25.93, "lon": 29.10},
             {"name": "Pit B", "lat": -25.95, "lon": 29.13},
             {"name": "Pit C", "lat": -25.97, "lon": 29.09}],
}


def q(cur, sql, params=None):
    cur.execute(sql, params)
    return cur.fetchall()


def one(cur, sql, params=None):
    return q(cur, sql, params)[0]


def ts(v):
    return v.strftime("%Y-%m-%d %H:%M") if v is not None else None


def num(v, nd=2):
    return None if v is None else round(float(v), nd)


def main():
    read_env()
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is not set. Add it to your .env file.")

    with psycopg.connect(url, row_factory=dict_row) as conn, conn.cursor() as cur:
        d = {"anomaly_info": {k: {"priority": v[0], "label": v[1]} for k, v in ANOMALY_INFO.items()}, "site": SITE}

        # ---- period and headline numbers ----
        p = one(cur, "SELECT min(date_key) AS a, max(date_key) AS b FROM gold.dim_date")
        k = one(cur, """
            SELECT count(*) AS loads,
                   sum(weighbridge_net_t) AS wb, sum(plant_received_t) AS plant,
                   sum(weighbridge_net_t) FILTER (WHERE NOT has_plant_receipt) AS missing_t,
                   -sum(variance_t) FILTER (WHERE variance_t < -1.0) AS under_t,
                   sum(variance_t) AS variance_t,
                   sum(weighbridge_net_t) FILTER (WHERE has_plant_receipt) AS wb_received
            FROM gold.fact_load""")
        exc = one(cur, "SELECT count(*) AS n FROM gold.fact_anomaly")["n"]
        trucks = one(cur, "SELECT count(*) AS n FROM gold.dim_truck")["n"]
        gap = float(k["wb"]) - float(k["plant"] or 0)
        d["meta"] = {"generated_at": ts(datetime.now()), "period_start": str(p["a"]), "period_end": str(p["b"]),
                     "site_name": "Sample Colliery (synthetic data)"}
        d["kpis"] = {"loads": k["loads"], "trucks": trucks, "weighbridge_t": num(k["wb"], 1), "plant_t": num(k["plant"], 1),
                     "variance_t": num(k["variance_t"], 1),
                     "variance_pct": num(100 * float(k["variance_t"]) / float(k["wb_received"]), 2),
                     "exceptions": exc}
        # where the tonnes went (weighbridge minus plant)
        missing_t, under_t = float(k["missing_t"] or 0), float(k["under_t"] or 0)
        d["gap"] = {"total_t": num(float(k["wb"]) - float(k["plant"]), 1),
                    "missing_trips_t": num(missing_t, 1), "under_declared_t": num(under_t, 1),
                    "other_t": num(gap - missing_t - under_t, 1)}

        d["daily"] = [{"date": str(r["date_key"]), "weekday": r["weekday"].strip(), "loads": r["loads"],
                       "weighbridge_t": num(r["weighbridge_t"], 1), "plant_t": num(r["plant_t"], 1),
                       "variance_t": num(r["variance_t"], 1), "variance_pct": num(r["variance_pct"], 2),
                       "no_receipt": r["loads_without_receipt"]}
                      for r in q(cur, "SELECT * FROM gold.daily_reconciliation ORDER BY date_key")]

        d["fuel"] = [{"plate": r["plate"], "lpt": num(r["lpt"], 1), "flag": r["flag"]}
                     for r in q(cur, """
            SELECT t.plate, sum(f.litres) / sum(f.trips_logged) AS lpt,
                   EXISTS (SELECT 1 FROM gold.fact_anomaly a WHERE a.anomaly_type = 'fuel_anomaly' AND a.entity_id = t.truck_id) AS flag
            FROM gold.fact_fuel_daily f JOIN gold.dim_truck t USING (truck_id)
            GROUP BY t.truck_id, t.plate ORDER BY lpt DESC""")]

        # ---- exceptions ----
        plates = {r["truck_id"]: r["plate"] for r in q(cur, "SELECT truck_id, plate FROM gold.dim_truck")}
        exceptions = []
        for r in q(cur, """
            SELECT a.anomaly_type, a.entity_type, a.entity_id, a.detail, l.truck_id AS load_truck, l.weighed_at,
                   CASE a.anomaly_type WHEN 'missing_trip' THEN l.weighbridge_net_t
                                       WHEN 'under_declared' THEN -l.variance_t
                                       WHEN 'overloaded' THEN l.weighbridge_net_t - 36 END AS impact_t
            FROM gold.fact_anomaly a
            LEFT JOIN gold.fact_load l ON a.entity_type = 'load' AND l.load_ref = a.entity_id"""):
            truck = r["load_truck"] if r["entity_type"] == "load" else r["entity_id"]
            exceptions.append({"type": r["anomaly_type"], "priority": ANOMALY_INFO[r["anomaly_type"]][0],
                               "entity": r["entity_id"], "entity_type": r["entity_type"], "plate": plates.get(truck),
                               "detail": r["detail"], "impact_t": num(r["impact_t"], 1), "at": ts(r["weighed_at"])})
        order = {"High": 0, "Medium": 1}
        exceptions.sort(key=lambda e: (order[e["priority"]], -(e["impact_t"] or 0)))
        d["exceptions"] = exceptions
        d["anomaly_counts"] = {}
        for e in exceptions:
            d["anomaly_counts"][e["type"]] = d["anomaly_counts"].get(e["type"], 0) + 1

        # ---- all loads, with ticket, receipt and GPS evidence ----
        loads = q(cur, """
            SELECT l.load_ref, l.truck_id, l.pit, l.weighed_at, l.weighbridge_net_t, l.plant_received_t, l.variance_t,
                   l.variance_pct, l.has_plant_receipt, l.reached_plant, l.km_from_plant, l.late_ticket,
                   w.ticket_no, w.plate_recorded, w.plate_match_method, w.gross_t, w.tare_t, w.received_at AS ticket_received_at,
                   r.receipt_no, r.received_at AS plant_received_at, t.last_ping_at,
                   COALESCE(array_agg(a.anomaly_type) FILTER (WHERE a.anomaly_type IS NOT NULL), '{}') AS types
            FROM gold.fact_load l
            JOIN cleaned.weighbridge_tickets w ON w.load_ref = l.load_ref
            LEFT JOIN cleaned.plant_receipts r ON r.load_ref = l.load_ref
            LEFT JOIN gold.fact_trip t ON t.load_ref = l.load_ref
            LEFT JOIN gold.fact_anomaly a ON a.entity_type = 'load' AND a.entity_id = l.load_ref
            GROUP BY l.load_ref, w.ticket_no, w.plate_recorded, w.plate_match_method, w.gross_t, w.tare_t,
                     w.received_at, r.receipt_no, r.received_at, t.last_ping_at
            ORDER BY l.weighed_at""")
        d["loads"] = [{
            "id": r["load_ref"], "plate": plates.get(r["truck_id"]), "pit": r["pit"], "at": ts(r["weighed_at"]),
            "wb": num(r["weighbridge_net_t"]), "plant": num(r["plant_received_t"]), "var": num(r["variance_t"]),
            "has_receipt": r["has_plant_receipt"], "reached": r["reached_plant"], "km": num(r["km_from_plant"]),
            "late": r["late_ticket"], "ticket": r["ticket_no"], "plate_rec": r["plate_recorded"],
            "match": r["plate_match_method"], "gross": num(r["gross_t"]), "tare": num(r["tare_t"]),
            "ticket_at": ts(r["ticket_received_at"]), "receipt": r["receipt_no"], "receipt_at": ts(r["plant_received_at"]),
            "ping_at": ts(r["last_ping_at"]), "types": list(r["types"])} for r in loads]

        # ---- sample trips with GPS traces (2 missing + 2 normal) ----
        want = [r["load_ref"] for r in q(cur, "SELECT load_ref FROM gold.fact_load WHERE NOT has_plant_receipt ORDER BY weighed_at LIMIT 2")]
        want += [r["load_ref"] for r in q(cur, """SELECT load_ref FROM gold.fact_load WHERE has_plant_receipt AND reached_plant
                                                   AND variance_t > -1 ORDER BY weighed_at LIMIT 2""")]
        d["trips"] = []
        for ref in want:
            pings = q(cur, """
                SELECT p.ts, p.lat, p.lon FROM gold.fact_load l
                JOIN cleaned.trucks tr USING (truck_id) JOIN cleaned.gps_pings p ON p.device_id = tr.device_id
                WHERE l.load_ref = %s
                  AND p.ts BETWEEN l.weighed_at - interval '35 minutes'
                      AND LEAST(l.weighed_at + interval '100 minutes',
                                COALESCE((SELECT min(w2.weighed_at) FROM cleaned.weighbridge_tickets w2
                                          WHERE w2.truck_id = l.truck_id AND w2.weighed_at > l.weighed_at) - interval '35 minutes',
                                         'infinity'::timestamp))
                ORDER BY p.ts""", (ref,))
            d["trips"].append({"load": ref, "pings": [{"t": ts(x["ts"]), "lat": x["lat"], "lon": x["lon"]} for x in pings]})

        # ---- pipeline health ----
        counts = {}
        for schema, tables in {"raw": ["trucks", "weighbridge_tickets", "gps_pings", "fuel_logs", "plant_receipts"],
                               "cleaned": ["trucks", "weighbridge_tickets", "duplicate_tickets", "gps_pings", "fuel_logs", "plant_receipts"],
                               "gold": ["dim_truck", "dim_date", "fact_trip", "fact_load", "fact_fuel_daily", "fact_anomaly"]}.items():
            for t in tables:
                counts[f"{schema}.{t}"] = one(cur, f"SELECT count(*) AS n FROM {schema}.{t}")["n"]
        d["counts"] = counts
        d["sources"] = [
            {"name": "Weighbridge tickets", "kind": "CSV export", "rows": counts["raw.weighbridge_tickets"],
             "first": ts(one(cur, "SELECT min(weighed_at::timestamp) AS v FROM raw.weighbridge_tickets")["v"]),
             "last": ts(one(cur, "SELECT max(weighed_at::timestamp) AS v FROM raw.weighbridge_tickets")["v"])},
            {"name": "GPS pings", "kind": "Telematics feed", "rows": counts["raw.gps_pings"],
             "first": ts(one(cur, "SELECT min(ts::timestamp) AS v FROM raw.gps_pings")["v"]),
             "last": ts(one(cur, "SELECT max(ts::timestamp) AS v FROM raw.gps_pings")["v"])},
            {"name": "Plant receipts", "kind": "CSV export", "rows": counts["raw.plant_receipts"],
             "first": ts(one(cur, "SELECT min(received_at::timestamp) AS v FROM raw.plant_receipts")["v"]),
             "last": ts(one(cur, "SELECT max(received_at::timestamp) AS v FROM raw.plant_receipts")["v"])},
            {"name": "Fuel logs", "kind": "Spreadsheet", "rows": counts["raw.fuel_logs"],
             "first": str(one(cur, "SELECT min(date::date) AS v FROM raw.fuel_logs")["v"]),
             "last": str(one(cur, "SELECT max(date::date) AS v FROM raw.fuel_logs")["v"])},
        ]
        qc = one(cur, """
            SELECT (SELECT count(*) FROM cleaned.duplicate_tickets) AS duplicates,
                   (SELECT count(*) FROM cleaned.weighbridge_tickets WHERE plate_match_method IN ('normalised','fuzzy')) AS plates_fixed,
                   (SELECT count(*) FROM cleaned.weighbridge_tickets WHERE plate_match_method = 'unmatched') AS unmatched,
                   (SELECT count(*) FROM cleaned.weighbridge_tickets WHERE is_late) AS late""")
        d["quality"] = {k2: v for k2, v in qc.items()}

        # ---- latest-day summary for the phone report ----
        last = d["daily"][-1]
        d["report"] = {"day": last, "exceptions_that_day": sum(1 for e in exceptions if e["at"] and e["at"][:10] == last["date"]),
                       "top": next((e for e in exceptions if e["at"] and e["at"][:10] == last["date"]), None)}

    with open("data.js", "w", encoding="utf-8") as f:
        f.write("// Generated by export_dashboard_data.py from the Neon gold schema. Do not edit by hand.\n")
        f.write("window.DASHBOARD = " + json.dumps(d, default=str) + ";\n")
    print(f"Wrote data.js: {len(d['loads'])} loads, {len(d['exceptions'])} exceptions, {len(d['trips'])} sample trips")


if __name__ == "__main__":
    main()
