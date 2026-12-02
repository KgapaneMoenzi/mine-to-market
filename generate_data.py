"""
Synthetic data generator for the Mine-to-Market Reconciliation Platform.

Creates messy but realistic CSV files for a small colliery and plants KNOWN faults,
so the pipeline you build later can be scored against an answer key.

Usage (from the project folder):
    python generate_data.py                 # 7 days, seed 42
    python generate_data.py --days 14 --seed 7

Output (data/raw/):
    trucks.csv               truck register
    weighbridge_tickets.csv  one row per ticket (includes duplicates, typos, late arrivals)
    gps_pings.csv            GPS points per trip
    fuel_logs.csv            fuel issued per truck per day
    plant_receipts.csv       tonnes received at the plant
    answer_key.csv           every planted fault (do NOT feed this to the pipeline)

Only the Python standard library is used.
"""
import argparse
import csv
import os
import random
from datetime import datetime, timedelta

# ---- site layout (schematic coordinates near Emalahleni, Mpumalanga) ----
PITS = {"Pit A": (-25.93, 29.10), "Pit B": (-25.95, 29.13), "Pit C": (-25.97, 29.09)}
WEIGHBRIDGE = (-25.99, 29.15)
PLANT = (-26.02, 29.20)
OFF_ROUTE = (-26.045, 29.145)          # where "lost" trucks stop

TOLERANCE_NOTE = "Plant tonnes are normally within about 0.5 t of weighbridge net."


def make_plate(rng):
    return f"NP {rng.randint(100, 999)} MP"


def typo(plate, rng):
    """Return a messy version of a plate as a clerk or OCR might record it."""
    kind = rng.choice(["nospace", "lower", "swap", "ocr"])
    if kind == "nospace":
        return plate.replace(" ", "")
    if kind == "lower":
        return plate.lower()
    if kind == "swap":
        return plate.replace("MP", "NP", 1) if rng.random() < 0.5 else plate.replace("NP", "MP", 1)
    return plate.replace("8", "B").replace("0", "O").replace("1", "I")


def lerp(a, b, t):
    return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=7)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--trucks", type=int, default=12)
    ap.add_argument("--out", default=os.path.join("data", "raw"))
    ap.add_argument("--start", default="2026-11-02")
    ap.add_argument("--hard", action="store_true",
                    help="harder mode: subtle skimming, mild fuel siphoning, noisier scales and honest glitches")
    args = ap.parse_args()

    rng = random.Random(args.seed)
    os.makedirs(args.out, exist_ok=True)
    start = datetime.fromisoformat(args.start)

    # ---- trucks ----
    contractors = ["Khumalo Haulage", "Mpumalanga Bulk Carriers", "Sibanye Transport", "Ndlovu Logistics"]
    plates = set()
    while len(plates) < args.trucks:
        plates.add(make_plate(rng))
    plates = sorted(plates)
    trucks = []
    for i, p in enumerate(plates):
        trucks.append({
            "truck_id": f"T{i + 1:03d}",
            "plate": p,
            "device_id": f"GPS-{rng.randint(10000, 99999)}",
            "contractor": rng.choice(contractors),
            "tare_t": round(rng.uniform(16.8, 19.2), 1),
            "driver_nickname": rng.choice(["Sipho", "Themba", "Bra J", "Lucky", "Mandla", "Oupa", "Zweli", "Big T"]),
        })

    # Planted behaviours (chosen once so they are consistent and discoverable)
    under_declarer = rng.choice(trucks)["truck_id"]          # plant receives ~2 t less than weighbridge
    fuel_thief = rng.choice([t for t in trucks if t["truck_id"] != under_declarer])["truck_id"]  # +35% fuel

    skimmer = siphoner = None
    if args.hard:   # extra draws happen only in hard mode, so the default data does not change
        others = [t["truck_id"] for t in trucks if t["truck_id"] not in (under_declarer, fuel_thief)]
        skimmer = rng.choice(others)                                  # loses 0.3 to 0.7 t on most loads
        siphoner = rng.choice([t for t in others if t != skimmer])    # burns about 12% more fuel per trip
    plant_noise = 0.35 if args.hard else 0.2

    tickets, pings, receipts, answer = [], [], [], []
    fuel_by_day = {}
    ticket_no = 88000
    load_no = 20000

    for d in range(args.days):
        day = start + timedelta(days=d)
        for tr in trucks:
            trips_today = rng.randint(4, 6)
            t0 = day + timedelta(hours=5, minutes=rng.randint(0, 40))
            litres_today = 0.0
            for _ in range(trips_today):
                load_no += 1
                load_id = f"L-{load_no}"
                pit_name = rng.choice(list(PITS))
                pit_net = round(min(rng.gauss(33.2, 1.0), 35.2), 2)
                overloaded = rng.random() < 0.02
                if overloaded:
                    pit_net = round(rng.uniform(36.5, 38.5), 2)
                    answer.append((load_id, "", "overloaded", f"net {pit_net} t above 36 t limit"))

                loaded_at = t0
                wb_time = loaded_at + timedelta(minutes=rng.randint(22, 34))
                net_wb = round(pit_net + rng.gauss(0, 0.15), 2)
                gross = round(tr["tare_t"] + net_wb, 2)
                ticket_no += 1
                tno = f"W-{ticket_no}"
                recorded_plate = tr["plate"]
                if rng.random() < 0.04:
                    recorded_plate = typo(tr["plate"], rng)
                    if recorded_plate != tr["plate"]:   # only log typos that actually changed the plate
                        answer.append((load_id, tno, "plate_typo", f"'{tr['plate']}' recorded as '{recorded_plate}'"))
                received_at = wb_time + timedelta(minutes=rng.randint(1, 4))
                if rng.random() < 0.03:
                    received_at = wb_time + timedelta(hours=rng.randint(4, 20))
                    answer.append((load_id, tno, "late_ticket", f"received {received_at:%Y-%m-%d %H:%M}"))

                tickets.append({
                    "ticket_no": tno, "load_ref": load_id, "plate_recorded": recorded_plate,
                    "material": "Coal", "pit": pit_name,
                    "gross_t": gross, "tare_t": tr["tare_t"], "net_t": net_wb,
                    "weighed_at": wb_time.strftime("%Y-%m-%d %H:%M:%S"),
                    "received_at": received_at.strftime("%Y-%m-%d %H:%M:%S"),
                })

                # duplicate ticket: near-identical row, new ticket number, minutes later
                if rng.random() < 0.02:
                    ticket_no += 1
                    dno = f"W-{ticket_no}"
                    dup_time = wb_time + timedelta(minutes=rng.randint(3, 9))
                    tickets.append({
                        "ticket_no": dno, "load_ref": "", "plate_recorded": recorded_plate,
                        "material": "Coal", "pit": pit_name,
                        "gross_t": gross, "tare_t": tr["tare_t"], "net_t": net_wb,
                        "weighed_at": dup_time.strftime("%Y-%m-%d %H:%M:%S"),
                        "received_at": (dup_time + timedelta(minutes=2)).strftime("%Y-%m-%d %H:%M:%S"),
                    })
                    answer.append((load_id, dno, "duplicate_ticket", f"copy of {tno}"))

                # does this trip go missing?
                lost = rng.random() < 0.015
                trip_minutes = rng.randint(75, 95)
                arrive = loaded_at + timedelta(minutes=trip_minutes)

                # GPS pings every ~10 minutes
                n = trip_minutes // 10
                for k in range(n + 1):
                    frac = k / n
                    ts = loaded_at + timedelta(minutes=k * 10)
                    if frac < 0.33:
                        lat, lon = lerp(PITS[pit_name], WEIGHBRIDGE, frac / 0.33)
                    else:
                        target = OFF_ROUTE if (lost and frac > 0.6) else PLANT
                        lat, lon = lerp(WEIGHBRIDGE, target, (frac - 0.33) / 0.67)
                    pings.append({
                        "device_id": tr["device_id"], "ts": ts.strftime("%Y-%m-%d %H:%M:%S"),
                        "lat": round(lat + rng.gauss(0, 0.0004), 6), "lon": round(lon + rng.gauss(0, 0.0004), 6),
                        "speed_kmh": max(0, round(rng.gauss(32, 9), 1)),
                    })

                if lost:
                    answer.append((load_id, tno, "missing_trip", f"truck {tr['truck_id']} stopped off route, no plant receipt"))
                else:
                    plant_t = net_wb + rng.gauss(0, plant_noise)
                    if args.hard and tr["truck_id"] == skimmer and rng.random() < 0.85:
                        plant_t = net_wb - rng.uniform(0.3, 0.7)
                    elif args.hard and tr["truck_id"] not in (under_declarer, skimmer) and rng.random() < 0.015:
                        # honest scale glitch: looks like theft but is just measurement error (a decoy)
                        plant_t = net_wb - rng.uniform(1.1, 1.7)
                        answer.append((load_id, tno, "scale_glitch", f"decoy: plant scale read {round(plant_t, 2)} t vs weighbridge {net_wb} t"))
                    if tr["truck_id"] == under_declarer and rng.random() < 0.6:
                        plant_t = net_wb - rng.uniform(1.6, 2.4)
                        answer.append((load_id, tno, "under_declared", f"plant received {round(plant_t, 2)} t vs weighbridge {net_wb} t"))
                    receipts.append({
                        "receipt_no": f"R-{load_no}", "load_ref": load_id, "plate": tr["plate"],
                        "received_t": round(plant_t, 2), "received_at": arrive.strftime("%Y-%m-%d %H:%M:%S"),
                    })

                # fuel for this trip
                base_l = rng.gauss(95, 6)
                if tr["truck_id"] == fuel_thief:
                    base_l *= 1.35
                elif args.hard and tr["truck_id"] == siphoner:
                    base_l *= 1.12
                litres_today += base_l
                t0 = arrive + timedelta(minutes=rng.randint(30, 50))

            fuel_by_day[(tr["truck_id"], day.date())] = (round(litres_today, 1), trips_today)

    # fuel logs (daily fill, odometer-style) with a flag in the answer key
    fuel_rows = []
    for (tid, dte), (litres, trips) in sorted(fuel_by_day.items()):
        fuel_rows.append({"truck_id": tid, "date": dte.isoformat(), "litres": litres, "trips_logged": trips})
    answer.append(("", "", "fuel_anomaly", f"truck {fuel_thief} uses about 35% more fuel per trip than the fleet"))
    if args.hard:
        answer.append(("", "", "fuel_siphoning", f"truck {siphoner} uses about 12% more fuel per trip than the fleet"))
        answer.append(("", "", "skimming_truck", f"truck {skimmer} receives about 0.5 t less at the plant on most trips"))
    answer.append(("", "", "under_declaring_truck", f"truck {under_declarer} receives about 2 t less at the plant on most trips"))

    def write(name, rows, fields):
        with open(os.path.join(args.out, name), "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields)
            w.writeheader()
            w.writerows(rows)

    write("trucks.csv", trucks, ["truck_id", "plate", "device_id", "contractor", "tare_t", "driver_nickname"])
    write("weighbridge_tickets.csv", tickets, ["ticket_no", "load_ref", "plate_recorded", "material", "pit",
                                               "gross_t", "tare_t", "net_t", "weighed_at", "received_at"])
    write("gps_pings.csv", pings, ["device_id", "ts", "lat", "lon", "speed_kmh"])
    write("fuel_logs.csv", fuel_rows, ["truck_id", "date", "litres", "trips_logged"])
    write("plant_receipts.csv", receipts, ["receipt_no", "load_ref", "plate", "received_t", "received_at"])
    with open(os.path.join(args.out, "answer_key.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["load_ref", "ticket_no", "fault_type", "detail"])
        w.writerows(answer)

    counts = {}
    for a in answer:
        counts[a[2]] = counts.get(a[2], 0) + 1
    print(f"Wrote files to {args.out}")
    print(f"  trucks: {len(trucks)}  tickets: {len(tickets)}  gps pings: {len(pings)}  receipts: {len(receipts)}")
    print("  planted faults:", ", ".join(f"{k}={v}" for k, v in sorted(counts.items())))


if __name__ == "__main__":
    main()
