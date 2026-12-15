"""Web API. The React page is built into the static folder."""

import json
import os
import secrets
import time
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from copilot import dashboard
from copilot.agent import LLM, LLMError, ask, chat_llm
from copilot.auth import ROLES, Auth, AuthError, level

STATIC = Path(__file__).parent / "static"
NOT_BUILT = (
    "<h1>Frontend not built</h1><p>Run <code>npm install &amp;&amp; npm run build</code> "
    "in the <code>web</code> folder, then reload.</p>"
)


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=500)


class Login(BaseModel):
    username: str = Field(max_length=40)
    password: str = Field(max_length=200)


class NewUser(BaseModel):
    username: str = Field(max_length=40)
    password: str = Field(max_length=200)
    role: str



def seed_demo_users(auth: Auth, path: str | None) -> list[str]:
    """Create the public demo logins listed in a JSON file, if they do not exist yet.

    A free host wipes its disk on every restart, so accounts added in the Admin tab disappear. This brings the
    demo accounts back. Only viewer and analyst are allowed here: an admin login must never be a public one.
    """
    if not path or not Path(path).is_file():
        return []
    made = []
    for entry in json.loads(Path(path).read_text(encoding="utf-8")):
        name, password, role = entry.get("username", ""), entry.get("password", ""), entry.get("role", "")
        if role not in ("viewer", "analyst") or any(u["username"] == name for u in auth.users()):
            continue
        try:
            auth.add_user(name, password, role)
            made.append(name)
        except ValueError:
            continue
    return made



def demo_enabled(path: str | None) -> bool:
    """True when this server ships a demo accounts file, so the login page can offer the demo button."""
    return bool(path) and Path(path).is_file()


class AskLimiter:
    """Caps model use so a public demo cannot drain the free quota: a few questions per person per hour, and a
    daily cap for the whole site. In memory, so it resets when the server restarts. Admins are not limited."""

    def __init__(self, per_hour: int, per_day: int):
        self.per_hour, self.per_day = per_hour, per_day
        self.by_user: dict[str, list[float]] = {}
        self.all: list[float] = []

    def check(self, who: str) -> None:
        now = time.time()
        self.all = [t for t in self.all if now - t < 86400]
        mine = [t for t in self.by_user.get(who, []) if now - t < 3600]
        if len(self.all) >= self.per_day:
            raise HTTPException(429, "The demo has reached its daily question limit. The dashboard still works; "
                                     "try Ask again tomorrow.")
        if len(mine) >= self.per_hour:
            wait = max(1, int((mine[0] + 3600 - now) / 60) + 1)
            raise HTTPException(429, f"You have used your {self.per_hour} questions for this hour. "
                                     f"Try again in about {wait} minutes.")
        self.by_user[who] = mine + [now]
        self.all.append(now)


def create_app(
    db_path: Path | None = None,
    llm: LLM = chat_llm,
    auth: Auth | None = None,
) -> FastAPI:
    db_path = db_path or Path(os.environ.get("COPILOT_DB", "data/olist.duckdb"))
    auth = auth or Auth(Path(os.environ.get("COPILOT_USERS", "data/users.db")),
                        os.environ.get("COPILOT_SECRET"))
    admin_name, admin_password = os.environ.get("COPILOT_ADMIN_USER"), os.environ.get("COPILOT_ADMIN_PASSWORD")
    if admin_name and admin_password and not auth.users():
        auth.add_user(admin_name, admin_password, "admin")
    demo_path = os.environ.get("COPILOT_DEMO_USERS")
    seed_demo_users(auth, demo_path)
    demo_on = demo_enabled(demo_path)
    limiter = AskLimiter(int(os.environ.get("COPILOT_ASK_PER_HOUR", "10")),
                         int(os.environ.get("COPILOT_ASK_PER_DAY", "200")))

    app = FastAPI(title="Supply Chain Analytics Copilot")
    dashboard_cache: dict[float, dict] = {}

    def user_with(role: str):
        def dependency(authorization: str = Header(default="")) -> dict:
            if not authorization.startswith("Bearer "):
                raise HTTPException(401, "Log in first")
            try:
                user = auth.read_token(authorization.removeprefix("Bearer "))
            except AuthError as error:
                raise HTTPException(401, str(error)) from error
            if level(user["role"]) < level(role):
                raise HTTPException(403, f"This needs the {role} role")
            return user
        return dependency

    def need_database() -> None:
        if not db_path.is_file():
            raise HTTPException(503, f"Database not built: {db_path}")

    @app.get("/")
    def page():
        index = STATIC / "index.html"
        return FileResponse(index) if index.is_file() else HTMLResponse(NOT_BUILT)

    @app.get("/api/health")
    def health():
        return {"status": "ok", "database": db_path.is_file(), "demo": demo_on}

    @app.post("/api/demo-login")
    def demo_login():
        """A visitor session for the public demo: dashboard and Ask, never user management. Each click gets its
        own name, so the per-person question limit applies to that visit."""
        if not demo_on:
            raise HTTPException(404, "No demo on this server")
        name = f"demo-{secrets.token_hex(3)}"
        return {"token": auth.make_token(name, "analyst", lifetime=2 * 3600, demo=True), "username": name, "role": "analyst"}

    @app.post("/api/login")
    def login(body: Login):
        try:
            return auth.login(body.username, body.password)
        except AuthError as error:
            raise HTTPException(401, str(error)) from error

    @app.get("/api/me")
    def me(user: dict = Depends(user_with("viewer"))):
        return user

    @app.get("/api/dashboard")
    def get_dashboard(user: dict = Depends(user_with("viewer"))):
        need_database()
        stamp = db_path.stat().st_mtime
        if stamp not in dashboard_cache:
            dashboard_cache.clear()
            dashboard_cache[stamp] = dashboard.build(db_path)
        return dashboard_cache[stamp]

    @app.post("/api/ask")
    def answer(body: Question, user: dict = Depends(user_with("analyst"))):
        need_database()
        if user["role"] != "admin":
            limiter.check(user["username"])
        try:
            result = ask(body.question, db_path, llm)
        except LLMError as error:
            auth.log_question(user["username"], ok=False)
            raise HTTPException(502, str(error)) from error
        auth.log_question(user["username"], ok=not result.get("error"))
        result["model"] = os.environ.get("LLM_MODEL")  # shown so users can see which model wrote the SQL
        return result

    @app.get("/api/users")
    def list_users(user: dict = Depends(user_with("admin"))):
        return {"users": auth.users(), "roles": list(ROLES)}

    @app.post("/api/users", status_code=201)
    def add_user(body: NewUser, user: dict = Depends(user_with("admin"))):
        try:
            auth.add_user(body.username, body.password, body.role)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        return {"username": body.username.strip(), "role": body.role}

    @app.delete("/api/users/{username}")
    def remove_user(username: str, user: dict = Depends(user_with("admin"))):
        if username == user["username"]:
            raise HTTPException(422, "You cannot delete your own account")
        if not auth.delete_user(username):
            raise HTTPException(404, "No such user")
        return {"deleted": username}

    @app.get("/api/log")
    def question_log(user: dict = Depends(user_with("admin"))):
        return {"entries": auth.recent_log()}

    if (STATIC / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=STATIC / "assets"), name="assets")
    return app


def __getattr__(name: str):
    """Build `copilot.api:app` for uvicorn only when it is asked for, not on import."""
    if name == "app":
        return create_app()
    raise AttributeError(name)
