
import pytest
from fastapi.testclient import TestClient
from test_agent import db, fake_llm  # noqa: F401  (db is a fixture)

from copilot.api import create_app
from copilot.auth import Auth, AuthError


@pytest.fixture
def auth(tmp_path):
    a = Auth(tmp_path / "users.db", secret="test-secret")
    a.add_user("alice", "alice-password", "admin")
    a.add_user("bob", "bob-password", "analyst")
    a.add_user("vera", "vera-password", "viewer")
    return a


def client_for(db, auth, *sqls):
    return TestClient(create_app(db, fake_llm(*sqls), auth))


def header(client, username, password):
    token = client.post("/api/login", json={"username": username, "password": password}).json()["token"]
    return {"Authorization": f"Bearer {token}"}


def test_password_rules(auth):
    with pytest.raises(ValueError, match="at least"):
        auth.add_user("carol", "short", "viewer")
    with pytest.raises(ValueError, match="taken"):
        auth.add_user("alice", "another-password", "viewer")
    with pytest.raises(ValueError, match="Role"):
        auth.add_user("carol", "carol-password", "boss")


def test_passwords_are_not_stored_in_plain_text(auth):
    import sqlite3
    stored = sqlite3.connect(auth.path).execute("select password_hash from users").fetchall()
    assert all("password" not in row[0] for row in stored)


def test_bad_login_and_lockout(auth):
    with pytest.raises(AuthError, match="Wrong"):
        auth.login("alice", "nope")
    with pytest.raises(AuthError, match="Wrong"):
        auth.login("nobody", "nope")
    for _ in range(4):
        with pytest.raises(AuthError):
            auth.login("alice", "nope")
    with pytest.raises(AuthError, match="Too many"):
        auth.login("alice", "alice-password")


def test_tokens_cannot_be_forged_or_reused_after_expiry(auth):
    token = auth.make_token("alice", "admin")
    payload, signature = token.split(".")
    with pytest.raises(AuthError):
        auth.read_token(f"{payload}.{'0' * len(signature)}")
    with pytest.raises(AuthError):
        auth.read_token("garbage")
    with pytest.raises(AuthError, match="expired"):
        auth.read_token(auth.make_token("alice", "admin", lifetime=-1))
    other = Auth(auth.path, secret="different-secret")
    with pytest.raises(AuthError):
        other.read_token(token)


def test_protected_routes_need_login(db, auth):
    client = client_for(db, auth)
    assert client.get("/api/dashboard").status_code == 401
    assert client.post("/api/ask", json={"question": "how many orders"}).status_code == 401
    assert client.get("/api/me", headers={"Authorization": "Bearer junk"}).status_code == 401


def test_roles_limit_what_each_user_can_do(db, auth):
    client = client_for(db, auth, "select 1")
    viewer, analyst, admin = (header(client, "vera", "vera-password"),
                              header(client, "bob", "bob-password"),
                              header(client, "alice", "alice-password"))
    assert client.get("/api/dashboard", headers=viewer).status_code == 200
    assert client.post("/api/ask", json={"question": "how many orders"}, headers=viewer).status_code == 403
    assert client.get("/api/users", headers=analyst).status_code == 403
    assert client.get("/api/log", headers=analyst).status_code == 403
    assert client.get("/api/users", headers=admin).status_code == 200


def test_ask_is_logged_for_admins(db, auth):
    client = client_for(db, auth, "select count(*) as n from orders")
    analyst = header(client, "bob", "bob-password")
    body = client.post("/api/ask", json={"question": "how many orders"}, headers=analyst).json()
    assert body["columns"] == ["n"] and body["rows"] == [[500]]
    assert client.post("/api/ask", json={"question": ""}, headers=analyst).status_code == 422
    entries = client.get("/api/log", headers=header(client, "alice", "alice-password")).json()["entries"]
    assert entries == [{"at": entries[0]["at"], "username": "bob", "ok": True}]   # no question text is stored


def test_dashboard_numbers(db, auth):
    client = client_for(db, auth)
    data = client.get("/api/dashboard", headers=header(client, "vera", "vera-password")).json()
    assert data["kpis"]["orders"] == 500
    assert 0 <= data["kpis"]["late_delivery_rate"] <= 1
    assert sum(r["reviews"] for r in data["review_scores"]) == 500
    assert data["monthly_revenue"] and data["top_categories"]


def test_admin_manages_users(db, auth):
    client = client_for(db, auth)
    admin = header(client, "alice", "alice-password")
    assert client.post("/api/users", json={"username": "dave", "password": "dave-password",
                                           "role": "viewer"}, headers=admin).status_code == 201
    assert client.post("/api/users", json={"username": "dave", "password": "dave-password",
                                           "role": "viewer"}, headers=admin).status_code == 422
    assert client.delete("/api/users/alice", headers=admin).status_code == 422
    assert client.delete("/api/users/dave", headers=admin).status_code == 200
    assert client.delete("/api/users/dave", headers=admin).status_code == 404


def test_deleted_user_loses_access_at_once(db, auth):
    client = client_for(db, auth)
    viewer = header(client, "vera", "vera-password")
    auth.delete_user("vera")
    assert client.get("/api/dashboard", headers=viewer).status_code == 401


def test_first_admin_comes_from_environment(db, tmp_path, monkeypatch):
    monkeypatch.setenv("COPILOT_ADMIN_USER", "root")
    monkeypatch.setenv("COPILOT_ADMIN_PASSWORD", "root-password")
    client = TestClient(create_app(db, fake_llm(), Auth(tmp_path / "fresh.db", "s")))
    assert client.post("/api/login", json={"username": "root", "password": "root-password"}).json()["role"] == "admin"


def test_page_explains_when_frontend_is_missing(db, auth):
    assert client_for(db, auth).get("/").status_code == 200


def test_missing_database_is_reported(tmp_path, auth):
    client = TestClient(create_app(tmp_path / "none.duckdb", fake_llm(), auth))
    assert client.get("/api/dashboard", headers=header(client, "vera", "vera-password")).status_code == 503




def test_health_needs_no_login(db, auth, monkeypatch):
    monkeypatch.delenv("COPILOT_DEMO_USERS", raising=False)
    body = client_for(db, auth).get("/api/health").json()
    assert body == {"status": "ok", "database": True, "demo": False}


def test_env_file_fills_missing_variables_only(tmp_path, monkeypatch):
    from copilot import load_env
    env = tmp_path / ".env"
    env.write_text('# comment\nTEST_A=from-file\nTEST_B="quoted"\nTEST_C=from-file\n', encoding="utf-8")
    monkeypatch.delenv("TEST_A", raising=False)
    monkeypatch.delenv("TEST_B", raising=False)
    monkeypatch.setenv("TEST_C", "from-shell")
    load_env(env)
    import os
    assert (os.environ["TEST_A"], os.environ["TEST_B"], os.environ["TEST_C"]) == ("from-file", "quoted", "from-shell")
    monkeypatch.delenv("TEST_A")
    monkeypatch.delenv("TEST_B")


def test_demo_users_are_seeded_without_overwriting_or_admins(tmp_path, auth):
    import json
    from copilot.api import seed_demo_users

    path = tmp_path / "demo.json"
    path.write_text(json.dumps([
        {"username": "guest", "password": "guest-pass-1", "role": "viewer"},
        {"username": "bob", "password": "other-password", "role": "viewer"},      # exists: left alone
        {"username": "boss", "password": "boss-password-1", "role": "admin"},     # never allowed
        {"username": "tiny", "password": "short", "role": "viewer"},              # too short: skipped
    ]))
    assert seed_demo_users(auth, str(path)) == ["guest"]
    roles = {u["username"]: u["role"] for u in auth.users()}
    assert roles["guest"] == "viewer" and roles["bob"] == "analyst"
    assert "boss" not in roles and "tiny" not in roles
    assert seed_demo_users(auth, str(path)) == []          # running again changes nothing
    assert seed_demo_users(auth, None) == []
    assert seed_demo_users(auth, str(tmp_path / "missing.json")) == []


def test_shipped_demo_accounts_are_valid(tmp_path):
    from pathlib import Path
    from copilot.api import seed_demo_users

    fresh = Auth(tmp_path / "fresh.db", secret="s")
    made = seed_demo_users(fresh, str(Path(__file__).parent.parent / "deploy" / "demo_users.json"))
    assert sorted(made) == ["user", "viewer"]
    assert fresh.login("user", "user@123")["role"] == "analyst"
    assert fresh.login("viewer", "viewer123")["role"] == "viewer"


def test_demo_login_gives_ask_but_never_admin_and_only_when_configured(tmp_path, db, monkeypatch):
    import json

    demo = tmp_path / "demo.json"
    demo.write_text(json.dumps([{"username": "guest", "password": "guest-pass-1", "role": "viewer"}]))

    monkeypatch.delenv("COPILOT_DEMO_USERS", raising=False)
    off = TestClient(create_app(db, fake_llm(), Auth(tmp_path / "a.db", secret="s")))
    assert off.get("/api/health").json()["demo"] is False
    assert off.post("/api/demo-login").status_code == 404

    monkeypatch.setenv("COPILOT_DEMO_USERS", str(demo))
    on = TestClient(create_app(db, fake_llm("select count(*) as n from orders"), Auth(tmp_path / "b.db", secret="s")))
    assert on.get("/api/health").json()["demo"] is True
    session = on.post("/api/demo-login").json()
    assert session["username"].startswith("demo-") and session["role"] == "analyst"
    headers = {"Authorization": f"Bearer {session['token']}"}
    assert on.get("/api/dashboard", headers=headers).status_code == 200
    assert on.post("/api/ask", json={"question": "how many orders"}, headers=headers).status_code == 200
    assert on.get("/api/users", headers=headers).status_code == 403
    assert on.get("/api/log", headers=headers).status_code == 403


def test_ask_limit_per_person(db, auth, monkeypatch):
    monkeypatch.setenv("COPILOT_ASK_PER_HOUR", "2")
    sql = "select count(*) as n from orders"
    client = client_for(db, auth, sql, sql, sql, sql, sql, sql)
    bob, alice = header(client, "bob", "bob-password"), header(client, "alice", "alice-password")
    ask = lambda h: client.post("/api/ask", json={"question": "how many orders"}, headers=h)
    assert [ask(bob).status_code, ask(bob).status_code] == [200, 200]
    blocked = ask(bob)
    assert blocked.status_code == 429 and "this hour" in blocked.json()["detail"]
    assert [ask(alice).status_code for _ in range(3)] == [200, 200, 200]   # admins are not limited


def test_ask_limit_for_the_whole_site_per_day(db, auth, monkeypatch):
    monkeypatch.setenv("COPILOT_ASK_PER_DAY", "2")
    sql = "select count(*) as n from orders"
    client = client_for(db, auth, sql, sql, sql)
    bob = header(client, "bob", "bob-password")
    ask = lambda: client.post("/api/ask", json={"question": "how many orders"}, headers=bob)
    assert [ask().status_code, ask().status_code] == [200, 200]
    blocked = ask()
    assert blocked.status_code == 429 and "daily" in blocked.json()["detail"]


def test_old_log_rows_are_scrubbed(tmp_path):
    import sqlite3
    path = tmp_path / "old.db"
    a = Auth(path, secret="s")
    with sqlite3.connect(path) as con:
        con.execute("insert into log values (1.0, 'x', 'secret question', 'select 1', null)")
    Auth(path, secret="s")                          # opening again scrubs
    with sqlite3.connect(path) as con:
        assert con.execute("select question, sql from log").fetchall() == [("", "")]


def test_demo_names_are_reserved_and_demo_tokens_cannot_be_forged_upward(tmp_path):
    a = Auth(tmp_path / "r.db", secret="s")
    with pytest.raises(ValueError, match="reserved"):
        a.add_user("demo-abc123", "long-password-1", "viewer")
    forged = a.make_token("demo-x", "admin", demo=True)          # even a demo token claiming admin
    assert a.read_token(forged)["role"] == "analyst"
