-- 05_tenants.sql : accounts and tenants (safe to re-run; never drops users)
-- A "mine" is a tenant. Every user belongs to exactly one mine.
CREATE SCHEMA IF NOT EXISTS app;

CREATE TABLE IF NOT EXISTS app.mines (
  mine_id    serial PRIMARY KEY,
  name       text NOT NULL,
  slug       text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.users (
  user_id       serial PRIMARY KEY,
  mine_id       int  NOT NULL REFERENCES app.mines(mine_id) ON DELETE CASCADE,
  email         text NOT NULL,
  full_name     text NOT NULL,
  password_hash text NOT NULL,           -- scrypt hash, never the password itself
  role          text NOT NULL CHECK (role IN ('admin', 'staff')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower ON app.users (lower(email));

-- Which mine owns which truck (demo data is split across demo mines)
CREATE TABLE IF NOT EXISTS app.truck_mine (
  truck_id text PRIMARY KEY,
  mine_id  int NOT NULL REFERENCES app.mines(mine_id) ON DELETE CASCADE
);
