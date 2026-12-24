"""How many sets a workout was planned with stays fixed at its start (the Brain pays by it).

    cd backend && venv/bin/python -m pytest tests/test_planned_sets.py
"""
from __future__ import annotations

from tests.test_session_ahead import World, asyncio, check, forge  # noqa: I001  (sets the environment first)

from app import models as M
from app.schemas import ForgeStartSessionRequest
from app.services.chat_agent import _workout_summary
from app.services.forge_session_adapter import completed_forge_workouts


def test_the_plan_counts_from_the_start():
    world = World()
    with world.Session() as db:
        user = db.get(M.User, world.user)
        asyncio.run(forge.start_session(ForgeStartSessionRequest(plan_id=world.pull, program_id=world.program), user, db))
        session = db.query(M.ForgeWorkoutSession).filter(M.ForgeWorkoutSession.status == "active").one()
        check(session.planned_sets == 4, f"zwei Übungen mit je zwei Sätzen: {session.planned_sets}")
        rows, curls = session.exercises
        rows.sets[0].set_type = "working"
        for set_data in rows.sets:
            set_data.completed, set_data.actual_weight_kg, set_data.actual_reps = True, 60.0, 10
        # The other exercise is thrown out during the workout: the plan stays what it was.
        db.delete(curls)
        session.status, session.completed_at = "completed", session.started_at
        db.commit()
        workout = _workout_summary(completed_forge_workouts(db, world.user)[0])
        check((workout["planned_sets"], workout["done_sets"]) == (4, 2), str(workout))


def test_older_workouts_and_courses():
    world = World()
    world.train(world.pull, [world.rows, world.curls])
    with world.Session() as db:
        session = db.query(M.ForgeWorkoutSession).one()
        session.exercises[0].sets[0].completed = False
        session.exercises[1].sets[0].set_type = "warmup"
        db.commit()
        workout = completed_forge_workouts(db, world.user)[0]
        check((workout["planned_sets"], workout["done_sets"]) == (3, 2), "ohne gespeicherten Plan zählt, was am Ende da war")
        for exercise in list(session.exercises):
            db.delete(exercise)
        db.commit()
        db.expire_all()
        workout = completed_forge_workouts(db, world.user)[0]
        check((workout["planned_sets"], workout["done_sets"]) == (0, 0), "ein Kurs hat keine Sätze")
