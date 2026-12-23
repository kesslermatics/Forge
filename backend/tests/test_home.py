"""Everything for Home in one answer (/api/home) on SQLite: complete for a new account, the routine that is due, and a
broken part leaves only its own card out.

    cd backend && venv/bin/python tests/test_home.py
"""
from __future__ import annotations

import os
import sys
import tempfile
from datetime import date, datetime, timezone
from unittest.mock import patch

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app import models as M  # noqa: E402
from app.database import Base, get_db  # noqa: E402
from app.dependencies import get_current_user  # noqa: E402

PARTS = {"me", "preferences", "training", "active", "facts", "weights", "clothing", "day", "inbox", "consistency", "recap", "ranks",
         "note", "latest_photo", "ragnarok"}


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def _client():
    from fastapi import FastAPI
    from fastapi.middleware.gzip import GZipMiddleware
    from fastapi.testclient import TestClient

    from app.routes import home

    engine = create_engine(f"sqlite:///{tempfile.mkdtemp(prefix='home-')}/home.db")
    Base.metadata.create_all(engine, tables=[t for name, t in Base.metadata.tables.items() if name != "api_keys"])
    db = sessionmaker(bind=engine, autoflush=False, autocommit=False)()
    user, other = M.User(username="a", hashed_password="x", first_name="Ada"), M.User(username="b", hashed_password="x", first_name="Ben")
    db.add_all([user, other])
    db.commit()
    app = FastAPI()
    app.include_router(home.router)
    app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: user
    return TestClient(app), db, user, other


def _program(db, owner, *, mode="rotation", cursor=1):
    program = M.ForgeTrainingProgram(user_id=owner.id, name="Plan", mode=mode, is_active=True, rotation_cursor=cursor)
    db.add(program)
    db.flush()
    plans = []
    for position, name in enumerate(("Push", "Pull", "Beine")):
        plan = M.ForgeTrainingPlan(user_id=owner.id, name=name, plan_type="workout", position=position)
        db.add(plan)
        db.flush()
        # Pull hangs in the program twice: it is offered once.
        db.add(M.ForgeProgramRoutine(program_id=program.id, plan_id=plan.id, position=position, weekdays=list(range(7)) if name == "Beine" else []))
        plans.append(plan)
    db.add(M.ForgeProgramRoutine(program_id=program.id, plan_id=plans[1].id, position=3, weekdays=[]))
    db.commit()
    return plans


def test_new_account():
    client, *_ = _client()
    data = client.get("/api/home").json()
    check(set(data) == PARTS | {"date", "failed"}, f"alle Teile kommen mit: {set(data) ^ (PARTS | {'date', 'failed'})}")
    check(data["failed"] == [], f"nichts fällt aus: {data['failed']}")
    check(data["me"]["first_name"] == "Ada" and "hashed_password" not in data["me"], "das eigene Konto ohne Geheimes")
    check(data["training"] == {"mode": None, "program_id": None, "routine_id": None, "plans": []}, "ohne Programm steht kein Training an")
    check(data["active"] is None and data["recap"] is None and data["latest_photo"] is None, "nichts läuft, nichts wartet")
    check(data["ragnarok"] is False, "ohne Zugang kein Platz für das Wesen")
    check(data["clothing"] is not None and data["weights"] is not None, "Waage und Kleidung kommen mit")


def test_due_routine():
    client, db, user, other = _client()
    push, pull, legs = _program(db, user)
    _program(db, other, cursor=0)
    training = client.get("/api/home").json()["training"]
    check(training["mode"] == "rotation" and training["routine_id"] == str(pull.id), "die Rotation steht auf Pull")
    check([plan["name"] for plan in training["plans"]] == ["Push", "Pull", "Beine"], "jede Routine einmal, nur die eigenen")
    check(all(plan["exercise_count"] == 0 for plan in training["plans"]), "leere Tage zählen null Übungen")
    program = db.query(M.ForgeTrainingProgram).filter_by(user_id=user.id).one()
    program.mode = "weekly"
    db.commit()
    check(client.get("/api/home").json()["training"]["routine_id"] == str(legs.id), "im Wochenplan zählt der Wochentag")


def test_photo_note_and_weight():
    client, db, user, other = _client()
    db.add(M.WeightEntry(user_id=other.id, date=date.today(), weight_kg=99, measured_at=datetime.now(timezone.utc)) if hasattr(M.WeightEntry, "measured_at")
           else M.WeightEntry(user_id=other.id, date=date.today(), weight_kg=99))
    db.commit()
    data = client.get("/api/home").json()
    check(data["weights"]["latest"] is None, "das Gewicht anderer bleibt bei ihnen")


def test_one_part_breaks():
    client, *_ = _client()
    from app.routes import home
    with patch.object(home.ranks, "get_ranks", side_effect=RuntimeError("kaputt")):
        answer = client.get("/api/home")
    data = answer.json()
    check(answer.status_code == 200 and data["failed"] == ["ranks"] and data["ranks"] is None, "nur die Ränge fehlen")
    check(data["note"] is not None and data["day"] is not None, "was danach kommt, ist trotzdem da")


def test_compressed():
    client, *_ = _client()
    answer = client.get("/api/home", headers={"Accept-Encoding": "gzip"})
    check(answer.headers.get("content-encoding") == "gzip", "die Antwort kommt komprimiert")


def test_plan_picture_is_kept_by_version():
    client, db, user, _ = _client()
    push, pull, _legs = _program(db, user)
    push.image_storage_key, push.image_sha256, push.image_width, push.image_height = "x/push.webp", "a" * 64, 1200, 800
    db.commit()
    from app.routes import forge
    client.app.include_router(forge.router)
    plans = {plan["name"]: plan for plan in client.get("/api/home").json()["training"]["plans"]}
    check(plans["Push"]["has_image"] and plans["Push"]["image_version"] == "a" * 12 and plans["Push"]["image_ratio"] == 1.5, "Home kennt Version und Form des Bildes")
    check(not plans["Pull"]["has_image"] and plans["Pull"]["image_version"] is None, "ohne Bild keine Version")
    with patch.object(forge, "read_progress_photo", return_value=b"bild"):
        current = client.get(f"/api/forge/plans/{push.id}/image?v={'a' * 12}")
        stale = client.get(f"/api/forge/plans/{push.id}/image?v={'b' * 12}")
        plain = client.get(f"/api/forge/plans/{push.id}/image")
    check(current.content == b"bild" and "immutable" in current.headers["cache-control"] and "private" in current.headers["cache-control"], "die richtige Version darf bleiben")
    check("no-store" in stale.headers["cache-control"] and "no-store" in plain.headers["cache-control"], "alles andere wird nicht gemerkt")


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_") and callable(test):
            test()
            print("ok", name)
