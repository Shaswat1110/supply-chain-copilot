"""Users, roles, signed login tokens and a question log. Standard library only.

Roles, lowest to highest:
  viewer   can see the dashboard
  analyst  can also ask questions
  admin    can also manage users and read the question log
"""

import base64
import getpass
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import sys
import time
from pathlib import Path

ROLES = ("viewer", "analyst", "admin")
TOKEN_LIFETIME = 8 * 3600
MIN_PASSWORD = 8
MAX_FAILURES = 5
LOCK_SECONDS = 60


class AuthError(Exception):
    pass


def level(role: str) -> int:
    return ROLES.index(role)


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def check_password(password: str, stored: str) -> bool:
    try:
        _, salt, digest = stored.split("$")
        expected = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1)
    except ValueError:
        return False
    return hmac.compare_digest(expected.hex(), digest)


class Auth:
    def __init__(self, users_db: Path, secret: str | None = None):
        users_db.parent.mkdir(parents=True, exist_ok=True)
        self.path = users_db
        # Without COPILOT_SECRET, logins stop working whenever the server restarts.
        self.secret = (secret or secrets.token_hex(32)).encode()
        self.failures: dict[str, list[float]] = {}
        with self._db() as con:
            con.execute(
                "create table if not exists users (username text primary key,"
                " password_hash text not null, role text not null)"
            )
            con.execute(
                "create table if not exists log (at real, username text, question text,"
                " sql text, error text)"
            )
            # The log keeps who asked and whether it worked, never what was asked.
            con.execute("update log set question = '', sql = '' where question != '' or sql != ''")

    def _db(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path)

    # --- users ---
    def add_user(self, username: str, password: str, role: str) -> None:
        username = username.strip()
        if not 3 <= len(username) <= 40:
            raise ValueError("Username must be 3 to 40 characters")
        if username.lower().startswith("demo-"):
            raise ValueError('Usernames starting with "demo-" are reserved for demo visits')
        if role not in ROLES:
            raise ValueError(f"Role must be one of {', '.join(ROLES)}")
        if len(password) < MIN_PASSWORD:
            raise ValueError(f"Password must be at least {MIN_PASSWORD} characters")
        try:
            with self._db() as con:
                con.execute("insert into users values (?, ?, ?)",
                            (username, hash_password(password), role))
        except sqlite3.IntegrityError:
            raise ValueError("That username is taken") from None

    def delete_user(self, username: str) -> bool:
        with self._db() as con:
            return con.execute("delete from users where username = ?", (username,)).rowcount > 0

    def users(self) -> list[dict]:
        with self._db() as con:
            rows = con.execute("select username, role from users order by username").fetchall()
        return [{"username": u, "role": r} for u, r in rows]

    def count_admins(self) -> int:
        with self._db() as con:
            return con.execute("select count(*) from users where role = 'admin'").fetchone()[0]

    # --- login and tokens ---
    def login(self, username: str, password: str) -> dict:
        now = time.time()
        recent = [t for t in self.failures.get(username, []) if now - t < LOCK_SECONDS]
        if len(recent) >= MAX_FAILURES:
            raise AuthError("Too many failed attempts. Wait a minute and try again.")
        with self._db() as con:
            row = con.execute("select password_hash, role from users where username = ?",
                              (username,)).fetchone()
        # Hash even for unknown users so timing does not reveal which usernames exist.
        stored = row[0] if row else hash_password("x")
        if not (check_password(password, stored) and row):
            self.failures[username] = recent + [now]
            raise AuthError("Wrong username or password")
        self.failures.pop(username, None)
        return {"token": self.make_token(username, row[1]), "username": username, "role": row[1]}

    def make_token(self, username: str, role: str, lifetime: int = TOKEN_LIFETIME, demo: bool = False) -> str:
        claims = {"u": username, "r": role, "exp": time.time() + lifetime}
        if demo:
            claims["demo"] = True
        payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode()
        return f"{payload}.{self._sign(payload)}"

    def _sign(self, payload: str) -> str:
        return hmac.new(self.secret, payload.encode(), hashlib.sha256).hexdigest()

    def read_token(self, token: str) -> dict:
        try:
            payload, signature = token.split(".")
            if not hmac.compare_digest(self._sign(payload), signature):
                raise AuthError("Invalid token")
            data = json.loads(base64.urlsafe_b64decode(payload))
        except (ValueError, json.JSONDecodeError):
            raise AuthError("Invalid token") from None
        if data["exp"] < time.time():
            raise AuthError("Session expired, please log in again")
        if data.get("demo"):
            # A public demo visit has no account. It is always an analyst, never anything higher.
            return {"username": data["u"], "role": "analyst"}
        # Check the user still exists, and use the stored role, so changes apply at once.
        with self._db() as con:
            row = con.execute("select role from users where username = ?", (data["u"],)).fetchone()
        if not row:
            raise AuthError("Account no longer exists")
        return {"username": data["u"], "role": row[0]}

    # --- question log ---
    def log_question(self, username: str, ok: bool) -> None:
        """Record that a question was asked. The question and the SQL stay in the user's browser."""
        with self._db() as con:
            con.execute("insert into log values (?, ?, '', '', ?)",
                        (time.time(), username, None if ok else "failed"))

    def recent_log(self, limit: int = 50) -> list[dict]:
        with self._db() as con:
            rows = con.execute("select at, username, error from log order by at desc limit ?",
                               (limit,)).fetchall()
        return [{"at": a, "username": u, "ok": e is None} for a, u, e in rows]


def main() -> None:
    """python -m copilot.auth add <username> <role>   (asks for the password)"""
    if len(sys.argv) != 4 or sys.argv[1] != "add":
        sys.exit(main.__doc__)
    users_db = Path(os.environ.get("COPILOT_USERS", "data/users.db"))
    password = getpass.getpass("Password: ")
    try:
        Auth(users_db).add_user(sys.argv[2], password, sys.argv[3])
    except ValueError as error:
        sys.exit(str(error))
    print(f"Added {sys.argv[2]} as {sys.argv[3]}")


if __name__ == "__main__":
    main()
