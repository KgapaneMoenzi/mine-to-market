"""
Builds the dashboard data for ONE mine. Every query is filtered by mine_id, and mine_id
always comes from the logged-in user's database record, never from the request.
"""
from datetime import datetime

ANOMALY_INFO = {
    "missing_trip":          ("High",   "Missing trips"),
    "overloaded":            ("High",   "Overloaded trucks"),
    "under_declaring_truck": ("High",   "Trucks under-declaring"),
    "under_declared":        ("Medium", "Under-declared loads"),
    "fuel_anomaly":          ("Medium", "Fuel anomalies"),
    "skimming_truck":        ("High",   "Trucks skimming small amounts"),
    "fuel_siphoning":        ("Medium", "Possible fuel siphoning"),
}
SITE = {
    "plant": {"name": "Plant", "lat": -26.02, "lon": 29.20, "radius_km": 0.5},
    "weighbridge": {"name": "Weighbridge", "lat": -25.99, "lon": 29.15},
    "pits": [{"name": "Pit A", "lat": -25.93, "lon": 29.10},
             {"name": "Pit B", "lat": -25.95, "lon": 29.13},
             {"name": "Pit C", "lat": -25.97, "lon": 29.09}],
}


def _q(cur, sql, params=None):
    cur.execute(sql, params)
    return cur.fetchall()


def _one(cur, sql, params=None):
    return _q(cur, sql, params)[0]


def _ts(v):
    return v.strftime("%Y-%m-%d %H:%M") if v is not None else None


def _num(v, nd=2):
    return None if v is None else round(float(v), nd)


def build(cur, mine_id, mine_name):
    d = {"anomaly_info": {k: {"priority": v[0], "label": v[1]} for k, v in ANOMALY_INFO.items()}, "site": SITE}
    M = (mine_id,)

    k = _one(cur, """
        SELECT count(*) AS loads, sum(weighbridge_net_t) AS wb, sum(plant_received_t) AS plant,
               sum(weighbridge_net_t) FILTER (WHERE NOT has_plant_receipt) AS missing_t,
               -sum(variance_t) FILTER (WHERE variance_t < -1.0) AS under_t,
               sum(variance_t) AS variance_t,
               sum(weighbridge_net_t) FILTER (WHERE has_plant_receipt) AS wb_received,
               min(date_key) AS d0, max(date_key) AS d1
        FROM gold.fact_load WHERE mine_id = %s""", M)
    if not k["loads"]:
        return {"empty": True, "meta": {"site_name": mine_name}}

    plates = {r["truck_id"]: r["plate"] for r in _q(cur, "SELECT truck_id, plate FROM gold.dim_truck WHERE mine_id = %s", M)}
    exc_n = _one(cur, "SELECT count(*) AS n FROM gold.fact_anomaly WHERE mine_id = %s", M)["n"]
    gap = float(k["wb"]) - float(k["plant"] or 0)
    missing_t, under_t = float(k["missing_t"] or 0), float(k["under_t"] or 0)

    d["meta"] = {"generated_at": _ts(datetime.now()), "period_start": str(k["d0"]), "period_end": str(k["d1"]), "site_name": mine_name}
    d["kpis"] = {"loads": k["loads"], "trucks": len(plates), "weighbridge_t": _num(k["wb"], 1), "plant_t": _num(k["plant"], 1),
                 "variance_t": _num(k["variance_t"], 1),
                 "variance_pct": _num(100 * float(k["variance_t"] or 0) / float(k["wb_received"]), 2) if k["wb_received"] else None,
                 "exceptions": exc_n}
    d["gap"] = {"total_t": _num(gap, 1), "missing_trips_t": _num(missing_t, 1), "under_declared_t": _num(under_t, 1),
                "other_t": _num(gap - missing_t - under_t, 1)}

    d["daily"] = [{"date": str(r["date_key"]), "weekday": r["weekday"].strip(), "loads": r["loads"],
                   "weighbridge_t": _num(r["wb"], 1), "plant_t": _num(r["plant"], 1), "variance_t": _num(r["var"], 1),
                   "variance_pct": _num(r["pct"], 2), "no_receipt": r["no_receipt"]}
                  for r in _q(cur, """
        SELECT date_key, to_char(date_key, 'Dy') AS weekday, count(*) AS loads,
               round(sum(weighbridge_net_t), 1) AS wb, round(sum(plant_received_t), 1) AS plant,
               round(sum(variance_t), 1) AS var,
               round(100 * sum(variance_t) / NULLIF(sum(weighbridge_net_t) FILTER (WHERE has_plant_receipt), 0), 2) AS pct,
               count(*) FILTER (WHERE NOT has_plant_receipt) AS no_receipt
        FROM gold.fact_load WHERE mine_id = %s GROUP BY date_key ORDER BY date_key""", M)]

    d["fuel"] = [{"plate": r["plate"], "lpt": _num(r["lpt"], 1), "flag": r["flag"]} for r in _q(cur, """
        SELECT t.plate, sum(f.litres) / sum(f.trips_logged) AS lpt,
               EXISTS (SELECT 1 FROM gold.fact_anomaly a WHERE a.mine_id = t.mine_id
                       AND a.anomaly_type = 'fuel_anomaly' AND a.entity_id = t.truck_id) AS flag
        FROM gold.fact_fuel_daily f JOIN gold.dim_truck t ON t.truck_id = f.truck_id AND t.mine_id = f.mine_id
        WHERE f.mine_id = %s GROUP BY t.truck_id, t.plate, t.mine_id ORDER BY lpt DESC""", M)]

    exceptions = []
    for r in _q(cur, """
        SELECT a.anomaly_type, a.entity_type, a.entity_id, a.detail, l.truck_id AS load_truck, l.weighed_at,
               CASE a.anomaly_type WHEN 'missing_trip' THEN l.weighbridge_net_t
                                   WHEN 'under_declared' THEN -l.variance_t
                                   WHEN 'overloaded' THEN l.weighbridge_net_t - 36 END AS impact_t
        FROM gold.fact_anomaly a
        LEFT JOIN gold.fact_load l ON a.entity_type = 'load' AND l.load_ref = a.entity_id AND l.mine_id = a.mine_id
        WHERE a.mine_id = %s""", M):
        truck = r["load_truck"] if r["entity_type"] == "load" else r["entity_id"]
        exceptions.append({"type": r["anomaly_type"], "priority": ANOMALY_INFO[r["anomaly_type"]][0], "entity": r["entity_id"],
                           "entity_type": r["entity_type"], "plate": plates.get(truck), "detail": r["detail"],
                           "impact_t": _num(r["impact_t"], 1), "at": _ts(r["weighed_at"])})
    order = {"High": 0, "Medium": 1}
    exceptions.sort(key=lambda e: (order[e["priority"]], -(e["impact_t"] or 0)))
    d["exceptions"] = exceptions
    d["anomaly_counts"] = {}
    for e in exceptions:
        d["anomaly_counts"][e["type"]] = d["anomaly_counts"].get(e["type"], 0) + 1

    loads = _q(cur, """
        SELECT l.load_ref, l.truck_id, l.pit, l.weighed_at, l.weighbridge_net_t, l.plant_received_t, l.variance_t,
               l.has_plant_receipt, l.reached_plant, l.km_from_plant, l.late_ticket,
               w.ticket_no, w.plate_recorded, w.plate_match_method, w.gross_t, w.tare_t,
               r.receipt_no, r.received_at AS plant_received_at, t.last_ping_at,
               COALESCE(array_agg(a.anomaly_type) FILTER (WHERE a.anomaly_type IS NOT NULL), '{}') AS types
        FROM gold.fact_load l
        JOIN cleaned.weighbridge_tickets w ON w.load_ref = l.load_ref
        LEFT JOIN cleaned.plant_receipts r ON r.load_ref = l.load_ref
        LEFT JOIN gold.fact_trip t ON t.load_ref = l.load_ref AND t.mine_id = l.mine_id
        LEFT JOIN gold.fact_anomaly a ON a.entity_type = 'load' AND a.entity_id = l.load_ref AND a.mine_id = l.mine_id
        WHERE l.mine_id = %s
        GROUP BY l.load_ref, l.truck_id, l.pit, l.weighed_at, l.weighbridge_net_t, l.plant_received_t, l.variance_t,
                 l.has_plant_receipt, l.reached_plant, l.km_from_plant, l.late_ticket,
                 w.ticket_no, w.plate_recorded, w.plate_match_method, w.gross_t, w.tare_t, r.receipt_no, r.received_at, t.last_ping_at
        ORDER BY l.weighed_at""", M)
    d["loads"] = [{"id": r["load_ref"], "plate": plates.get(r["truck_id"]), "pit": r["pit"], "at": _ts(r["weighed_at"]),
                   "wb": _num(r["weighbridge_net_t"]), "plant": _num(r["plant_received_t"]), "var": _num(r["variance_t"]),
                   "has_receipt": r["has_plant_receipt"], "reached": r["reached_plant"], "km": _num(r["km_from_plant"]),
                   "late": r["late_ticket"], "ticket": r["ticket_no"], "plate_rec": r["plate_recorded"],
                   "match": r["plate_match_method"], "gross": _num(r["gross_t"]), "tare": _num(r["tare_t"]),
                   "receipt": r["receipt_no"], "receipt_at": _ts(r["plant_received_at"]), "ping_at": _ts(r["last_ping_at"]),
                   "types": list(r["types"])} for r in loads]

    want = [r["load_ref"] for r in _q(cur, "SELECT load_ref FROM gold.fact_load WHERE mine_id = %s AND NOT has_plant_receipt ORDER BY weighed_at LIMIT 2", M)]
    want += [r["load_ref"] for r in _q(cur, """SELECT load_ref FROM gold.fact_load WHERE mine_id = %s AND has_plant_receipt
                                               AND reached_plant AND variance_t > -1 ORDER BY weighed_at LIMIT 2""", M)]
    d["trips"] = []
    for ref in want:
        pings = _q(cur, """
            SELECT p.ts, p.lat, p.lon FROM gold.fact_load l
            JOIN cleaned.trucks tr ON tr.truck_id = l.truck_id
            JOIN cleaned.gps_pings p ON p.device_id = tr.device_id
            WHERE l.load_ref = %s AND l.mine_id = %s
              AND p.ts BETWEEN l.weighed_at - interval '35 minutes'
                  AND LEAST(l.weighed_at + interval '100 minutes',
                            COALESCE((SELECT min(w2.weighed_at) FROM cleaned.weighbridge_tickets w2
                                      WHERE w2.truck_id = l.truck_id AND w2.weighed_at > l.weighed_at) - interval '35 minutes',
                                     'infinity'::timestamp))
            ORDER BY p.ts""", (ref, mine_id))
        d["trips"].append({"load": ref, "pings": [{"t": _ts(x["ts"]), "lat": x["lat"], "lon": x["lon"]} for x in pings]})

    # ---- pipeline view: only this mine's rows ----
    n_tickets = _one(cur, "SELECT count(*) AS n, min(w.weighed_at) AS a, max(w.weighed_at) AS b FROM cleaned.weighbridge_tickets w JOIN app.truck_mine tm ON tm.truck_id = w.truck_id WHERE tm.mine_id = %s", M)
    n_dups = _one(cur, "SELECT count(*) AS n FROM cleaned.duplicate_tickets x JOIN app.truck_mine tm ON tm.truck_id = x.truck_id WHERE tm.mine_id = %s", M)["n"]
    n_gps = _one(cur, """SELECT count(*) AS n, min(p.ts) AS a, max(p.ts) AS b FROM cleaned.gps_pings p
                         JOIN cleaned.trucks c ON c.device_id = p.device_id JOIN app.truck_mine tm ON tm.truck_id = c.truck_id
                         WHERE tm.mine_id = %s""", M)
    n_rec = _one(cur, "SELECT count(*) AS n, min(r.received_at) AS a, max(r.received_at) AS b FROM cleaned.plant_receipts r JOIN gold.fact_load l ON l.load_ref = r.load_ref WHERE l.mine_id = %s", M)
    n_fuel = _one(cur, "SELECT count(*) AS n, min(date_key) AS a, max(date_key) AS b FROM gold.fact_fuel_daily WHERE mine_id = %s", M)
    gold_tables = {t: _one(cur, f"SELECT count(*) AS n FROM gold.{t} WHERE mine_id = %s", M)["n"]
                   for t in ["dim_truck", "fact_trip", "fact_load", "fact_fuel_daily", "fact_anomaly"]}
    cleaned_tables = {"weighbridge_tickets": n_tickets["n"], "duplicate_tickets": n_dups, "gps_pings": n_gps["n"],
                      "plant_receipts": n_rec["n"], "fuel_logs": n_fuel["n"]}
    d["pipeline"] = {"cleaned_total": sum(v for kk, v in cleaned_tables.items() if kk != "duplicate_tickets"),
                     "gold_total": gold_tables["fact_load"],
                     "tables": [{"table": "cleaned." + kk, "rows": v} for kk, v in cleaned_tables.items()] +
                               [{"table": "gold." + kk, "rows": v} for kk, v in gold_tables.items()]}
    d["sources"] = [
        {"name": "Weighbridge tickets", "kind": "CSV export", "rows": n_tickets["n"], "first": _ts(n_tickets["a"]), "last": _ts(n_tickets["b"])},
        {"name": "GPS pings", "kind": "Telematics feed", "rows": n_gps["n"], "first": _ts(n_gps["a"]), "last": _ts(n_gps["b"])},
        {"name": "Plant receipts", "kind": "CSV export", "rows": n_rec["n"], "first": _ts(n_rec["a"]), "last": _ts(n_rec["b"])},
        {"name": "Fuel logs", "kind": "Spreadsheet", "rows": n_fuel["n"], "first": str(n_fuel["a"]), "last": str(n_fuel["b"])}]
    qc = _one(cur, """
        SELECT count(*) FILTER (WHERE w.plate_match_method IN ('normalised', 'fuzzy')) AS plates_fixed,
               count(*) FILTER (WHERE w.plate_match_method = 'unmatched') AS unmatched,
               count(*) FILTER (WHERE w.is_late) AS late
        FROM cleaned.weighbridge_tickets w JOIN app.truck_mine tm ON tm.truck_id = w.truck_id WHERE tm.mine_id = %s""", M)
    d["quality"] = {"duplicates": n_dups, "plates_fixed": qc["plates_fixed"], "unmatched": qc["unmatched"], "late": qc["late"]}

    last = d["daily"][-1]
    d["report"] = {"day": last, "exceptions_that_day": sum(1 for e in exceptions if e["at"] and e["at"][:10] == last["date"]),
                   "top": next((e for e in exceptions if e["at"] and e["at"][:10] == last["date"]), None)}
    return d
