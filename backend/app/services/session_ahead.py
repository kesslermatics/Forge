"""The next workout, prepared at night, so nobody waits for the coach in the gym.

Every night the accounts that finished a workout since their last preparation get the next one prepared: rest days and
accounts nobody uses cost nothing, and a record in another workout is always in it, because it is prepared afterwards.
Starting the workout uses the preparation only while everything it was made from is still the same; otherwise the
session is prepared at the start, as it is for any other workout.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app import database
from app.config import settings
from app.models import (
    ForgePreparedSession, ForgeSessionExercise, ForgeSessionSet, ForgeTrainingPlan, ForgeTrainingProgram,
    ForgeWorkoutSession, User,
)
from app.services import day_notes
from app.services.nutrition_native import BERLIN, berlin_today

logger = logging.getLogger(__name__)

# While people sleep. The window leaves room for a second try and for a server that restarts in it.
FIRST_HOUR, LAST_HOUR = 3, 5
CHECK_EVERY = timedelta(minutes=10)
TRIES_PER_NIGHT = 2
AT_ONCE = 3
# After a longer break the coach should look at it again; accounts nobody has trained with for this long are left alone.
KEEP_DAYS = 7
# As in the coach's own evidence: older sessions are not read.
HISTORY_DAYS = 90
LOCK = 7_203_301


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def next_plan(db: Session, user_id: UUID) -> tuple[ForgeTrainingPlan, ForgeTrainingProgram] | None:
    """The workout that is due next. Courses need no preparation: the workout after them does."""
    program = db.query(ForgeTrainingProgram).filter(
        ForgeTrainingProgram.user_id == user_id, ForgeTrainingProgram.is_active.is_(True),
    ).order_by(ForgeTrainingProgram.created_at).first()
    if program is None or not program.routines:
        return None
    routines = list(program.routines)
    if program.mode == "weekly":
        weekday = berlin_today().weekday()
        # As on Home: with several on one day the first one is the suggestion.
        days = ([item.plan for item in routines if (weekday + ahead) % 7 in (item.weekdays or [])] for ahead in range(7))
        due = [plans[0] for plans in days if plans]
    else:
        due = [routines[(program.rotation_cursor + ahead) % len(routines)].plan for ahead in range(len(routines))]
    plan = next((item for item in due if item.plan_type != "course" and item.exercises), None)
    return (plan, program) if plan else None


def basis(db: Session, user: User, session: ForgeWorkoutSession, made_at: datetime) -> str:
    """A fingerprint of what decides weights and reps: the workout itself, the user's switches, everything lifted in its
    exercises and the last workout of all. Not in it: nutrition and body weight, which only are background."""
    ids = {item.source_exercise_id for item in session.exercises if item.source_exercise_id}
    lifted = db.query(
        ForgeSessionExercise.source_exercise_id, ForgeSessionExercise.source_machine_profile_id, ForgeSessionExercise.position,
        ForgeSessionExercise.session_note, ForgeWorkoutSession.completed_at, ForgeSessionSet.position, ForgeSessionSet.set_type,
        ForgeSessionSet.completed, ForgeSessionSet.actual_weight_kg, ForgeSessionSet.actual_reps,
    ).join(ForgeWorkoutSession, ForgeSessionExercise.session_id == ForgeWorkoutSession.id).join(
        ForgeSessionSet, ForgeSessionSet.session_exercise_id == ForgeSessionExercise.id,
    ).filter(
        ForgeWorkoutSession.user_id == user.id, ForgeWorkoutSession.status == "completed",
        ForgeWorkoutSession.completed_at >= _utc(made_at) - timedelta(days=HISTORY_DAYS),
        ForgeSessionExercise.source_exercise_id.in_(ids),
    ).order_by(ForgeWorkoutSession.completed_at, ForgeSessionExercise.position, ForgeSessionSet.position).all()
    known = {(row[0], row[1]) for row in lifted}
    facts = {
        "switches": [bool(user.fixed_warmups), bool(user.confirm_weight_increases), user.language or "de"],
        "last": _last_workout(db, user.id),
        "exercises": [[
            item.source_exercise_id, item.source_machine_profile_id, item.machine_profile_snapshot, item.name, item.equipment,
            item.primary_muscle_group, list(item.secondary_muscle_groups or []), item.notes,
            # The plan's own values only count where nothing was lifted yet.
            [[entry.set_type, entry.note, *([] if (item.source_exercise_id, item.source_machine_profile_id) in known
              else [entry.target_weight_kg, entry.target_reps])] for entry in item.sets],
        ] for item in session.exercises],
        "lifted": [[_utc(value).isoformat() if isinstance(value, datetime) else value for value in row] for row in lifted],
    }
    return hashlib.sha256(json.dumps(facts, default=str, sort_keys=True).encode()).hexdigest()


def _last_workout(db: Session, user_id: UUID) -> str | None:
    """The newest finished workout with exercises: a course says nothing about weights."""
    row = db.query(ForgeWorkoutSession.id).filter(
        ForgeWorkoutSession.user_id == user_id, ForgeWorkoutSession.status == "completed", ForgeWorkoutSession.exercises.any(),
    ).order_by(ForgeWorkoutSession.completed_at.desc().nullslast(), ForgeWorkoutSession.started_at.desc()).first()
    return str(row[0]) if row else None


# ── starting a workout ───────────────────────────────────────────────────────────

def use(db: Session, user: User, session: ForgeWorkoutSession) -> bool:
    """Give a workout that is just being started its preparation, if there is one and it still fits."""
    row = db.get(ForgePreparedSession, user.id)
    if row is None or row.plan_id != session.source_plan_id:
        return False
    if datetime.now(timezone.utc) - _utc(row.created_at) > timedelta(days=KEEP_DAYS):
        return False
    # A note for today ("krank", "schlecht geschlafen") is for the coach.
    if day_notes.get_note(db, user.id, berlin_today()):
        return False
    if row.basis != basis(db, user, session, row.created_at):
        return False
    prepared = row.exercises
    if [len(item["sets"]) for item in prepared] != [len(item.sets) for item in session.exercises]:
        return False
    # New ids: the preparation stays usable when this session is discarded and started again.
    coaching = json.dumps(row.coaching)
    for exercise, stored in zip(session.exercises, prepared):
        exercise.id = uuid.uuid4()
        coaching = coaching.replace(stored["id"], str(exercise.id))
        for entry, values in zip(exercise.sets, stored["sets"]):
            entry.id = uuid.uuid4()
            coaching = coaching.replace(values["id"], str(entry.id))
            for field in SET_FIELDS:
                setattr(entry, field, values[field])
    session.start_coaching = json.loads(coaching)
    return True


SET_FIELDS = ("target_weight_kg", "target_reps", "coach_suggested_weight_kg", "coach_suggested_reps")


# ── preparing ────────────────────────────────────────────────────────────────────

@dataclass
class _Work:
    session: ForgeWorkoutSession
    context: dict
    language: str
    basis: str
    made_at: datetime


def _gather(user_id: UUID) -> _Work | None:
    """Build the next workout as if it were started now, without storing it."""
    from app.routes import forge  # the route module imports this one

    with database.SessionLocal() as db:
        user = db.get(User, user_id)
        due = next_plan(db, user_id) if user else None
        if due is None:
            return None
        made_at = datetime.now(timezone.utc)
        session = forge.build_plan_session(db, user, *due)
        session.id = uuid.uuid4()
        for exercise in session.exercises:
            exercise.id = uuid.uuid4()
            for entry in exercise.sets:
                entry.id = uuid.uuid4()
        profile = asyncio.run(forge._forge_coaching_profile(db, user))
        profile["nutrition"]["day_note"] = None  # belongs to one day; a note for the day itself prepares anew
        context = forge._session_coaching_context(db, user, session, profile)
        if user.confirm_weight_increases:
            context["profile"] = {**(context.get("profile") or {}), "confirms_weight_increases": True}
        work = _Work(session, context, user.language or "de", basis(db, user, session, made_at), made_at)
        db.commit()
        return work


def _store(user_id: UUID, work: _Work, coaching: dict) -> None:
    from app.routes import forge

    with database.SessionLocal() as db:
        user = db.get(User, user_id)
        if user is None:
            return
        forge.apply_coaching(db, user, work.session, coaching, work.context)
        row = db.get(ForgePreparedSession, user_id) or ForgePreparedSession(user_id=user_id)
        row.plan_id, row.basis, row.created_at = work.session.source_plan_id, work.basis, work.made_at
        row.exercises = [{"id": str(exercise.id), "sets": [
            {"id": str(entry.id), **{field: getattr(entry, field) for field in SET_FIELDS}} for entry in exercise.sets
        ]} for exercise in work.session.exercises]
        row.coaching = work.session.start_coaching
        db.add(row)
        db.commit()


async def prepare(user_id: UUID) -> bool:
    """Prepare the next workout of one account. False when nothing is due."""
    from app.services.ai_service import generate_forge_session_start_coaching

    work = await asyncio.to_thread(_gather, user_id)
    if work is None:
        return False
    coaching = await generate_forge_session_start_coaching(work.context, work.language, ahead=True)
    await asyncio.to_thread(_store, user_id, work, coaching)
    return True


# ── every night ──────────────────────────────────────────────────────────────────

def waiting(db: Session) -> list[UUID]:
    """Accounts that finished a workout since their last preparation, and are not training right now."""
    since = datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)
    last = dict(db.query(ForgeWorkoutSession.user_id, func.max(ForgeWorkoutSession.completed_at)).join(
        User, User.id == ForgeWorkoutSession.user_id,
    ).filter(
        ForgeWorkoutSession.status == "completed", ForgeWorkoutSession.completed_at >= since, User.approved.is_(True),
    ).group_by(ForgeWorkoutSession.user_id).all())
    prepared = dict(db.query(ForgePreparedSession.user_id, ForgePreparedSession.created_at).all())
    training = {row[0] for row in db.query(ForgeWorkoutSession.user_id).filter(ForgeWorkoutSession.status == "active").all()}
    return [user_id for user_id, finished in last.items()
            if user_id not in training and (user_id not in prepared or _utc(prepared[user_id]) < _utc(finished))]


async def run_once(tries: dict[UUID, int]) -> int:
    """One look at all accounts. `tries` counts per night, so a failing account is not asked for all night."""
    def look() -> list[UUID]:
        with database.SessionLocal() as db:
            return waiting(db)

    accounts = [user_id for user_id in await asyncio.to_thread(look) if tries.get(user_id, 0) < TRIES_PER_NIGHT]
    gate = asyncio.Semaphore(AT_ONCE)

    async def one(user_id: UUID) -> bool:
        async with gate:
            tries[user_id] = tries.get(user_id, 0) + 1
            try:
                return await prepare(user_id)
            except Exception:  # noqa: BLE001 - the workout is prepared at its start then
                logger.exception("Preparing the next workout failed")
                return False

    done = sum(await asyncio.gather(*(one(user_id) for user_id in accounts)))
    if accounts:
        logger.info("Prepared the next workout for %s of %s accounts", done, len(accounts))
    return done


async def every_night() -> None:
    """Runs as long as the server does. During a deployment two servers overlap: the lock lets only one work."""
    if not settings.openai_api_key:
        return
    night, tries = None, {}
    while True:
        try:
            now = datetime.now(BERLIN)
            if FIRST_HOUR <= now.hour < LAST_HOUR:
                if night != now.date():
                    night, tries = now.date(), {}
                await _alone(tries)
        except Exception:  # noqa: BLE001 - tomorrow is another night
            logger.exception("The nightly preparation failed")
        await asyncio.sleep(CHECK_EVERY.total_seconds())


async def _alone(tries: dict[UUID, int]) -> None:
    def take():
        connection = database.engine.connect()
        if connection.execute(text("SELECT pg_try_advisory_lock(:key)"), {"key": LOCK}).scalar():
            return connection
        connection.close()
        return None

    def give_back(connection) -> None:
        try:
            connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": LOCK})
        finally:
            connection.close()

    held = await asyncio.to_thread(take)
    if held is None:
        return
    try:
        await run_once(tries)
    finally:
        await asyncio.to_thread(give_back, held)
