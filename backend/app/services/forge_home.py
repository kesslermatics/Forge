"""Training facts for the home screen: what was forged today and how charged each muscle group is
again after the last sessions.

All numbers come from completed sessions; nothing here calls an LLM.
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import User
from app.services.ai_service import _canonical_forge_muscle
from app.services.forge_session_adapter import completed_forge_workouts
from app.services.nutrition_native import berlin_today
from app.services.session_story import _best, _e1rm, _key, _volume, _working
from app.services.weekly_recap import MUSCLE_LABELS

# Fatigue per muscle group: every effective set adds load that fades exponentially. A hard session for
# one muscle (about ten sets) fills the capacity; after a day about 45 % of it is left, after two days
# about 20 %, after three about 9 %. A heuristic in line with the usual 48-72 h, not a measurement.
FATIGUE_CAPACITY_SETS = 10.0
FATIGUE_TAU_HOURS = 30.0
FULL_CHARGE = 0.90
RECOVERY_LOOKBACK_DAYS = 7
RECENT_HOURS = 48


def _records_in(workout: dict, prior_best: dict) -> int:
    count = 0
    for exercise in workout.get("exercises", []):
        best = _best(_working(exercise))
        previous = prior_best.get(_key(exercise))
        if best and best["e1rm_kg"] and previous and best["e1rm_kg"] > previous:
            count += 1
    return count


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


def home(db: Session, user: User) -> dict:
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
        "done_today": done_today,
        "recovery": _recovery(history, now),
    }

