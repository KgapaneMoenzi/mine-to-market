"""
Run a .sql file against Neon and print any results.

    python run_sql.py sql/01_clean.sql
    python run_sql.py sql/02_evaluate.sql

Reads DATABASE_URL from .env (same as load_to_neon.py).
"""
import os
import sys

import psycopg

from load_to_neon import read_env


def main():
    if len(sys.argv) != 2:
        sys.exit("Usage: python run_sql.py sql/01_clean.sql")
    read_env()
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is not set. Add it to your .env file.")
    with open(sys.argv[1], encoding="utf-8") as f:
        script = f.read()
    with psycopg.connect(url) as conn:
        with conn.cursor() as cur:
            cur.execute(script)
            while True:
                if cur.description:
                    cols = [d.name for d in cur.description]
                    rows = cur.fetchall()
                    widths = [max(len(str(x)) for x in [c] + [r[i] for r in rows]) for i, c in enumerate(cols)]
                    print("  ".join(c.ljust(w) for c, w in zip(cols, widths)))
                    print("  ".join("-" * w for w in widths))
                    for r in rows:
                        print("  ".join(str(v).ljust(w) for v, w in zip(r, widths)))
                    print()
                if not cur.nextset():
                    break
        conn.commit()
    print("Done.")


if __name__ == "__main__":
    main()
