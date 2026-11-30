"""Training facts for the home screen: what to beat today, records within reach, what was forged
today and how charged each muscle group is again after the last sessions.

All numbers come from completed sessions; nothing here calls an LLM.
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy.orm import Session

from app.models import ForgeTrainingPlan, User
from app.services.ai_service import _canonical_forge_muscle
from app.services.forge_session_adapter import completed_forge_workouts
from app.services.nutrition_native import berlin_today
from app.services.session_story import _best, _e1rm, _key, _volume, _working
from app.services.weekly_recap import MUSCLE_LABELS

# A record counts as within reach when last time's best set was at least this close to it.
IN_REACH = 0.95
MAX_IN_REACH = 3
# Fatigue per muscle group: every effective set adds load that fades exponentially. A hard session for
# one muscle (about ten sets) fills the capacity; after a day about 45 % of it is left, after two days
# about 20 %, after three about 9 %. A heuristic in line with the usual 48-72 h, not a measurement.
FATIGUE_CAPACITY_SETS = 10.0
FATIGUE_TAU_HOURS = 30.0
FULL_CHARGE = 0.90
RECOVERY_LOOKBACK_DAYS = 7
RECENT_HOURS = 48
WEIGHT_STEPS = (2.5, 2.0, 1.25, 1.0)


def _beat_with(record: float, last: dict) -> dict | None:
    """The smallest step from last time's best set that beats the record: one or two more reps, or a bit more weight."""
    weight, reps = last.get("weight_kg"), last.get("reps")
    if not weight or not reps:
        return None
    for more in (1, 2, 3):
        if _e1rm(weight, reps + more) > record:
            return {"weight_kg": weight, "reps": reps + more}
    for step in WEIGHT_STEPS:
        if _e1rm(weight + step, reps) > record:
            return {"weight_kg": round(weight + step, 2), "reps": reps}
    return None


def _records_in(workout: dict, prior_best: dict) -> int:
    count = 0
    for exercise in workout.get("exercises", []):
        best = _best(_working(exercise))
        previous = prior_best.get(_key(exercise))
        if best and best["e1rm_kg"] and previous and best["e1rm_kg"] > previous:
            count += 1
    return count


def _plan_targets(db: Session, user: User, plan_id: UUID, history: list[dict], today: date) -> dict | None:
    plan = db.query(ForgeTrainingPlan).filter(ForgeTrainingPlan.id == plan_id, ForgeTrainingPlan.user_id == user.id).first()
    if plan is None:
        return None
    before = [workout for workout in history if workout["local_date"] < today.isoformat()]
    last_same = next((workout for workout in before if workout["source_plan_id"] == str(plan.id)), None)

    in_reach = []
    for plan_exercise in sorted(plan.exercises, key=lambda item: item.position):
        exercise_id = str(plan_exercise.exercise_id)
        profile = plan_exercise.machine_profile.name if plan_exercise.machine_profile else ""
        record = last = None
        for workout in before:  # newest first
            for exercise in workout.get("exercises", []):
                if exercise.get("exercise_id") != exercise_id or (profile and (exercise.get("machine_profile") or "") != profile):
                    continue
                best = _best(_working(exercise))
                if not best or not best["e1rm_kg"]:
                    continue
                if last is None:
                    last = {**best, "date": workout["local_date"]}
                if record is None or best["e1rm_kg"] > record["e1rm_kg"]:
                    record = {**best, "date": workout["local_date"]}
        if record and last and last["e1rm_kg"] >= record["e1rm_kg"] * IN_REACH:
            beat = _beat_with(record["e1rm_kg"], last)
            if beat:
                in_reach.append({
                    "exercise": plan_exercise.exercise.name, "record": record, "last": last, "beat": beat,
                    "closeness": round(last["e1rm_kg"] / record["e1rm_kg"], 3),
                })
    in_reach.sort(key=lambda item: -item["closeness"])
    return {
        "plan_id": str(plan.id),
        "last": {
            "date": last_same["local_date"], "volume_kg": round(_volume(last_same)), "minutes": round(last_same.get("duration_min") or 0),
        } if last_same else None,
        "in_reach": in_reach[:MAX_IN_REACH],
    }


def _recovery(history: list[dict], now: datetime) -> list[dict]:
    """How charged each muscle group is again: 100 % minus the fatigue still left from the last days.

    Only groups that are not fully charged are listed, the most drained first, with the sets they got
    in the last 48 hours and the hours until they are charged again.
    """
    load: dict[str, float] = defaultdict(float)
    recent: dict[str, float] = defaultdict(float)
    last: dict[str, str] = {}
    for workout in history:  # newest first
        ended = datetime.fromisoformat(workout["end_time"]) if workout.get("end_time") else None
        if ended is not None and ended.tzinfo is None:
            ended = ended.replace(tzinfo=timezone.utc)
        if ended is None or now - ended > timedelta(days=RECOVERY_LOOKBACK_DAYS):
            continue
        hours_ago = max(0.0, (now - ended).total_seconds() / 3600)
        sets: dict[str, float] = defaultdict(float)
        for exercise in workout.get("exercises", []):
            number = len(_working(exercise))
            if not number:
                continue
            primary = _canonical_forge_muscle(exercise.get("muscle_group"), fallback="Other")
            sets[primary] += number
            for secondary in exercise.get("secondary_muscle_groups") or []:
                name = _canonical_forge_muscle(secondary, fallback="")
                if name and name != primary:
                    sets[name] += 0.5 * number
        for muscle, count in sets.items():
            if muscle not in MUSCLE_LABELS:
                continue
            load[muscle] += count * math.exp(-hours_ago / FATIGUE_TAU_HOURS)
            if hours_ago <= RECENT_HOURS:
                recent[muscle] += count
            last.setdefault(muscle, workout["local_date"])

    rows = []
    for muscle, value in load.items():
        fatigue = min(1.0, value / FATIGUE_CAPACITY_SETS)
        if 1 - fatigue >= FULL_CHARGE:
            continue
        hours_to_full = FATIGUE_TAU_HOURS * math.log(value / ((1 - FULL_CHARGE) * FATIGUE_CAPACITY_SETS))
        rows.append({
            "muscle": MUSCLE_LABELS[muscle], "charge": round((1 - fatigue) * 100),
            "sets_48h": round(recent[muscle] * 2) / 2, "last_date": last[muscle],
            "full_in_hours": max(1, math.ceil(hours_to_full)),
        })
    return sorted(rows, key=lambda row: (row["charge"], row["muscle"]))


def home(db: Session, user: User, plan_id: UUID | None) -> dict:
    today = berlin_today()
    now = datetime.now(timezone.utc)
    history = completed_forge_workouts(db, user.id)  # newest first, every completed session

    done_today = []
    for workout in [item for item in history if item["local_date"] == today.isoformat()]:
        prior_best: dict[tuple, float] = {}
        for earlier in history:
            if earlier["start_time"] >= workout["start_time"]:
                continue
            for exercise in earlier.get("exercises", []):
                for item in _working(exercise):
                    value = _e1rm(item.get("weight_kg"), item.get("reps"))
                    if value:
                        prior_best[_key(exercise)] = max(prior_best.get(_key(exercise), 0.0), value)
        done_today.append({
            "id": workout["id"], "name": workout["title"], "volume_kg": round(_volume(workout)),
            "sets": sum(len(_working(exercise)) for exercise in workout.get("exercises", [])),
            "minutes": round(workout.get("duration_min") or 0), "records": _records_in(workout, prior_best),
        })

    return {
        "today": today.isoformat(),
        "plan": _plan_targets(db, user, plan_id, history, today) if plan_id else None,
        "done_today": done_today,
        "recovery": _recovery(history, now),
    }

