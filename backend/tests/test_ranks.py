"""Ranks per exercise on SQLite: the Strength Level tables, the ladder, how logged weights are read, which exercises
get a rank, promotion at once and demotion after 7 days, the story events, the API and the LLM mapping.

    cd backend && venv/bin/python -m pytest tests/test_ranks.py
"""
from __future__ import annotations

import asyncio
import os
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine, event  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.database import Base  # noqa: E402
from app.models import (  # noqa: E402
    ForgeExercise, ForgeExerciseRank, ForgeMachineProfile, ForgeRankEvent, ForgeSessionExercise, ForgeSessionSet,
    ForgeWorkoutSession, User, UserUiPreference, WeightEntry,
)
from app.services import ranks  # noqa: E402

TODAY = date(2026, 12, 14)


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def setup():
    folder = tempfile.mkdtemp(prefix="ranks-")
    engine = create_engine(f"sqlite:///{folder}/r.db")

    @event.listens_for(engine, "connect")
    def _btrim(connection, _record):
        connection.create_function("btrim", 1, lambda value: value.strip() if isinstance(value, str) else value)

    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, autoflush=False, autocommit=False)


def train(db, user, exercise, day, sets, profile=None):
    session = ForgeWorkoutSession(user_id=user.id, name="Push", status="completed",
                                  started_at=datetime(day.year, day.month, day.day, 18, tzinfo=timezone.utc),
                                  completed_at=datetime(day.year, day.month, day.day, 19, tzinfo=timezone.utc))
    db.add(session)
    db.flush()
    item = ForgeSessionExercise(session_id=session.id, source_exercise_id=exercise.id, name=exercise.name, equipment=exercise.equipment,
                                primary_muscle_group="Chest", secondary_muscle_groups=[], position=0,
                                source_machine_profile_id=profile.id if profile else None)
    db.add(item)
    db.flush()
    for position, (weight, reps) in enumerate(sets):
        db.add(ForgeSessionSet(session_exercise_id=item.id, position=position, set_type="working", actual_weight_kg=weight,
                               actual_reps=reps, completed=True))
    db.flush()
    return session


def exercise(db, user, name, equipment, reference, confidence="high", reading=None):
    row = ForgeExercise(user_id=user.id, name=name, equipment=equipment, primary_muscle_group="Chest", secondary_muscle_groups=[],
                        rank_reference=reference, rank_confidence=confidence, load_reading=reading,
                        rank_mapped_at=datetime(2026, 12, 1, tzinfo=timezone.utc))
    db.add(row)
    db.flush()
    return row


def test_tables_and_ladder():
    limits = ranks.norms("bench-press", "m", 65.0)
    check([round(v, 1) for v in limits] == [42.0, 58.5, 78.5, 102.5, 127.5], limits)   # between the 60 and 70 kg rows
    check(ranks.norms("bench-press", "m", 200.0) == ranks.norms("bench-press", "m", 140.0), "clamped to the table")
    check(ranks.norms("bench-press", "w", 60.0)[2] == 47.0, "women's table")
    check(abs(ranks.percent_of(78.5, limits) - 50.0) < 1e-6 and ranks.percent_of(10.0, limits) == 0.0, "anchors")
    check(all(abs(ranks.percent_of(ranks.value_at(p, limits), limits) - p) < 1e-6 for p in (3, 12, 37.5, 64, 90, 97)), "inverse")
    check(ranks.describe(ranks.division_of(58.9))["label"] == "Platin II" and ranks.describe(ranks.division_of(42.0))["label"] == "Gold II", "steps")
    check(ranks.describe(ranks.division_of(35.0))["label"] == "Gold I" and ranks.describe(ranks.division_of(49.99))["label"] == "Gold III", "I lowest")
    check(ranks.division_of(96) == ranks.LEGEND and ranks.describe(ranks.LEGEND)["label"] == "Legende", "Legende")
    check(ranks.describe(0)["label"] == "Eisen I" and ranks.describe(20)["label"] == "Meister III", "ends")
    # the bulk: the same 85 kg bench is Platin II at 65 kg and Gold II at 75 kg bodyweight
    check(ranks.describe(ranks.division_of(ranks.percent_of(85, ranks.norms("bench-press", "m", 65))))["label"] == "Platin II", "65 kg")
    check(ranks.describe(ranks.division_of(ranks.percent_of(85, ranks.norms("bench-press", "m", 75))))["label"] == "Gold II", "75 kg")
    # readings
    dumbbell, machine, pullups = (ranks.references()[k] for k in ("dumbbell-curl", "leg-extension", "pull-ups"))
    check(ranks.scale_for(dumbbell, "combined", False, 70).to_table(40, 1) == epley_(20, 1), "both dumbbells together → one")
    check(ranks.scale_for(machine, "single", False, 70).factor == 2.0 and ranks.scale_for(machine, None, True, 70).factor == 2.0, "one side → both")
    check(ranks.scale_for(pullups, None, False, 70).to_table(10, 5) == epley_(80, 5), "pull-ups: bodyweight plus belt")


def epley_(weight, reps):
    return weight * (1 + reps / 30)


def test_who_gets_a_rank_promotion_demotion_and_story():
    Session = setup()
    db = Session()
    user = User(username="r", hashed_password="x", approved=True)
    db.add(user)
    db.flush()
    for offset in range(7):
        db.add(WeightEntry(user_id=user.id, date=TODAY - timedelta(days=offset), weight_kg=65.0))
    bench = exercise(db, user, "Bankdrücken", "barbell", "bench-press")
    curl = exercise(db, user, "Curl", "dumbbell", "dumbbell-curl", reading="combined")
    rows_ = exercise(db, user, "Rudern", "barbell", "bent-over-row")
    press = exercise(db, user, "Schulterdrücken", "barbell", "shoulder-press")
    pushdown = exercise(db, user, "Pushdown", "cable", "tricep-pushdown")                   # no profile: no rank
    extension = exercise(db, user, "Beinstrecker", "machine", "leg-extension")
    profile = ForgeMachineProfile(user_id=user.id, name="Beinstrecker Life Fitness", loading_system="selectorized", load_basis="displayed_total")
    db.add(profile)
    db.flush()
    extension.machine_profiles = [profile]
    plank = ForgeExercise(user_id=user.id, name="Plank", equipment="none", primary_muscle_group="Abs", secondary_muscle_groups=[],
                          rank_reference=None, rank_mapped_at=datetime(2026, 12, 1, tzinfo=timezone.utc))
    db.add(plank)
    train(db, user, bench, TODAY - timedelta(days=3), [(75, 5), (80, 3), (40, 20)])         # 20 reps do not count
    train(db, user, curl, TODAY - timedelta(days=3), [(30, 8)])                              # 2 × 15 kg
    train(db, user, rows_, TODAY - timedelta(days=3), [(60, 8)])
    train(db, user, press, TODAY - timedelta(days=3), [(40, 6)])
    train(db, user, pushdown, TODAY - timedelta(days=3), [(40, 10)])
    train(db, user, extension, TODAY - timedelta(days=3), [(400, 10)], profile)               # far above the free weights
    train(db, user, bench, TODAY - timedelta(days=70), [(200, 1)])                             # older than 8 weeks
    db.commit()

    events = ranks.refresh(db, user, today=TODAY)
    db.commit()
    rows, context = ranks.standings(db, user, TODAY)
    by_name = {row.exercise.name: row for row in rows}
    check(context["bodyweight"] == 65.0 and context["sex"] == "m", context)
    check(by_name["Bankdrücken"].best.weight == 80 and by_name["Bankdrücken"].division is not None, "the best set of 8 weeks, at most 12 reps")
    check(by_name["Curl"].scale.factor == 0.5, "the curl is read as both dumbbells together")
    check(by_name["Pushdown"].reason == "no_profile" and by_name["Plank"].reason == "no_reference", "no profile, no table")
    check(by_name["Beinstrecker"].reason == "implausible", by_name["Beinstrecker"].percent)
    check({e.reason for e in events} == {"start"} and len(events) == 4, [(e.exercise_id, e.reason) for e in events])

    view = ranks.overview(db, user)
    ranked = [row["rank"]["percent"] for row in view["exercises"] if row["rank"]]
    check(view["overall"]["count"] == len(ranked) == 4 and abs(view["overall"]["percent"] - sum(ranked) / 4) < 0.06, view["overall"])
    check(view["overall"]["label"] == ranks.describe(ranks.division_of(view["overall"]["percent"]))["label"], "the average on the same ladder")
    bench_view = next(row for row in view["exercises"] if row["name"] == "Bankdrücken")
    check(bench_view["rank"]["label"].startswith(("Gold", "Platin")) and bench_view["next"]["label"], bench_view["rank"])
    check(len(bench_view["thresholds"]) == 22 and bench_view["thresholds"][0]["label"] == "Eisen I", "every step with its limit")
    check(bench_view["next"]["weight_at_reps"]["5"] > 80 or bench_view["next"]["reps_at_weight"], bench_view["next"])

    # a stronger session promotes at once and is told in the story
    held = db.get(ForgeExerciseRank, bench.id).division
    strong = train(db, user, bench, TODAY, [(95, 5)])
    db.commit()
    story = ranks.refresh(db, user, session_id=strong.id, today=TODAY)
    db.commit()
    check(story and story[0].to_division > held, "promoted")
    told = ranks.session_events(db, user, strong.id)
    check(told[0]["name"] == "Bankdrücken" and told[0]["to"]["division"] > told[0]["from"]["division"], told)

    # a bulk: 10 kg more, the same strength; the rank holds for a week, then falls
    for offset in range(7):
        db.query(WeightEntry).filter(WeightEntry.user_id == user.id).delete()
    for offset in range(7):
        db.add(WeightEntry(user_id=user.id, date=TODAY + timedelta(days=offset), weight_kg=80.0))
    db.commit()
    top = db.get(ForgeExerciseRank, bench.id).division
    ranks.refresh(db, user, today=TODAY + timedelta(days=1))
    db.commit()
    check(db.get(ForgeExerciseRank, bench.id).division == top and db.get(ForgeExerciseRank, bench.id).below_since is not None, "held, but below")
    falling = next(row for row in ranks.overview(db, user)["exercises"] if row["name"] == "Bankdrücken")
    check(falling["rank"]["division"] == top, "the held rank is shown while it falls")
    ranks.refresh(db, user, today=TODAY + timedelta(days=8))
    db.commit()
    check(db.get(ForgeExerciseRank, bench.id).division < top, "after 7 days below it falls")
    check(db.query(ForgeRankEvent).filter(ForgeRankEvent.reason == "abstieg", ForgeRankEvent.exercise_id == bench.id).count() == 1, "a demotion event")


def test_api_and_mapping():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies import get_current_user
    from app.routes import ranks as route

    Session = setup()
    db = Session()
    user = User(username="m", hashed_password="x", approved=True)
    db.add(user)
    db.flush()
    db.add(UserUiPreference(user_id=user.id, data={"strength_sex": "w"}))
    db.add(WeightEntry(user_id=user.id, date=date.today(), weight_kg=60.0))
    fresh = ForgeExercise(user_id=user.id, name="Schrägbankdrücken", equipment="dumbbell", primary_muscle_group="Upper Chest", secondary_muscle_groups=[])
    db.add(fresh)
    db.commit()

    answers = iter(['Klar: {"reference": "incline-dumbbell-bench-press", "approximate": false, "confidence": "high", "reading": "single"}'])

    async def fake(prompt):
        check("Schrägbankdrücken" in prompt and "incline-dumbbell-bench-press" in prompt, "the catalogue is in the prompt")
        return next(answers)

    original = ranks.ask_llm
    ranks.ask_llm = fake
    import app.database as database
    original_session = database.SessionLocal
    database.SessionLocal = Session
    try:
        check(asyncio.run(ranks.map_pending(user.id)) == 1, "mapped once")
    finally:
        ranks.ask_llm = original
        database.SessionLocal = original_session
    db.expire_all()
    fresh = db.get(ForgeExercise, fresh.id)
    check(fresh.rank_reference == "incline-dumbbell-bench-press" and fresh.load_reading == "single", fresh.rank_reference)
    check(ranks.parse_mapping('{"reference": "erfunden"}') is None and ranks.parse_mapping('{"reference": null}')["reference"] is None, "only known keys")

    app = FastAPI()
    app.include_router(route.router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: Session().get(User, user.id)
    client = TestClient(app)
    data = client.get("/api/forge/ranks").json()
    check(data["sex"] == "w" and data["bodyweight"] == 60.0 and not data["mapping_pending"], data)
    row = data["exercises"][0]
    check(row["reference_name"] == "Kurzhantel-Schrägbankdrücken" and row["rank"] is None and "Sätze" in row["reason"], row)
    check(client.put(f"/api/forge/ranks/{fresh.id}/reading", json={"reading": "combined"}).status_code == 200, "reading")
    db.expire_all()
    check(db.get(ForgeExercise, fresh.id).load_reading == "combined", "stored")
