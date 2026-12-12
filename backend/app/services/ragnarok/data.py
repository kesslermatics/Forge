"""Read everything the engine and the trials need for one player into a ``Snapshot``."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session, joinedload

from app.models import (
    ForgeMachineProfile, ForgeSessionExercise, ForgeWorkoutSession, NutritionEntry, NutritionGoal, ProfileGoal, WeightEntry,
)
from app.services import muscles, records
from app.services.ragnarok.engine import (
    ExerciseRow, GoalRow, NutritionDayRow, SessionRow, SetRow, Snapshot, WeightGoalRow,
)

BERLIN = ZoneInfo("Europe/Berlin")
UTC = ZoneInfo("UTC")
SETTLE_HOUR = 4


def now_berlin() -> datetime:
    return datetime.now(BERLIN)


def aware(moment: datetime) -> datetime:
    """Postgres returns aware timestamps; SQLite (tests) returns naive UTC."""
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def settled_until(moment: datetime | None = None) -> date:
    """The last day that is settled: a day closes at 04:00 the next morning."""
    moment = (moment or now_berlin()).astimezone(BERLIN)
    return moment.date() - timedelta(days=1 if moment.hour >= SETTLE_HOUR else 2)


def exercise_identity(exercise: ForgeSessionExercise) -> tuple[str, str]:
    return records.identity({
        "exercise_id": str(exercise.source_exercise_id) if exercise.source_exercise_id else None,
        "title": exercise.name,
        "machine_profile_id": str(exercise.source_machine_profile_id) if exercise.source_machine_profile_id else None,
        "machine_profile": exercise.machine_profile_name or "",
    })


def load_sessions(db: Session, user_id) -> list[SessionRow]:
    sessions = (
        db.query(ForgeWorkoutSession)
        .options(joinedload(ForgeWorkoutSession.exercises).joinedload(ForgeSessionExercise.sets))
        .filter(ForgeWorkoutSession.user_id == user_id, ForgeWorkoutSession.status == "completed")
        .order_by(ForgeWorkoutSession.started_at.asc())
        .all()
    )
    rows: list[SessionRow] = []
    for session in sessions:
        if session.started_at is None:
            continue
        exercises = []
        for exercise in session.exercises:
            sets = tuple(
                SetRow(item.actual_weight_kg, item.actual_reps)
                for item in exercise.sets
                if item.completed and (item.set_type or "working") != "warmup" and isinstance(item.actual_reps, int) and item.actual_reps > 0
            )
            primary = muscles.canonical(exercise.primary_muscle_group, fallback="")
            secondaries = tuple(name for name in (muscles.canonical(m, fallback="") for m in (exercise.secondary_muscle_groups or [])) if name)
            exercises.append(ExerciseRow(
                identity=exercise_identity(exercise), name=exercise.name, equipment=exercise.equipment or "other",
                primary=primary, secondaries=secondaries, sets=sets,
                profile_id=str(exercise.source_machine_profile_id) if exercise.source_machine_profile_id else None,
                machine=exercise.machine_profile_name or None,
            ))
        started = aware(session.started_at)
        rows.append(SessionRow(
            id=str(session.id), name=session.name, started_at=started,
            completed_at=aware(session.completed_at) if session.completed_at else None, day=started.astimezone(BERLIN).date(),
            exercises=tuple(exercises),
        ))
    return rows


def _local_date(moment: datetime | None) -> date | None:
    return aware(moment).astimezone(BERLIN).date() if moment is not None else None


def load_nutrition(db: Session, user_id) -> dict[date, NutritionDayRow]:
    rows = (db.query(NutritionEntry.date, NutritionEntry.kcal, NutritionEntry.protein, NutritionEntry.logged_at)
            .filter(NutritionEntry.user_id == user_id).all())
    agg: dict[date, dict] = {}
    for day, kcal, protein, logged_at in rows:
        item = agg.setdefault(day, {"kcal": 0.0, "protein": 0.0, "entries": 0, "late": 0})
        item["kcal"] += float(kcal or 0)
        item["protein"] += float(protein or 0)
        item["entries"] += 1
        logged = _local_date(logged_at)
        if logged is not None and logged > day:
            item["late"] += 1
    return {day: NutritionDayRow(day, v["kcal"], v["protein"], v["entries"], v["late"]) for day, v in agg.items()}


def load_weights(db: Session, user_id) -> tuple[dict[date, list[float]], dict[date, int]]:
    """Weigh-ins per day, and the minute of the day of each day's first weigh-in (Berlin time)."""
    out: dict[date, list[float]] = defaultdict(list)
    times: dict[date, int] = {}
    for day, value, created in (db.query(WeightEntry.date, WeightEntry.weight_kg, WeightEntry.created_at)
                                .filter(WeightEntry.user_id == user_id)
                                .order_by(WeightEntry.date, WeightEntry.created_at).all()):
        out[day].append(float(value))
        if created is not None and day not in times:
            local = aware(created).astimezone(BERLIN)
            if local.date() == day:                 # a weight entered later for a past day has no real time
                times[day] = local.hour * 60 + local.minute
    return dict(out), times


def load_goals(db: Session, user_id) -> list[GoalRow]:
    return [GoalRow(g.valid_from, float(g.kcal), float(g.protein or 0))
            for g in db.query(NutritionGoal).filter(NutritionGoal.user_id == user_id).order_by(NutritionGoal.valid_from).all()]


def load_weight_goal(db: Session, user_id) -> WeightGoalRow | None:
    profile = db.query(ProfileGoal).filter(ProfileGoal.user_id == user_id).first()
    if profile is None or profile.target_weight_kg is None:
        return None
    anchor = aware(profile.updated_at).astimezone(BERLIN).date() if profile.updated_at else date.min
    return WeightGoalRow(float(profile.target_weight_kg), profile.target_date, anchor)


def load_profile_weights(db: Session, user_id) -> dict[str, list[float]]:
    return {str(profile.id): [float(v) for v in (profile.available_weights_kg or []) if isinstance(v, (int, float))]
            for profile in db.query(ForgeMachineProfile).filter(ForgeMachineProfile.user_id == user_id).all()}


def load_snapshot(db: Session, user_id, start_on: date, *, moment: datetime | None = None) -> Snapshot:
    moment = (moment or now_berlin()).astimezone(BERLIN)
    weights, weigh_times = load_weights(db, user_id)
    return Snapshot(
        user_id=str(user_id), start_on=start_on, today=moment.date(), settled_until=settled_until(moment),
        sessions=load_sessions(db, user_id), nutrition=load_nutrition(db, user_id), weights=weights,
        goals=load_goals(db, user_id), weight_goal=load_weight_goal(db, user_id), weigh_times=weigh_times,
        profile_weights=load_profile_weights(db, user_id), now=moment,
    )
