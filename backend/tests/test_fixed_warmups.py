"""Fixed warm-ups (profile setting) on SQLite with synthetic data, no network.

Covers: last time's warm-ups per warm-up number (skipped ones fall back to an older session,
other machine profiles never count), applying them to a new session, the AI context and the
validator that keeps the model's warm-up values out, and the session chat prompt.

    cd backend && venv/bin/python tests/test_fixed_warmups.py
"""
from __future__ import annotations

import os
import sys
import tempfile
import uuid
from datetime import datetime, timedelta, timezone

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.database import Base  # noqa: E402
from app.models import ForgeExercise, ForgeSessionExercise, ForgeSessionSet, ForgeWorkoutSession, User  # noqa: E402
from app.routes import forge  # noqa: E402
from app.services import ai_service, forge_session_agent  # noqa: E402

PROFILE = uuid.uuid4()


def setup_db():
    folder = tempfile.mkdtemp(prefix="warmups-")
    engine = create_engine(f"sqlite:///{folder}/w.db")
    tables = [t for name, t in Base.metadata.tables.items() if name != "api_keys"]
    Base.metadata.create_all(engine, tables=tables)
    return sessionmaker(bind=engine, autoflush=False, autocommit=False)()


def check(condition: bool, label: str) -> None:
    if not condition:
        raise AssertionError(label)


def exercise_with_sets(library: ForgeExercise, sets: list[tuple], profile=PROFILE) -> ForgeSessionExercise:
    """sets: (type, target_weight, target_reps, actual_weight, actual_reps, completed)."""
    exercise = ForgeSessionExercise(
        source_exercise_id=library.id, source_machine_profile_id=profile, name=library.name,
        equipment=library.equipment, primary_muscle_group=library.primary_muscle_group, secondary_muscle_groups=[], position=0,
    )
    for position, (set_type, target_weight, target_reps, actual_weight, actual_reps, completed) in enumerate(sets):
        exercise.sets.append(ForgeSessionSet(
            position=position, set_type=set_type, target_weight_kg=target_weight, target_reps=target_reps,
            actual_weight_kg=actual_weight, actual_reps=actual_reps, completed=completed,
        ))
    return exercise


def completed_session(db, user, library, days_ago: int, sets: list[tuple], profile=PROFILE) -> None:
    when = datetime.now(timezone.utc) - timedelta(days=days_ago)
    session = ForgeWorkoutSession(user_id=user.id, name="Push", status="completed", started_at=when, completed_at=when)
    session.exercises.append(exercise_with_sets(library, sets, profile))
    db.add(session)
    db.flush()


def seed():
    db = setup_db()
    user = User(username="friend", hashed_password="x", fixed_warmups=True)
    db.add(user)
    db.flush()
    library = ForgeExercise(user_id=user.id, name="Brustpresse", equipment="machine", primary_muscle_group="Chest", secondary_muscle_groups=[])
    db.add(library)
    db.flush()
    # Older: both warm-ups done.
    completed_session(db, user, library, 10, [
        ("warmup", 30, 8, 30, 10, True), ("warmup", 45, 6, 45, 5, True), ("working", 60, 10, 60, 10, True),
    ])
    # Newest: first warm-up changed by the user, second skipped.
    completed_session(db, user, library, 3, [
        ("warmup", 30, 10, 35, 12, True), ("warmup", 45, 5, None, None, False), ("working", 62.5, 9, 62.5, 9, True),
    ])
    # Another machine profile is a different machine: never used.
    completed_session(db, user, library, 1, [
        ("warmup", 80, 8, 80, 8, True), ("warmup", 90, 6, 90, 6, True), ("working", 100, 8, 100, 8, True),
    ], profile=uuid.uuid4())
    active = ForgeWorkoutSession(user_id=user.id, name="Push", status="active", started_at=datetime.now(timezone.utc))
    active.exercises.append(exercise_with_sets(library, [
        ("warmup", 40, 8, None, None, False), ("warmup", 50, 6, None, None, False), ("warmup", 55, 6, None, None, False),
        ("working", 65, 8, None, None, False),
    ]))
    db.add(active)
    db.commit()
    return db, user, active


def test_values_from_last_time():
    db, user, active = seed()
    values = forge._fixed_warmup_values(db, user.id, active.exercises[0])
    check(values.get(0) == (35.0, 12), f"first warm-up from the newest session, got {values.get(0)}")
    check(values.get(1) == (45.0, 5), f"skipped warm-up falls back to an older session, got {values.get(1)}")
    check(2 not in values, "a warm-up never done has no fixed value")


def test_apply_only_when_enabled():
    db, user, active = seed()
    exercise = active.exercises[0]
    user.fixed_warmups = False
    db.commit()
    forge._apply_fixed_warmups(db, user.id, [exercise])
    check(exercise.sets[0].target_weight_kg == 40, "setting off: coach values stay")

    user.fixed_warmups = True
    db.commit()
    exercise.sets[1].completed = True
    forge._apply_fixed_warmups(db, user.id, [exercise])
    first, second, third, working = exercise.sets
    check((first.target_weight_kg, first.target_reps) == (35.0, 12), "warm-up 1 as last time")
    check((first.coach_suggested_weight_kg, first.coach_suggested_reps) == (35.0, 12), "no coach value differs from it")
    check((second.target_weight_kg, second.target_reps) == (50, 6), "a set already done is not touched")
    check((third.target_weight_kg, third.target_reps) == (55, 6), "a warm-up without history keeps the coach's values")
    check((working.target_weight_kg, working.target_reps) == (65, 8), "working sets are never touched")


def test_ai_cannot_change_fixed_warmups():
    db, user, active = seed()
    exercise = active.exercises[0]
    context = forge._session_coaching_context(db, user, active, {})
    targets = context["session"]["exercises"][0]["targets"]
    check(targets[0]["warmup_weight_kg"] == 35.0 and targets[0]["warmup_reps"] == 12, f"context carries the fixed warm-up: {targets[0]}")
    check(targets[1]["warmup_weight_kg"] == 45.0 and targets[1]["warmup_reps"] == 5, "second warm-up too")
    check("warmup_weight_kg" not in targets[2] and targets[2]["warmup_reps"] == 6, "no history: default reps, coach weight")

    candidate = {
        "headline": "Los", "session_focus": "Brust.",
        "exercise_decisions": [{"session_exercise_id": str(exercise.id), "recommendation": "Ich erhöhe auf 67,5 kg."}],
        "set_proposals": [
            {"session_set_id": str(exercise.sets[0].id), "target_weight_kg": 999.5, "target_reps": 0},
            {"session_set_id": str(exercise.sets[1].id), "target_weight_kg": 50, "target_reps": 6},
            {"session_set_id": str(exercise.sets[2].id), "target_weight_kg": 55, "target_reps": 9},
            {"session_set_id": str(exercise.sets[3].id), "target_weight_kg": 67.5, "target_reps": 8},
        ],
    }
    result = ai_service._validate_forge_session_coaching(candidate, context)
    by_id = {item["session_set_id"]: item for item in result["set_proposals"]}
    pick = lambda index: (by_id[str(exercise.sets[index].id)]["target_weight_kg"], by_id[str(exercise.sets[index].id)]["target_reps"])  # noqa: E731
    check(pick(0) == (35.0, 12), f"an invalid model value on a fixed warm-up is ignored, got {pick(0)}")
    check(pick(1) == (45.0, 5), f"fixed warm-up 2, got {pick(1)}")
    check(pick(2) == (55, 6), f"unfixed warm-up: coach weight, default reps, got {pick(2)}")
    check(pick(3) == (67.5, 8), "working set is the coach's")

    user.fixed_warmups = False
    db.commit()
    plain = forge._session_coaching_context(db, user, active, {})["session"]["exercises"][0]["targets"]
    check([item.get("warmup_reps") for item in plain[:3]] == [8, 6, 6], "setting off: 8/6 as before")
    check(not any("warmup_weight_kg" in item for item in plain), "setting off: the coach chooses warm-up weights")


def test_session_chat_is_told():
    check("warm-up" in forge_session_agent._system_prompt("de", True), "chat coach knows warm-ups are fixed")
    check("warm-up sets fixed" not in forge_session_agent._system_prompt("de", False), "and only when the setting is on")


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
