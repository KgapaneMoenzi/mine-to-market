"""Password hashing (scrypt from the Python standard library) and input checks."""
import base64
import hashlib
import hmac
import os
import re

N, R, P = 2 ** 14, 8, 1


def hash_password(password):
    salt = os.urandom(16)
    h = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=N, r=R, p=P, dklen=32)
    return "scrypt$" + base64.b64encode(salt).decode() + "$" + base64.b64encode(h).decode()


def verify_password(password, stored):
    try:
        scheme, salt_b64, hash_b64 = stored.split("$")
        if scheme != "scrypt":
            return False
        salt, expected = base64.b64decode(salt_b64), base64.b64decode(hash_b64)
        actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=N, r=R, p=P, dklen=32)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


# Used so a login for an unknown email takes the same time as a wrong password.
DUMMY_HASH = hash_password("not-a-real-password")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def check_email(email):
    if len(email) > 254 or not EMAIL_RE.match(email):
        raise ValueError("Enter a valid email address.")


def check_password(pw):
    if len(pw) < 10:
        raise ValueError("Password must be at least 10 characters.")
    if len(pw) > 128:
        raise ValueError("Password is too long.")


def check_name(label, value, maxlen=100):
    if not value or not value.strip():
        raise ValueError(label + " is required.")
    if len(value) > maxlen:
        raise ValueError(label + " is too long.")


def slugify(text):
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return (s or "mine")[:40]
