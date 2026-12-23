"""Workouts prepared at night: who gets one, when it is used at the start, and when it is out of date.

    cd backend && venv/bin/python tests/test_session_ahead.py
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine, event  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app import database, models as M  # noqa: E402
from app.routes import forge  # noqa: E402
from app.schemas import ForgeSessionResponse, ForgeStartSessionRequest  # noqa: E402
from app.services import ai_service, session_ahead  # noqa: E402
from app.services.nutrition_native import berlin_today  # noqa: E402


def check(condition, message):
    if not condition:
        raise AssertionError(message)


NOW = datetime.now(timezone.utc)


class World:
    """One account with a rotation Pull -> Yoga (course) -> Push. Rows are in both workouts."""

    def __init__(self, mode="rotation"):
        engine = create_engine(f"sqlite:///{tempfile.mkdtemp(prefix='ahead-')}/a.db")

        @event.listens_for(engine, "connect")
        def _btrim(connection, _record):
            connection.create_function("btrim", 1, lambda value: value.strip() if isinstance(value, str) else value)

        M.Base.metadata.create_all(engine)
        self.Session = database.SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
        self.asked: list[dict] = []
        self.fail = False
        ai_service.generate_forge_session_start_coaching = self._coach
        with self.Session() as db:
            user = M.User(username="a", hashed_password="x", approved=True)
            db.add(user)
            db.flush()
            rows, curls, bench = (M.ForgeExercise(user_id=user.id, name=name, equipment="machine", primary_muscle_group=muscle, secondary_muscle_groups=[])
                                  for name, muscle in (("Rows", "Back"), ("Curls", "Biceps"), ("Bench", "Chest")))
            machine = M.ForgeMachineProfile(user_id=user.id, name="Rudergerät", available_weights_kg=[50, 55, 60, 65, 70])
            db.add_all([rows, curls, bench, machine])
            db.flush()
            pull, yoga, push = (M.ForgeTrainingPlan(user_id=user.id, name=name, plan_type=kind, position=place)
                                for place, (name, kind) in enumerate((("Pull", "workout"), ("Yoga", "course"), ("Push", "workout"))))
            for plan, exercises in ((pull, (rows, curls)), (push, (bench, rows))):
                for place, exercise in enumerate(exercises):
                    plan.exercises.append(M.ForgePlanExercise(exercise=exercise, position=place, sets=[
                        M.ForgePlanSet(position=index, set_type="working", current_weight_kg=50, current_reps=10) for index in range(2)]))
            db.add_all([pull, yoga, push])
            db.flush()
            program = M.ForgeTrainingProgram(user_id=user.id, name="Split", mode=mode, is_active=True, rotation_cursor=0)
            today = berlin_today().weekday()
            for place, (plan, days) in enumerate(((pull, [(today + 1) % 7]), (yoga, [today]), (push, [(today + 3) % 7]))):
                program.routines.append(M.ForgeProgramRoutine(plan=plan, position=place, weekdays=days if mode == "weekly" else []))
            db.add(program)
            db.commit()
            self.user, self.rows, self.curls, self.bench, self.machine = user.id, rows.id, curls.id, bench.id, machine.id
            self.pull, self.push, self.program = pull.id, push.id, program.id

    async def _coach(self, context, language="de", on_event=None, ahead=False):
        if self.fail:
            raise ai_service.ForgeCoachingGenerationError("nein")
        self.asked.append(context)
        exercises = context["session"]["exercises"]
        return {
            "coaching_source": "ai", "headline": "Auf geht's", "session_focus": "Rücken", "coach_evidence": context["coach_evidence"],
            "exercise_decisions": [{"session_exercise_id": item["session_exercise_id"], "recommendation": "Ich erhöhe."} for item in exercises],
            "set_proposals": [{"session_set_id": target["session_set_id"], "target_weight_kg": 65.0, "target_reps": 9}
                              for item in exercises for target in item["targets"]],
        }

    def train(self, plan, exercises, weight=60.0, ago=timedelta(hours=10), status="completed", machine=None):
        with self.Session() as db:
            session = M.ForgeWorkoutSession(user_id=self.user, source_plan_id=plan, name="T", status=status, started_at=NOW - ago,
                                            completed_at=NOW - ago if status == "completed" else None)
            for place, exercise in enumerate(exercises):
                session.exercises.append(M.ForgeSessionExercise(
                    source_exercise_id=exercise, source_machine_profile_id=machine, name="E", equipment="machine", primary_muscle_group="Back",
                    secondary_muscle_groups=[], position=place, sets=[M.ForgeSessionSet(
                        position=index, set_type="working", actual_weight_kg=weight, actual_reps=10, completed=True) for index in range(2)]))
            db.add(session)
            db.commit()
            return session.id

    def night(self, tries=None):
        return asyncio.run(session_ahead.run_once({} if tries is None else tries))

    def waiting(self):
        with self.Session() as db:
            return session_ahead.waiting(db)

    def change(self, work):
        with self.Session() as db:
            work(db)
            db.commit()

    def start(self, plan=None):
        """Start a workout and discard it again; what the app gets."""
        with self.Session() as db:
            user = db.get(M.User, self.user)
            answer = asyncio.run(forge.start_session(ForgeStartSessionRequest(plan_id=plan or self.pull, program_id=self.program), user, db))
            answer = ForgeSessionResponse.model_validate(answer).model_dump(mode="json")
            db.delete(db.get(M.ForgeWorkoutSession, M.uuid.UUID(answer["id"])))
            db.commit()
            return answer


def test_only_after_a_workout():
    world = World()
    check(world.waiting() == [] and world.night() == 0, "ohne Training wird nichts vorbereitet")
    world.train(world.push, [world.bench])
    check(world.night() == 1 and len(world.asked) == 1, "nach einem Training schon")
    check(world.night() == 0 and len(world.asked) == 1, "am Ruhetag danach nicht noch einmal")
    world.train(world.push, [world.bench], ago=-timedelta(minutes=1))
    check(world.night() == 1, "nach dem nächsten Training wieder")


def test_who_is_left_out():
    world = World()
    world.train(world.push, [world.bench], ago=timedelta(days=9))
    check(world.waiting() == [], "wer lange nicht da war, kostet nichts")
    world.train(world.push, [world.bench])
    active = world.train(world.pull, [world.rows], status="active", ago=timedelta(hours=1))
    check(world.waiting() == [], "nicht während eines laufenden Trainings")
    world.change(lambda db: db.delete(db.get(M.ForgeWorkoutSession, active)))
    world.change(lambda db: setattr(db.get(M.User, world.user), "approved", False))
    check(world.waiting() == [], "nicht für Konten, die noch warten")


def test_ready_at_the_start():
    world = World()
    world.train(world.push, [world.bench])
    world.night()
    first, second = world.start(), world.start()
    for session in (first, second):
        coaching = session["start_coaching"]
        check(coaching and coaching["headline"] == "Auf geht's", "der Coach ist schon da")
        ids = [exercise["id"] for exercise in session["exercises"]]
        check([item["session_exercise_id"] for item in coaching["exercise_decisions"]] == ids, "seine Worte gehören zu diesen Übungen")
        check([item["session_exercise_id"] for item in coaching["coach_evidence"]["exercises"]] == ids, "die Belege auch")
        sets = [entry for exercise in session["exercises"] for entry in exercise["sets"]]
        check(all((entry["target_weight_kg"], entry["target_reps"]) == (65.0, 9) for entry in sets), sets)
    check(first["exercises"][0]["id"] != second["exercises"][0]["id"], "verworfen und neu gestartet: noch da, mit eigenen Kennungen")
    check(len(world.asked) == 1, "der Coach wurde nur einmal gefragt")
    check(world.start(world.push)["start_coaching"] is None, "ein anderes Training wird beim Start vorbereitet")
    check(world.start()["start_coaching"] is not None, "das geplante bleibt bereit")


def test_a_record_in_another_workout():
    world = World()
    world.train(world.pull, [world.rows], weight=60, ago=timedelta(days=2))
    world.night()
    check(world.start()["start_coaching"] is not None, "bereit")
    # Push has the rows too, and there they go up.
    world.train(world.push, [world.bench, world.rows], weight=70, ago=-timedelta(minutes=1))
    check(world.start()["start_coaching"] is None, "vor der Nacht: die alte Vorbereitung zählt nicht mehr")
    check(world.night() == 1, "in der Nacht wird neu vorbereitet")
    rows = world.asked[-1]["session"]["exercises"][0]["evidence"]["recent_exposures"]
    check(rows[0]["sets"][0]["actual_weight_kg"] == 70, f"mit dem Rekord: {rows}")
    check(world.start()["start_coaching"] is not None, "und ist am nächsten Tag da")


def test_out_of_date():
    def plan(db, world):
        curls = db.query(M.ForgePlanExercise).filter_by(plan_id=world.pull, position=1).one()
        curls.sets.append(M.ForgePlanSet(position=2, set_type="working", current_weight_kg=50, current_reps=10))

    def note(db, world):
        db.add(M.DayNote(user_id=world.user, date=berlin_today(), text="krank"))

    def corrected(db, world):
        db.query(M.ForgeSessionSet).filter(M.ForgeSessionSet.actual_weight_kg == 60).first().actual_reps = 12

    def age(db, world):
        db.get(M.ForgePreparedSession, world.user).created_at = NOW - timedelta(days=8)

    def stack(db, world):
        db.get(M.ForgeMachineProfile, world.machine).available_weights_kg = [40, 80]

    def switch(db, world):
        db.get(M.User, world.user).fixed_warmups = True

    def deleted(db, world):
        db.delete(db.query(M.ForgeWorkoutSession).one())

    for name, work in {"Plan umgebaut": plan, "Notiz für heute": note, "altes Training korrigiert": corrected, "zu lange her": age,
                       "Gewichte am Gerät geändert": stack, "Schalter im Profil": switch, "Training gelöscht": deleted}.items():
        world = World()
        world.train(world.pull, [world.rows], machine=world.machine)
        world.night()
        check(world.start()["start_coaching"] is not None, f"{name}: vorher bereit")
        world.change(lambda db: work(db, world))
        check(world.start()["start_coaching"] is None, f"{name}: wird beim Start neu vorbereitet")


def test_what_is_next():
    world = World()
    with world.Session() as db:
        check(session_ahead.next_plan(db, world.user)[0].id == world.pull, "die Rotation sagt, was dran ist")
        db.query(M.ForgeTrainingProgram).one().rotation_cursor = 1
        check(session_ahead.next_plan(db, world.user)[0].id == world.push, "ein Kurs braucht nichts, das Training danach schon")
        db.query(M.ForgeTrainingProgram).one().is_active = False
        db.flush()
        check(session_ahead.next_plan(db, world.user) is None, "ohne Programm ist nichts dran")
    with World("weekly").Session() as db:
        plan, _ = session_ahead.next_plan(db, db.query(M.User).one().id)
        check(plan.name == "Pull", f"feste Tage: das nächste Training der Woche, nicht der Kurs von heute ({plan.name})")


def test_a_failure_is_not_repeated_all_night():
    world = World()
    world.train(world.push, [world.bench])
    world.fail, tries, asked = True, {}, 0
    for _ in range(4):
        asked += world.night(tries)
    check(asked == 0 and tries == {world.user: 2}, tries)
    check(world.start()["start_coaching"] is None, "dann wird beim Start vorbereitet")


def test_half_the_price():
    calls = []

    async def create(**request):
        calls.append(request)
        raise RuntimeError("voll")

    async def no_wait(_seconds):
        return None

    client, wait = ai_service._openai_client, ai_service.asyncio.sleep
    ai_service._openai_client = lambda: SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    ai_service.asyncio.sleep = no_wait
    try:
        for ahead in (True, False):
            try:
                asyncio.run(REAL_COACH({"session": {"exercises": []}}, "de", ahead=ahead))
            except ai_service.ForgeCoachingGenerationError:
                pass
    finally:
        ai_service._openai_client, ai_service.asyncio.sleep = client, wait
    tiers = [call["extra_body"].get("service_tier") for call in calls]
    check(tiers == ["flex"] * 3 + [None] * 3 + [None] * 6, f"nachts erst günstig, dann normal: {tiers}")
    check("PREPARED AHEAD" in json.dumps(calls[0]["messages"]) and "PREPARED AHEAD" not in json.dumps(calls[-1]["messages"]), "nur nachts ohne „gestern“")


REAL_COACH = ai_service.generate_forge_session_start_coaching

if __name__ == "__main__":
    import logging
    logging.disable(logging.CRITICAL)
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("ok", name)
