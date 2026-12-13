"""Machine profiles are shared by all Forge users: everyone sees and edits the same machines, but each user only links
and sees their own exercises; nobody creates the same machine twice, and deleting only unlinks while others use it.

    cd backend && venv/bin/python -m pytest tests/test_shared_machine_profiles.py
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
from app.models import ForgeExercise, ForgeMachineProfile, User  # noqa: E402


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def test_profiles_are_shared_between_users():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies import get_current_user
    from app.routes import forge

    folder = tempfile.mkdtemp(prefix="profiles-")
    engine = create_engine(f"sqlite:///{folder}/p.db")
    Base.metadata.create_all(engine, tables=[t for name, t in Base.metadata.tables.items() if name != "api_keys"])
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    db = Session()
    robert, matti = User(username="r", hashed_password="x", first_name="Robert"), User(username="m", hashed_password="x", first_name="Matti")
    db.add_all([robert, matti])
    db.flush()
    pushdown = ForgeExercise(user_id=robert.id, name="Cable Tricep Pushdown", equipment="cable", primary_muscle_group="Triceps", secondary_muscle_groups=[])
    trizeps = ForgeExercise(user_id=matti.id, name="Trizeps Pushdown", equipment="cable", primary_muscle_group="Triceps", secondary_muscle_groups=[])
    db.add_all([pushdown, trizeps])
    db.commit()
    current = {"user": robert}

    app = FastAPI()
    app.include_router(forge.router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: Session().get(User, current["user"].id)
    client = TestClient(app)

    body = {"name": "Kabelzug Life Fitness", "model": "Life Fitness Dual Adjustable Pulley", "loading_system": "selectorized",
            "load_basis": "displayed_total", "available_weights_kg": [5, 10, 15], "exercise_ids": [str(pushdown.id)]}
    created = client.post("/api/forge/machine-profiles", json=body)
    check(created.status_code == 201, created.text)
    profile_id = created.json()["id"]

    current["user"] = matti                                   # Matti sees the same machine, without Robert's exercises
    shown = client.get("/api/forge/machine-profiles").json()
    check([p["id"] for p in shown] == [profile_id] and shown[0]["exercise_ids"] == [], shown)
    again = client.post("/api/forge/machine-profiles", json={**body, "name": "kabelzug  life fitness ", "exercise_ids": []})
    check(again.status_code == 409 and "gibt es schon" in again.json()["detail"], again.text)
    other = client.post("/api/forge/machine-profiles", json={**body, "name": "Beinpresse Life Fitness", "exercise_ids": []})
    check(other.status_code == 201, "the same brand is not the same machine")
    client.delete(f"/api/forge/machine-profiles/{other.json()['id']}")

    linked = client.put(f"/api/forge/machine-profiles/{profile_id}", json={**body, "available_weights_kg": [5, 10, 15, 20], "exercise_ids": [str(trizeps.id)]})
    check(linked.status_code == 200 and linked.json()["exercise_ids"] == [str(trizeps.id)], linked.text)
    db.expire_all()
    row = db.get(ForgeMachineProfile, forge.UUID(profile_id))
    check({e.id for e in row.exercises} == {pushdown.id, trizeps.id}, "Robert's link stays when Matti links his own")
    check(row.available_weights_kg == [5, 10, 15, 20], "a correction of the weights is there for both")
    foreign = client.put(f"/api/forge/machine-profiles/{profile_id}", json={**body, "exercise_ids": [str(pushdown.id)]})
    check(foreign.status_code >= 400, "Matti cannot link Robert's exercise")

    current["user"] = robert
    mine = client.get(f"/api/forge/machine-profiles/{profile_id}").json()
    check(mine["exercise_ids"] == [str(pushdown.id)], mine)
    gone = client.delete(f"/api/forge/machine-profiles/{profile_id}")
    check(gone.status_code == 204, gone.text)
    db.expire_all()
    row = db.get(ForgeMachineProfile, forge.UUID(profile_id))
    check(row is not None and not row.is_archived and [e.id for e in row.exercises] == [trizeps.id], "Matti still trains on it")

    current["user"] = matti
    check(client.delete(f"/api/forge/machine-profiles/{profile_id}").status_code == 204, "the last one removes it")
    db.expire_all()
    check(db.get(ForgeMachineProfile, forge.UUID(profile_id)) is None, "deleted without history")
