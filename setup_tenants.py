"""
Set up accounts and tenants in Neon, and tag the Gold tables with their owning mine.

    python setup_tenants.py

Run it after sql/03_gold.sql. It is safe to run again (and MUST be run again after every
rebuild of the gold schema, to re-tag the rows). The first run creates three demo mines and
one admin login per mine, and prints the passwords ONCE. Copy them somewhere safe.
"""
import os
import secrets
import sys

import psycopg

from auth_utils import hash_password
from load_to_neon import read_env

DEMO_MINES = [("Demo Colliery A", "demo-a"), ("Demo Quarry B", "demo-b"), ("Demo Haulage C", "demo-c")]


def run_file(cur, path):
    """Run a .sql file and return the rows of its last SELECT (if any)."""
    with open(path, encoding="utf-8") as f:
        cur.execute(f.read())
    rows = None
    while True:
        if cur.description:
            rows = cur.fetchall()
        if not cur.nextset():
            break
    return rows


def main():
    read_env()
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is not set. Add it to your .env file.")
    with psycopg.connect(url) as conn:
        with conn.cursor() as cur:
            run_file(cur, "sql/05_tenants.sql")
            cur.execute("SELECT count(*) FROM app.mines")
            if cur.fetchone()[0] == 0:
                cur.execute("SELECT truck_id FROM cleaned.trucks ORDER BY truck_id")
                trucks = [r[0] for r in cur.fetchall()]
                print("Created demo mines. SAVE THESE PASSWORDS, they are shown only once:\n")
                for i, (name, slug) in enumerate(DEMO_MINES):
                    cur.execute("INSERT INTO app.mines (name, slug) VALUES (%s, %s) RETURNING mine_id", (name, slug))
                    mine_id = cur.fetchone()[0]
                    for t in trucks[i::len(DEMO_MINES)]:
                        cur.execute("INSERT INTO app.truck_mine (truck_id, mine_id) VALUES (%s, %s)", (t, mine_id))
                    email, password = f"admin@{slug}.test", secrets.token_urlsafe(12)
                    cur.execute("INSERT INTO app.users (mine_id, email, full_name, password_hash, role) "
                                "VALUES (%s, %s, %s, %s, 'admin')", (mine_id, email, f"{name} Admin", hash_password(password)))
                    print(f"  {name:<18} email: {email:<22} password: {password}")
                print()
            else:
                print("Demo mines already exist (passwords are not shown again).")
            rows = run_file(cur, "sql/06_tag_gold.sql")
            print("\nGold rows per mine:")
            for mine, trucks_n, loads in rows:
                print(f"  {mine:<18} trucks: {trucks_n}   loads: {loads}")
        conn.commit()


if __name__ == "__main__":
    main()
