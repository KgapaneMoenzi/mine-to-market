"""
Measure detection accuracy over many random datasets (hard mode), not just one lucky seed.

    set BENCH_DATABASE_URL=postgresql://...   (a SCRATCH database, never your real one)
    python bench_accuracy.py 20

For each seed it generates fresh hard-mode data, rebuilds raw, cleaned and gold, runs every
detector and scores it against the answer key. WARNING: it drops and recreates those schemas,
so it refuses to run against the database in DATABASE_URL.
"""
import os
import subprocess
import sys

import psycopg

from load_to_neon import read_env

TYPES = ["overloaded", "missing_trip", "under_declared", "under_declaring_truck",
         "fuel_anomaly", "skimming_truck", "fuel_siphoning"]


def sh(*args):
    subprocess.run([sys.executable, *args], check=True, stdout=subprocess.DEVNULL)


def main():
    read_env()
    bench = os.environ.get("BENCH_DATABASE_URL")
    if not bench:
        sys.exit("Set BENCH_DATABASE_URL to a scratch database first.")
    if bench == os.environ.get("DATABASE_URL"):
        sys.exit("Refusing to run: BENCH_DATABASE_URL is the same as DATABASE_URL.")
    runs = int(sys.argv[1]) if len(sys.argv) > 1 else 20
    env_backup = os.environ["DATABASE_URL"] if "DATABASE_URL" in os.environ else None
    os.environ["DATABASE_URL"] = bench          # child scripts read this
    tot = {t: {"planted": 0, "detected": 0, "correct": 0} for t in TYPES}
    for seed in range(1, runs + 1):
        sh("generate_data.py", "--hard", "--seed", str(seed))
        sh("load_to_neon.py")
        for f in ("01_clean", "03_gold", "07_detect_subtle"):
            sh("run_sql.py", f"sql/{f}.sql")
        with psycopg.connect(bench) as conn, conn.cursor() as cur:
            cur.execute(open("sql/08_evaluate_all.sql", encoding="utf-8").read().split("-- Which false")[0])
            for ft, planted, detected, correct, *_ in cur.fetchall():
                tot[ft]["planted"] += planted; tot[ft]["detected"] += detected; tot[ft]["correct"] += correct
        print(f"seed {seed} done")
    print(f"\nAccuracy over {runs} random datasets (hard mode)")
    print(f"{'fault type':<24}{'planted':>8}{'detected':>9}{'correct':>8}{'precision':>10}{'recall':>8}")
    for t in TYPES:
        a = tot[t]
        p = f"{100 * a['correct'] / a['detected']:.1f}%" if a["detected"] else "n/a"
        r = f"{100 * a['correct'] / a['planted']:.1f}%" if a["planted"] else "n/a"
        print(f"{t:<24}{a['planted']:>8}{a['detected']:>9}{a['correct']:>8}{p:>10}{r:>8}")
    if env_backup:
        os.environ["DATABASE_URL"] = env_backup


if __name__ == "__main__":
    main()
