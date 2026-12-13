"""New accounts wait for approval: registering works, logging in waits until an admin (ADMIN_USERS) approves or
deletes the account; an admin who registers is approved at once.

    cd backend && venv/bin/python -m pytest tests/test_user_approval.py
"""
from __future__ import annotations

import os
import sys
import tempfile

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine, event  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import User  # noqa: E402


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def test_new_accounts_wait_for_an_admin():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.routes import admin, auth, user

    folder = tempfile.mkdtemp(prefix="approval-")
    engine = create_engine(f"sqlite:///{folder}/a.db")

    @event.listens_for(engine, "connect")
    def _btrim(connection, _record):                 # api_keys checks names with Postgres' btrim
        connection.create_function("btrim", 1, lambda value: value.strip() if isinstance(value, str) else value)

    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    app = FastAPI()
    for router in (auth.router, user.router, admin.router):
        app.include_router(router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    client = TestClient(app)
    settings.admin_users = "chef@example.org"
    try:
        def login(name):
            return client.post("/auth/login", json={"username": name, "password": "geheim1234"})

        boss = client.post("/auth/register", json={"username": "chef@example.org", "password": "geheim1234"})
        check(boss.status_code == 201, boss.text)
        token = login("chef@example.org").json()["access_token"]
        head = {"Authorization": f"Bearer {token}"}
        check(client.get("/user/me", headers=head).json()["is_admin"] is True, "the admin is approved at once")

        new = client.post("/auth/register", json={"username": "neu", "password": "geheim1234"})
        check(new.status_code == 201 and "freigeschaltet" in new.json()["message"], new.text)
        waiting = login("neu")
        check(waiting.status_code == 403 and "wartet auf Freischaltung" in waiting.json()["detail"], waiting.text)
        pending = client.get("/api/admin/pending-users", headers=head).json()
        check([p["username"] for p in pending] == ["neu"], pending)

        client.post("/auth/register", json={"username": "bot", "password": "geheim1234"})
        bot_id = next(p["id"] for p in client.get("/api/admin/pending-users", headers=head).json() if p["username"] == "bot")
        check(client.delete(f"/api/admin/users/{bot_id}", headers=head).status_code == 204, "a waiting account can go")

        neu_id = next(p["id"] for p in client.get("/api/admin/pending-users", headers=head).json() if p["username"] == "neu")
        check(client.post(f"/api/admin/users/{neu_id}/approve", headers=head).status_code == 200, "approve")
        friend = login("neu")
        check(friend.status_code == 200, friend.text)
        friend_head = {"Authorization": f"Bearer {friend.json()['access_token']}"}
        check(client.get("/user/me", headers=friend_head).json()["is_admin"] is False, "not an admin")
        check(client.get("/api/admin/pending-users", headers=friend_head).status_code == 403, "only admins see waiting accounts")
        check(client.delete(f"/api/admin/users/{neu_id}", headers=head).status_code == 404, "approved accounts cannot be deleted here")

        db = Session()
        check({u.username for u in db.query(User).all()} == {"chef@example.org", "neu"}, "the bot is gone")
        lapsed = db.query(User).filter(User.username == "neu").one()
        lapsed.approved = False
        db.commit()
        check(client.get("/user/me", headers=friend_head).status_code == 403, "a token stops working while the account waits")
    finally:
        settings.admin_users = ""
