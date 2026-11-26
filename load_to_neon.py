"""
Load the raw CSV files into Neon (PostgreSQL) as the RAW layer.

Raw means "as received": every column is stored as text, nothing is cleaned or fixed.
Cleaning happens in the next step, in a separate `cleaned` schema.

Setup:
    1. pip install "psycopg[binary]"
    2. Put your Neon connection string in a file called .env in this folder:
           DATABASE_URL=postgresql://user:password@host/neondb?sslmode=require
       (.env must be listed in .gitignore so it is never committed)
    3. python generate_data.py          # creates data/raw/*.csv
    4. python load_to_neon.py

Safe to run again: it drops and recreates the raw tables each time.
"""
import csv
import os
import sys

import psycopg
from psycopg import sql

DATA_DIR = os.path.join("data", "raw")

# table name -> csv file. answer_key goes to a separate "eval" schema on purpose,
# so the pipeline can never use the answers by accident.
RAW_TABLES = {
    "trucks": "trucks.csv",
    "weighbridge_tickets": "weighbridge_tickets.csv",
    "gps_pings": "gps_pings.csv",
    "fuel_logs": "fuel_logs.csv",
    "plant_receipts": "plant_receipts.csv",
}
EVAL_TABLES = {"answer_key": "answer_key.csv"}


def read_env(path=".env"):
    """Tiny .env reader so no extra package is needed."""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def load_table(cur, schema, table, csv_path):
    with open(csv_path, newline="", encoding="utf-8") as f:
        reader = csv.reader(f)
        header = next(reader)
        cols = sql.SQL(", ").join(sql.SQL("{} text").format(sql.Identifier(c)) for c in header)
        cur.execute(sql.SQL("DROP TABLE IF EXISTS {}.{}").format(sql.Identifier(schema), sql.Identifier(table)))
        cur.execute(sql.SQL("CREATE TABLE {}.{} ({})").format(sql.Identifier(schema), sql.Identifier(table), cols))
        copy = sql.SQL("COPY {}.{} ({}) FROM STDIN").format(
            sql.Identifier(schema), sql.Identifier(table),
            sql.SQL(", ").join(sql.Identifier(c) for c in header))
        n = 0
        with cur.copy(copy) as cp:
            for row in reader:
                # empty cells become NULL, everything else stays exactly as received
                cp.write_row([v if v != "" else None for v in row])
                n += 1
    return n


def main():
    read_env()
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is not set. Add it to a .env file in this folder (see the top of this script).")
    missing = [f for f in list(RAW_TABLES.values()) + list(EVAL_TABLES.values())
               if not os.path.exists(os.path.join(DATA_DIR, f))]
    if missing:
        sys.exit(f"Missing files in {DATA_DIR}: {', '.join(missing)}. Run python generate_data.py first.")

    with psycopg.connect(url) as conn:
        with conn.cursor() as cur:
            cur.execute("CREATE SCHEMA IF NOT EXISTS raw")
            cur.execute("CREATE SCHEMA IF NOT EXISTS eval")
            print("Loading into Neon...")
            for table, fname in RAW_TABLES.items():
                n = load_table(cur, "raw", table, os.path.join(DATA_DIR, fname))
                print(f"  raw.{table:<22} {n:>7} rows")
            for table, fname in EVAL_TABLES.items():
                n = load_table(cur, "eval", table, os.path.join(DATA_DIR, fname))
                print(f"  eval.{table:<21} {n:>7} rows  (answer key, not source data)")
        conn.commit()
    print("Done. Open the Neon SQL Editor and try: SELECT * FROM raw.weighbridge_tickets LIMIT 10;")


if __name__ == "__main__":
    main()
