"""One record definition everywhere (docs/spiel-konzept.md, 11.4): history, weekly recap and the story agree.

    cd backend && venv/bin/python -m pytest tests/test_records.py
"""
from __future__ import annotations

import os
import sys
from datetime import timedelta

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_ragnarok import TODAY, Gym, check, setup_db  # noqa: E402

from app.models import ForgeMachineProfile, ForgeSessionExercise  # noqa: E402
from app.services import forge_history, session_story, weekly_recap  # noqa: E402


def test_one_key_and_every_rep():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    monday = TODAY - timedelta(days=14)
    gym.session(monday, bench=(45.0, 8), pullups=None)
    gym.session(monday + timedelta(days=2), bench=(45.0, 9), pullups=None)
    # the same exercise on another machine is another lift: 40 kg there is no drop and no record
    other = ForgeMachineProfile(user_id=gym.user.id, name="Hammer Strength")
    db.add(other)
    db.flush()
    third = gym.session(monday + timedelta(days=4), bench=(40.0, 8), pullups=None)
    row = db.query(ForgeSessionExercise).filter(ForgeSessionExercise.session_id == third.id, ForgeSessionExercise.name == "Brustpresse").one()
    row.source_machine_profile_id, row.machine_profile_name = other.id, other.name
    db.commit()
    # a renamed machine keeps its records: the key is the profile id, not its name
    gym.profile.name = "Brustpresse alt"
    db.commit()
    # next week: 20 reps at 45 kg count (Epley 75 kg against 58.5 kg)
    week = monday + timedelta(days=7)
    session = gym.session(week, bench=(45.0, 20), pullups=None)

    overview = forge_history.overview(db, gym.user)
    bench_records = [r for r in overview["records"] if r["exercise"] == "Brustpresse"]
    check(len(bench_records) == 2, bench_records)           # 45×9 over 45×8, then 45×20; the other machine never
    check(bench_records[0]["reps"] == 20, bench_records[0])

    _, workouts = weekly_recap._training(db, gym.user, week, week + timedelta(days=6))
    recap = weekly_recap._records(db, gym.user, week, workouts)
    check(any(r["exercise"] == "Brustpresse" and r["reps"] == 20 for r in recap), recap)

    story, _ = session_story.compute(db, gym.user, session)
    check(any(r["exercise"] == "Brustpresse" for r in story["records"]), story["records"])
