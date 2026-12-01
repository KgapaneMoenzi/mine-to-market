"""
Mine-to-Market web server: accounts, login, and per-mine dashboard data.

    pip install fastapi "uvicorn[standard]" pyjwt "psycopg[binary]"
    uvicorn server:app --reload          # then open http://127.0.0.1:8000

Security design:
  * Passwords are stored as scrypt hashes. The login cookie is HttpOnly + SameSite=Lax.
  * The mine a user may see comes from the database record of the logged-in user,
    never from anything the browser sends.
  * Only the web/ folder is served as files, so .env and the Python files are never exposed.
"""
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone

import jwt
import psycopg
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

import dashboard_data
from auth_utils import DUMMY_HASH, check_email, check_name, check_password, hash_password, slugify, verify_password
from load_to_neon import read_env

read_env()
DATABASE_URL = os.environ.get("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is not set. Add it to your .env file.")


def _secret():
    s = os.environ.get("SECRET_KEY")
    if not s:                                   # first run: create one and keep it in .env
        s = secrets.token_urlsafe(48)
        with open(".env", "a", encoding="utf-8") as f:
            f.write("\nSECRET_KEY=" + s + "\n")
        os.environ["SECRET_KEY"] = s
    return s


SECRET = _secret()
COOKIE = "mm_session"
SESSION_HOURS = 8
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "0") == "1"      # set to 1 when served over https

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "same-origin"
    if request.url.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


def db():
    return psycopg.connect(DATABASE_URL, row_factory=dict_row)


# ---------- simple in-memory rate limiting ----------
_hits = {}


def throttle(key, limit, window_s):
    now = time.time()
    hits = [t for t in _hits.get(key, []) if now - t < window_s]
    if len(hits) >= limit:
        raise HTTPException(429, "Too many attempts. Please wait a few minutes and try again.")
    hits.append(now)
    _hits[key] = hits


def clear_throttle(key):
    _hits.pop(key, None)


# ---------- sessions ----------
def set_session(response, user_id):
    exp = datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS)
    token = jwt.encode({"sub": str(user_id), "exp": exp}, SECRET, algorithm="HS256")
    response.set_cookie(COOKIE, token, httponly=True, samesite="lax", secure=COOKIE_SECURE, max_age=SESSION_HOURS * 3600, path="/")


def current_user(request: Request):
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Not logged in.")
    try:
        user_id = int(jwt.decode(token, SECRET, algorithms=["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Session expired. Please log in again.")
    with db() as conn, conn.cursor() as cur:
        cur.execute("""SELECT u.user_id, u.mine_id, u.email, u.full_name, u.role, m.name AS mine_name
                       FROM app.users u JOIN app.mines m USING (mine_id) WHERE u.user_id = %s""", (user_id,))
        user = cur.fetchone()
    if not user:
        raise HTTPException(401, "Account no longer exists.")
    return user


def require_admin(user=Depends(current_user)):
    if user["role"] != "admin":
        raise HTTPException(403, "Only admins can do this.")
    return user


def public(user):
    return {"user_id": user["user_id"], "email": user["email"], "full_name": user["full_name"],
            "role": user["role"], "mine_name": user["mine_name"]}


def validated(fn):
    try:
        fn()
    except ValueError as e:
        raise HTTPException(422, str(e))


# ---------- request bodies ----------
class SignupIn(BaseModel):
    mine_name: str = Field(max_length=200)
    full_name: str = Field(max_length=200)
    email: str = Field(max_length=300)
    password: str = Field(max_length=300)


class LoginIn(BaseModel):
    email: str = Field(max_length=300)
    password: str = Field(max_length=300)


class NewUserIn(BaseModel):
    full_name: str = Field(max_length=200)
    email: str = Field(max_length=300)
    password: str = Field(max_length=300)
    role: str = "staff"


# ---------- endpoints ----------
@app.post("/api/signup")
def signup(body: SignupIn, request: Request, response: Response):
    throttle("signup:" + request.client.host, 10, 3600)
    email = body.email.strip().lower()
    validated(lambda: (check_name("Mine name", body.mine_name), check_name("Your name", body.full_name),
                       check_email(email), check_password(body.password)))
    try:
        with db() as conn, conn.cursor() as cur:
            cur.execute("SELECT 1 FROM app.users WHERE lower(email) = %s", (email,))
            if cur.fetchone():
                raise HTTPException(409, "An account with that email already exists.")
            slug = slugify(body.mine_name) + "-" + secrets.token_hex(3)
            cur.execute("INSERT INTO app.mines (name, slug) VALUES (%s, %s) RETURNING mine_id", (body.mine_name.strip(), slug))
            mine_id = cur.fetchone()["mine_id"]
            cur.execute("""INSERT INTO app.users (mine_id, email, full_name, password_hash, role)
                           VALUES (%s, %s, %s, %s, 'admin') RETURNING user_id""",
                        (mine_id, email, body.full_name.strip(), hash_password(body.password)))
            user_id = cur.fetchone()["user_id"]
            conn.commit()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "An account with that email already exists.")
    set_session(response, user_id)
    return {"ok": True}


@app.post("/api/login")
def login(body: LoginIn, request: Request, response: Response):
    email = body.email.strip().lower()
    key_e, key_ip = "login:" + email, "loginip:" + request.client.host
    throttle(key_e, 5, 900)
    throttle(key_ip, 30, 900)
    with db() as conn, conn.cursor() as cur:
        cur.execute("SELECT user_id, password_hash FROM app.users WHERE lower(email) = %s", (email,))
        row = cur.fetchone()
    ok = verify_password(body.password, row["password_hash"] if row else DUMMY_HASH)
    if not row or not ok:
        raise HTTPException(401, "Incorrect email or password.")
    clear_throttle(key_e)
    set_session(response, row["user_id"])
    return {"ok": True}


@app.post("/api/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@app.get("/api/me")
def me(user=Depends(current_user)):
    return public(user)


@app.get("/api/users")
def list_users(user=Depends(require_admin)):
    with db() as conn, conn.cursor() as cur:
        cur.execute("SELECT user_id, full_name, email, role, created_at FROM app.users WHERE mine_id = %s ORDER BY user_id", (user["mine_id"],))
        rows = cur.fetchall()
    return [{"user_id": r["user_id"], "full_name": r["full_name"], "email": r["email"], "role": r["role"],
             "created": r["created_at"].strftime("%Y-%m-%d")} for r in rows]


@app.post("/api/users")
def add_user(body: NewUserIn, user=Depends(require_admin)):
    email = body.email.strip().lower()
    if body.role not in ("staff", "admin"):
        raise HTTPException(422, "Role must be staff or admin.")
    validated(lambda: (check_name("Name", body.full_name), check_email(email), check_password(body.password)))
    try:
        with db() as conn, conn.cursor() as cur:
            cur.execute("""INSERT INTO app.users (mine_id, email, full_name, password_hash, role)
                           VALUES (%s, %s, %s, %s, %s)""",       # mine_id is the ADMIN's mine, never from the request
                        (user["mine_id"], email, body.full_name.strip(), hash_password(body.password), body.role))
            conn.commit()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "An account with that email already exists.")
    return {"ok": True}


@app.delete("/api/users/{user_id}")
def remove_user(user_id: int, user=Depends(require_admin)):
    if user_id == user["user_id"]:
        raise HTTPException(400, "You cannot remove your own account.")
    with db() as conn, conn.cursor() as cur:
        cur.execute("DELETE FROM app.users WHERE user_id = %s AND mine_id = %s", (user_id, user["mine_id"]))
        if cur.rowcount == 0:
            raise HTTPException(404, "User not found.")
        conn.commit()
    return {"ok": True}


_cache = {}


@app.get("/api/dashboard")
def dashboard(user=Depends(current_user)):
    mid = user["mine_id"]
    hit = _cache.get(mid)
    if hit and time.time() - hit[0] < 60:
        return hit[1]
    with db() as conn, conn.cursor() as cur:
        data = dashboard_data.build(cur, mid, user["mine_name"])
    _cache[mid] = (time.time(), data)
    return data


# Serve ONLY the web/ folder (never the project root, which holds .env)
# CHANGED: Now points to the current directory "." so your .html files load.
app.mount("/", StaticFiles(directory=os.path.join(os.path.dirname(os.path.abspath(__file__)), "web"), html=True), name="web")

# ---------- STARTUP COMMAND ----------
if __name__ == "__main__":
    import uvicorn
    print("Starting server... Open http://127.0.0.1:8000 in your browser.")
    uvicorn.run(app, host="127.0.0.1", port=8000)
