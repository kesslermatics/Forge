"""Read everything the engine needs for one user into a ``Snapshot``."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session, joinedload

from app.models import (
    FeuerprobeOrder, ForgeSessionExercise, ForgeWorkoutSession, NutritionEntry, NutritionGoal, ProfileGoal, WeightEntry,
)
from app.services import energy_balance
from app.services.ai_service import _canonical_forge_muscle
from app.services.feuerprobe.engine import (
    ExerciseRow, GoalRow, NutritionDayRow, OrderRow, SessionRow, SetRow, Snapshot, WeightGoalRow,
)

BERLIN = ZoneInfo("Europe/Berlin")
ABSTICH_HOUR = 4


def now_berlin() -> datetime:
    return datetime.now(BERLIN)


def settled_until(moment: datetime | None = None) -> date:
    """The last day whose Abstich (04:00 the next morning) has already run."""
    moment = (moment or now_berlin()).astimezone(BERLIN)
    return moment.date() - timedelta(days=1 if moment.hour >= ABSTICH_HOUR else 2)


def first_scoring_day(moment: datetime | None = None) -> date:
    """A duel (or membership) starts with the next Abstich: the first day not yet open at that Abstich.

    At 20:00 on the 8th the next Abstich (04:00 on the 9th) settles the 8th, so scoring starts on the 9th;
    at 02:00 on the 9th that same Abstich is still ahead, so it is the 9th as well.
    """
    return settled_until(moment) + timedelta(days=2)


def abstich_moment(day: date) -> datetime:
    return datetime.combine(day + timedelta(days=1), time(ABSTICH_HOUR), tzinfo=BERLIN)


def exercise_identity(exercise: ForgeSessionExercise) -> str:
    base = str(exercise.source_exercise_id) if exercise.source_exercise_id else f"name:{exercise.name.strip().casefold()}"
    profile = str(exercise.source_machine_profile_id) if exercise.source_machine_profile_id else "-"
    return f"{base}|{profile}"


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
                SetRow(item.set_type or "working", item.actual_weight_kg, item.actual_reps)
                for item in exercise.sets
                if item.completed and (item.set_type or "working") != "warmup"
            )
            primary = _canonical_forge_muscle(exercise.primary_muscle_group, fallback="")
            secondaries = tuple(
                name for name in (_canonical_forge_muscle(m, fallback="") for m in (exercise.secondary_muscle_groups or []))
                if name
            )
            exercises.append(ExerciseRow(
                session_exercise_id=str(exercise.id), identity=exercise_identity(exercise), name=exercise.name,
                equipment=exercise.equipment or "other", primary=primary, secondaries=secondaries, sets=sets,
            ))
        started = _utc(session.started_at)
        rows.append(SessionRow(
            id=str(session.id), name=session.name, started_at=started,
            completed_at=_utc(session.completed_at) if session.completed_at else None, day=started.astimezone(BERLIN).date(),
            exercises=tuple(exercises),
        ))
    return rows


def _utc(moment: datetime) -> datetime:
    """Postgres returns aware timestamps; SQLite (tests) returns naive UTC."""
    return moment if moment.tzinfo else moment.replace(tzinfo=ZoneInfo("UTC"))


def _local_date(moment: datetime | None) -> date | None:
    if moment is None:
        return None
    if moment.tzinfo is None:                      # SQLite in tests stores naive UTC
        moment = moment.replace(tzinfo=ZoneInfo("UTC"))
    return moment.astimezone(BERLIN).date()


def load_nutrition(db: Session, user_id) -> dict[date, NutritionDayRow]:
    rows = (db.query(NutritionEntry.date, NutritionEntry.kcal, NutritionEntry.protein, NutritionEntry.sugar,
                     NutritionEntry.fiber, NutritionEntry.logged_at)
            .filter(NutritionEntry.user_id == user_id).all())
    agg: dict[date, dict] = {}
    for day, kcal, protein, sugar, fiber, logged_at in rows:
        item = agg.setdefault(day, {"kcal": 0.0, "protein": 0.0, "sugar": None, "fiber": None, "entries": 0, "late": 0})
        item["kcal"] += float(kcal or 0)
        item["protein"] += float(protein or 0)
        if sugar is not None:
            item["sugar"] = (item["sugar"] or 0.0) + float(sugar)
        if fiber is not None:
            item["fiber"] = (item["fiber"] or 0.0) + float(fiber)
        item["entries"] += 1
        logged = _local_date(logged_at)
        if logged is not None and logged > day:
            item["late"] += 1
    return {day: NutritionDayRow(day, v["kcal"], v["protein"], v["entries"], v["sugar"], v["fiber"], v["late"])
            for day, v in agg.items()}


def load_weights(db: Session, user_id) -> tuple[dict[date, list[float]], dict[date, int]]:
    """Weigh-ins per day, and the minute of the day of each day's first weigh-in (Berlin time)."""
    out: dict[date, list[float]] = defaultdict(list)
    times: dict[date, int] = {}
    for day, value, created in (db.query(WeightEntry.date, WeightEntry.weight_kg, WeightEntry.created_at)
                                .filter(WeightEntry.user_id == user_id)
                                .order_by(WeightEntry.date, WeightEntry.created_at).all()):
        out[day].append(float(value))
        if created is not None and day not in times:
            moment = created if created.tzinfo else created.replace(tzinfo=ZoneInfo("UTC"))
            local = moment.astimezone(BERLIN)
            if local.date() == day:                 # a weight entered later for a past day has no real time
                times[day] = local.hour * 60 + local.minute
    return dict(out), times


def load_goals(db: Session, user_id) -> list[GoalRow]:
    return [GoalRow(g.valid_from, float(g.kcal), float(g.protein or 0),
                    float(g.sugar) if g.sugar else None, float(g.fiber) if g.fiber else None)
            for g in db.query(NutritionGoal).filter(NutritionGoal.user_id == user_id).order_by(NutritionGoal.valid_from).all()]


def load_weight_goal(db: Session, user_id) -> WeightGoalRow | None:
    profile = db.query(ProfileGoal).filter(ProfileGoal.user_id == user_id).first()
    if profile is None or profile.target_weight_kg is None:
        return None
    anchor = profile.updated_at.astimezone(BERLIN).date() if profile.updated_at else date.min
    return WeightGoalRow(float(profile.target_weight_kg), profile.target_date, anchor)


def _last_sunday(day: date) -> date:
    return day - timedelta(days=(day.weekday() + 1) % 7)


def load_tdee_points(db: Session, user_id, start: date, today: date) -> list[tuple[date, float]]:
    """Weekly smoothed expenditure estimates (window end, kcal), oldest first.

    The windows end on fixed Sundays and the running value always starts twelve weeks before the
    first scored day, so the value a past day was judged with does not drift when new data arrives
    (otherwise every request would book tiny corrections).
    """
    last_end = _last_sunday(today)
    first_end = _last_sunday(start - timedelta(days=84))
    weeks = max(1, min(80, (last_end - first_end).days // 7 + 1))
    window = energy_balance.DEFAULT_WINDOW_DAYS
    days = energy_balance.load_days(db, user_id, first_end - timedelta(days=window), last_end)
    points = []
    for item in energy_balance.weekly_estimates(days, last_end, weeks, window):
        if item.get("smoothed_tdee_kcal"):
            points.append((date.fromisoformat(item["end"]), float(item["smoothed_tdee_kcal"])))
    return points


def load_orders(db: Session, user_id) -> list[OrderRow]:
    return [OrderRow(o.week_start, o.area, o.template, dict(o.params or {}), o.text)
            for o in db.query(FeuerprobeOrder).filter(FeuerprobeOrder.user_id == user_id).order_by(FeuerprobeOrder.week_start).all()]


def load_snapshot(db: Session, user_id, start_on: date, *, moment: datetime | None = None) -> Snapshot:
    moment = moment or now_berlin()
    today = moment.astimezone(BERLIN).date()
    weights, weigh_times = load_weights(db, user_id)
    return Snapshot(
        user_id=str(user_id), start_on=start_on, today=today, settled_until=settled_until(moment),
        sessions=load_sessions(db, user_id), nutrition=load_nutrition(db, user_id), weights=weights,
        goals=load_goals(db, user_id), weight_goal=load_weight_goal(db, user_id),
        tdee_points=load_tdee_points(db, user_id, start_on, today), weigh_times=weigh_times,
        orders=load_orders(db, user_id),
    )
