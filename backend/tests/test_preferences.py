"""Home switches (/api/preferences) on SQLite: defaults, a partial update, and that they stay per user.

    cd backend && venv/bin/python tests/test_preferences.py
"""
from __future__ import annotations

import os
import sys
import tempfile

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.database import Base  # noqa: E402
from app.models import User  # noqa: E402


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def test_preferences_through_the_api():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies import get_current_user
    from app.routes import preferences

    folder = tempfile.mkdtemp(prefix="prefs-")
    engine = create_engine(f"sqlite:///{folder}/prefs.db")
    Base.metadata.create_all(engine, tables=[t for name, t in Base.metadata.tables.items() if name != "api_keys"])
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    db = Session()
    first, second = User(username="a", hashed_password="x", first_name="Ada"), User(username="b", hashed_password="x", first_name="Ben")
    db.add_all([first, second])
    db.commit()
    current = {"user": first}

    app = FastAPI()
    app.include_router(preferences.router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: Session().get(User, current["user"].id)
    client = TestClient(app)

    defaults = client.get("/api/preferences").json()
    check(defaults == {"photo_card_due_first": True, "weigh_in_first_morning": True, "ragnarok_enabled": True,
                      "ranks_enabled": True, "strength_sex": "m"}, defaults)
    changed = client.patch("/api/preferences", json={"photo_card_due_first": False}).json()
    check(changed == {"photo_card_due_first": False, "weigh_in_first_morning": True, "ragnarok_enabled": True,
                     "ranks_enabled": True, "strength_sex": "m"}, changed)
    check(client.get("/api/preferences").json() == changed, "the change is stored")
    women = client.patch("/api/preferences", json={"strength_sex": "w"}).json()
    check(women["strength_sex"] == "w" and client.patch("/api/preferences", json={"strength_sex": "x"}).status_code == 422, women)
    off = client.patch("/api/preferences", json={"ragnarok_enabled": False}).json()
    check(off["ragnarok_enabled"] is False and off["photo_card_due_first"] is False, off)
    current["user"] = second
    check(client.get("/api/preferences").json() == defaults, "another user keeps the defaults")
    db.close()


if __name__ == "__main__":
    failures = 0
    for name, fn in [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]:
        try:
            fn()
            print(f"ok    {name}")
        except Exception as error:  # noqa: BLE001
            import traceback
            traceback.print_exc()
            failures += 1
            print(f"FAIL  {name}: {error!r}")
    sys.exit(1 if failures else 0)
