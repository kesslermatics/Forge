"""Facts for the plan pages: how each training day has been going, the best and the last set of every
exercise, and what the program gives every muscle group per week.

Program check: working sets per muscle group and week as the plan is written (primary muscle 1,
secondary 0.5, the same counting as the weekly recap), next to the weekly landmarks. A weekly plan
counts each day as often as it has weekdays; a rotation scales one cycle to the sessions actually
trained per week over the last four weeks.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import timedelta

from sqlalchemy.orm import Session

from app.models import ForgeTrainingPlan, ForgeTrainingProgram, User
from app.services.ai_service import _canonical_forge_muscle
from app.services.analytics_tools import LANDMARKS
from app.services.forge_session_adapter import completed_forge_workouts
from app.services.nutrition_native import berlin_today
from app.services.session_story import _best, _key, _volume, _working
from app.services.weekly_recap import MUSCLE_LABELS

TREND_SESSIONS = 8
RECORD_WINDOW_DAYS = 28
RATE_WINDOW_DAYS = 28
DEFAULT_SESSIONS_PER_WEEK = 3.0


def _records_by_session(history_oldest_first: list[dict]) -> dict[str, int]:
    """New records per session: exercises whose best estimated 1RM beat every earlier session."""
    best: dict[tuple, float] = {}
    counts: dict[str, int] = {}
    for workout in history_oldest_first:
        count = 0
        for exercise in workout.get("exercises", []):
            top = _best(_working(exercise))
            if not top or not top["e1rm_kg"]:
                continue
            key = _key(exercise)
            previous = best.get(key)
            if previous and top["e1rm_kg"] > previous:
                count += 1
            best[key] = max(previous or 0.0, top["e1rm_kg"])
        counts[workout["id"]] = count
    return counts


def _exercise_bests(history: list[dict]) -> dict[str, dict]:
    """Per library exercise: the best set ever (by estimated 1RM) and the best set of the last session."""
    bests: dict[str, dict] = {}
    for workout in history:  # oldest first, so "last" ends as the newest
        for exercise in workout.get("exercises", []):
            exercise_id = exercise.get("exercise_id")
            top = _best(_working(exercise))
            if not exercise_id or not top:
                continue
            entry = bests.setdefault(exercise_id, {"record": None, "last": None})
            entry["last"] = {**top, "date": workout["local_date"]}
            record = entry["record"]
            if top["e1rm_kg"] and (record is None or (record["e1rm_kg"] or 0) < top["e1rm_kg"]):
                entry["record"] = {**top, "date": workout["local_date"]}
            elif record is None:
                entry["record"] = {**top, "date": workout["local_date"]}
    return bests


def _plan_sets(plan: ForgeTrainingPlan) -> dict[str, float]:
    sets: dict[str, float] = defaultdict(float)
    for entry in plan.exercises:
        working = sum(1 for item in entry.sets if item.set_type != "warmup")
        if not working:
            continue
        primary = _canonical_forge_muscle(entry.exercise.primary_muscle_group, fallback="Other")
        sets[primary] += working
        for secondary in entry.exercise.secondary_muscle_groups or []:
            name = _canonical_forge_muscle(secondary, fallback="")
            if name and name != primary:
                sets[name] += 0.5 * working
    return sets


def _program_check(program: ForgeTrainingProgram | None, history: list[dict]) -> dict | None:
    if program is None or not program.routines:
        return None
    weekly: dict[str, float] = defaultdict(float)
    today = berlin_today()
    if program.mode == "weekly":
        for routine in program.routines:
            for muscle, count in _plan_sets(routine.plan).items():
                weekly[muscle] += count * len(set(routine.weekdays or []))
        per_week = float(sum(len(set(routine.weekdays or [])) for routine in program.routines))
    else:
        since = (today - timedelta(days=RATE_WINDOW_DAYS)).isoformat()
        recent = len({workout["local_date"] for workout in history if workout["local_date"] >= since})
        per_week = recent / (RATE_WINDOW_DAYS / 7) if recent else DEFAULT_SESSIONS_PER_WEEK
        cycle = len(program.routines)
        for routine in program.routines:
            for muscle, count in _plan_sets(routine.plan).items():
                weekly[muscle] += count * per_week / cycle
    return {
        "mode": program.mode,
        "sessions_per_week": round(per_week, 1),
        "muscles": [
            {"muscle": MUSCLE_LABELS.get(muscle, muscle), "sets": round(weekly.get(muscle, 0.0) * 2) / 2,
             "mev": mev, "mav_low": mav_low, "mav_high": mav_high}
            for muscle, (mev, mav_low, mav_high, _mrv) in LANDMARKS.items()
        ],
    }


def overview(db: Session, user: User) -> dict:
    history = completed_forge_workouts(db, user.id, newest_first=False)
    records = _records_by_session(history)
    record_since = (berlin_today() - timedelta(days=RECORD_WINDOW_DAYS)).isoformat()

    plans = db.query(ForgeTrainingPlan).filter(ForgeTrainingPlan.user_id == user.id).all()
    days = {}
    for plan in plans:
        sessions = [workout for workout in history if workout["source_plan_id"] == str(plan.id)]
        days[str(plan.id)] = {
            "last_date": sessions[-1]["local_date"] if sessions else None,
            "sessions": len(sessions),
            "volumes": [{"date": workout["local_date"], "volume_kg": round(_volume(workout))} for workout in sessions[-TREND_SESSIONS:]],
            "records_28d": sum(records.get(workout["id"], 0) for workout in sessions if workout["local_date"] >= record_since),
        }

    program = (db.query(ForgeTrainingProgram)
               .filter(ForgeTrainingProgram.user_id == user.id, ForgeTrainingProgram.is_active.is_(True))
               .order_by(ForgeTrainingProgram.created_at.desc()).first())
    return {"days": days, "exercises": _exercise_bests(history), "program_check": _program_check(program, history)}
