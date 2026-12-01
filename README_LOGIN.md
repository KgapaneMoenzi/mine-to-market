# Login and sign-up (multi-tenant)

Each mine has its own account space. A mine signs up, becomes its admin, then adds its own staff.
Every database query is filtered by the mine_id stored on the logged-in user's row, so one mine can never see another's data.

## Run (PowerShell, from the project folder)
    pip install -r requirements.txt
    python run_sql.py sql/03_gold.sql        # only if gold is not built yet
    python setup_tenants.py                  # creates 3 demo mines; SAVE the passwords it prints (shown once)
    uvicorn server:app --reload
Open http://127.0.0.1:8000

After ANY rebuild of gold (03_gold.sql) run `python setup_tenants.py` again to re-tag mine_id.

## Security design
- Passwords: scrypt hash with random salt (never stored plain)
- Session: signed JWT in an HttpOnly, SameSite=Lax cookie
- Roles: admin (manage staff) and staff (view only)
- Rate limiting on login/sign-up; generic "wrong email or password" message
- Only the web/ folder is served; .env, server.py etc. are not reachable
- Set COOKIE_SECURE=1 when deploying over HTTPS

## Known limitations
- Raw and cleaned layers are not tenant-tagged (only gold is)
- New mines cannot upload their own data yet (they see "No data yet")
- Rate limit and cache are in memory (reset on restart, single process)
- Possible hardening: Postgres row-level security, email verification, password reset
