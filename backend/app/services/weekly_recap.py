"""Weekly recap: in the night to Monday the past week (Monday to Sunday) becomes a story for the app.

Division of labour:

* Python computes every number (training, records, muscle volume, food facts, weight trend, energy
  balance) and decides which goal changes are allowed at all and by how much.
* The LLM only writes: the headline, which three facts open the story, an everyday object as
  weight comparison, the coach's insights, the reasons for the allowed proposals, focus points and
  an updated long-term dossier. Everything it returns is validated; without it the recap still
  works with plain texts.

The payload matches the frontend contract in ``frontend/src/components/recap/types.ts``.

Run for every account (Dokploy schedule, Monday 03:30 Europe/Berlin)::

    python -m app.services.weekly_recap [--week 2026-11-23] [--username NAME] [--force]
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import math
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    CoachDossier, ForgeProgramRoutine, ForgeTrainingProgram, MonthlyRecap, NutritionEntry, NutritionMealSlot, ProfileGoal, User,
    WeeklyRecap, WeightEntry,
)
from app.services import day_notes, energy_balance, nutrition_native, profile_goals
from app.services.ai_service import _canonical_forge_muscle, _clean_json, _openai_client
from app.services.analytics_tools import LANDMARKS, _corridor
from app.services.forge_session_adapter import completed_forge_workouts
from app.services.nutrition_native import berlin_today

log = logging.getLogger(__name__)

BERLIN = ZoneInfo("Europe/Berlin")
MUSCLE_LABELS = {
    "Chest": "Brust", "Back": "Rücken", "Lats": "Latissimus", "Traps": "Trapez", "Shoulders": "Schultern",
    "Biceps": "Bizeps", "Triceps": "Trizeps", "Quadriceps": "Quadrizeps", "Hamstrings": "Beinbeuger",
    "Glutes": "Gesäß", "Calves": "Waden", "Abs": "Bauch",
}
MONTHS = ("Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez.")
# A day within ±10 % of the calorie goal counts as on target (same rule as the app).
ON_TARGET = 0.10
# Guard rails for calorie proposals.
KCAL_FLOOR = 1400
MAX_STEP = {"high": 150, "medium": 100}
MIN_STEP = 100
ADHERENCE_GAP = 150
# Fastest pace a goal may ask for, as share of body weight per week.
MAX_LOSS_SHARE, MAX_GAIN_SHARE = 0.01, 0.005
# Comparison objects when the LLM gives none or repeats one (name, plural, kg).
FALLBACK_OBJECTS = (
    ("Kleinwagen", "Kleinwagen", 1200), ("Konzertflügel", "Konzertflügel", 480), ("Eisbär", "Eisbären", 450),
    ("Waschmaschine", "Waschmaschinen", 75), ("Kühlschrank", "Kühlschränke", 70), ("Pferd", "Pferde", 550),
    ("Elefantenbaby", "Elefantenbabys", 100), ("Bierfass", "Bierfässer", 60), ("Motorrad", "Motorräder", 200),
)
LLM_TIMEOUT_S = 150


# ── formatting ───────────────────────────────────────────────────────────────────

def _de(value: float, decimals: int = 0) -> str:
    """German number with a real minus: 21.840 / −0,34."""
    text = f"{abs(value):,.{decimals}f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return ("−" if value < 0 and round(abs(value), decimals) != 0 else "") + text


def _signed(value: float, decimals: int = 0) -> str:
    return ("+" if round(value, decimals) > 0 else "±" if round(value, decimals) == 0 else "") + _de(value, decimals)


def _short_date(day: date) -> str:
    return f"{day.day}. {MONTHS[day.month - 1]}"


def _food_name(name: str) -> str:
    """'Skyr natur, Magerstufe' → 'Skyr natur': the part a person would say."""
    short = name.split(",")[0].split("(")[0].strip() or name.strip()
    return short if len(short) <= 24 else short[:23].rstrip() + "…"


def last_full_week(today: date) -> date:
    """Monday of the last complete Monday-to-Sunday week before ``today``."""
    return today - timedelta(days=today.weekday() + 7)


# ── training ─────────────────────────────────────────────────────────────────────

def _working_sets(exercise: dict) -> list[dict]:
    return [item for item in exercise.get("sets", []) if item.get("type") != "warmup"]


def _e1rm(weight: Any, reps: Any) -> float | None:
    if not isinstance(weight, (int, float)) or not isinstance(reps, int) or weight <= 0 or not 1 <= reps <= 12:
        return None
    return float(weight) if reps == 1 else weight * (1 + reps / 30)


def _volume(workouts: list[dict]) -> float:
    return sum(
        item["weight_kg"] * item["reps"]
        for workout in workouts for exercise in workout.get("exercises", []) for item in _working_sets(exercise)
        if isinstance(item.get("weight_kg"), (int, float)) and item["weight_kg"] > 0 and isinstance(item.get("reps"), int) and item["reps"] > 0
    )


def _planned_sessions(db: Session, user_id, start: date, trained: int) -> int:
    """Sessions the week was meant to have: the weekly schedule, or the usual count of the four weeks before."""
    program = (db.query(ForgeTrainingProgram)
               .filter(ForgeTrainingProgram.user_id == user_id, ForgeTrainingProgram.is_active.is_(True))
               .order_by(ForgeTrainingProgram.created_at.desc()).first())
    if program is not None and program.mode == "weekly":
        routines = db.query(ForgeProgramRoutine).filter(ForgeProgramRoutine.program_id == program.id).all()
        scheduled = sum(len(set(routine.weekdays or [])) for routine in routines)
        if scheduled:
            return scheduled
    before = completed_forge_workouts(db, user_id, since=start - timedelta(days=28), until=start - timedelta(days=1))
    usual = round(len({workout["local_date"] for workout in before}) / 4)
    return max(trained, usual)


def _training(db: Session, user: User, start: date, end: date) -> tuple[dict, list[dict]]:
    workouts = completed_forge_workouts(db, user.id, since=start, until=end, newest_first=False)
    sessions: dict[str, list[str]] = defaultdict(list)
    for workout in workouts:
        sessions[workout["local_date"]].append(workout["title"])
    days = []
    for offset in range(7):
        day = (start + timedelta(days=offset)).isoformat()
        days.append({"date": day, "session": " + ".join(sessions[day]) if sessions.get(day) else None})
    trained = sum(1 for day in days if day["session"])
    previous = completed_forge_workouts(db, user.id, since=start - timedelta(days=7), until=start - timedelta(days=1))
    return {
        "days": days,
        "planned": _planned_sessions(db, user.id, start, trained),
        "volume_kg": round(_volume(workouts)),
        "previous_volume_kg": round(_volume(previous)) if previous else None,
        "minutes": round(sum(workout.get("duration_min") or 0 for workout in workouts)),
        "comparison": None,
    }, workouts


def _records(db: Session, user: User, start: date, workouts: list[dict]) -> list[dict]:
    """Exercises whose best estimated 1RM this week beats every earlier session (same machine profile)."""
    key = lambda exercise: (exercise.get("exercise_id") or str(exercise.get("title", "")).casefold(), exercise.get("machine_profile") or "")  # noqa: E731
    before: dict[tuple, float] = {}
    for workout in completed_forge_workouts(db, user.id, until=start - timedelta(days=1), newest_first=False):
        for exercise in workout.get("exercises", []):
            for item in _working_sets(exercise):
                value = _e1rm(item.get("weight_kg"), item.get("reps"))
                if value:
                    before[key(exercise)] = max(before.get(key(exercise), 0.0), value)
    best: dict[tuple, dict] = {}
    for workout in workouts:
        for exercise in workout.get("exercises", []):
            for item in _working_sets(exercise):
                value = _e1rm(item.get("weight_kg"), item.get("reps"))
                if value and value > best.get(key(exercise), {}).get("e1rm", 0):
                    best[key(exercise)] = {"e1rm": value, "weight": item["weight_kg"], "reps": item["reps"], "title": exercise["title"]}
    records = []
    for exercise_key, top in best.items():
        previous = before.get(exercise_key)
        if previous and top["e1rm"] > previous + 0.05:
            records.append({
                "exercise": top["title"], "weight_kg": top["weight"], "reps": top["reps"],
                "e1rm_kg": round(top["e1rm"], 1), "previous_e1rm_kg": round(previous, 1),
                "_gain": (top["e1rm"] - previous) / previous,
            })
    records.sort(key=lambda record: -record["_gain"])
    return [{k: v for k, v in record.items() if k != "_gain"} for record in records[:3]]


def _muscles(workouts: list[dict], weeks: float = 1.0) -> list[dict]:
    """Effective sets per week and muscle group (primary 1, secondary 0.5) for every group with landmarks."""
    if not workouts:
        return []
    sets: dict[str, float] = defaultdict(float)
    for workout in workouts:
        for exercise in workout.get("exercises", []):
            count = len(_working_sets(exercise))
            if not count:
                continue
            primary = _canonical_forge_muscle(exercise.get("muscle_group"), fallback="Other")
            sets[primary] += count
            for secondary in exercise.get("secondary_muscle_groups") or []:
                name = _canonical_forge_muscle(secondary, fallback="")
                if name and name != primary:
                    sets[name] += 0.5 * count
    return [
        {"muscle": MUSCLE_LABELS.get(muscle, muscle), "sets": round(sets.get(muscle, 0.0) / weeks * 2) / 2,
         "mev": mev, "mav_low": mav_low, "mav_high": mav_high}
        for muscle, (mev, mav_low, mav_high, _mrv) in LANDMARKS.items()
    ]


# ── food ─────────────────────────────────────────────────────────────────────────

def _nutrition(db: Session, user: User, start: date, end: date, weight_kg: float | None) -> tuple[dict, dict]:
    rows = nutrition_native.nutrition_range(db, user, start, end)["days"]
    complete = [row for row in rows if row["complete"]]
    target = next((row["goals"]["calories"] for row in reversed(rows) if row["goals"]["calories"] > 0), 0)
    protein_target = next((row["goals"]["protein"] for row in reversed(rows) if row["goals"]["protein"] > 0), 0)
    average = sum(row["calories"] for row in complete) / len(complete) if complete else 0.0
    protein = sum(row["protein"] for row in complete) / len(complete) if complete else 0.0
    on_target = sum(1 for row in complete if target and abs(row["calories"] - target) <= target * ON_TARGET)
    nutrition = {
        "days": [round(row["calories"]) if row["complete"] else None for row in rows],
        "target_kcal": round(target),
        "avg_kcal": round(average),
        "protein_g": round(protein),
        "protein_per_kg": round(protein / weight_kg, 1) if weight_kg else 0.0,
    }
    extra = {
        "complete_days": len(complete),
        "incomplete_days": sum(1 for row in rows if row["logged"] and not row["complete"]),
        "on_target_days": on_target,
        "protein_target_g": protein_target,
        "day_kcal": {row["date"]: round(row["calories"]) for row in rows},
    }
    return nutrition, extra


def _food(db: Session, user_id, start: date, end: date) -> dict | None:
    entries = db.query(NutritionEntry).filter(NutritionEntry.user_id == user_id, NutritionEntry.date >= start, NutritionEntry.date <= end).all()
    if not entries:
        return None
    slots = {slot.id: slot.name for slot in db.query(NutritionMealSlot).filter(NutritionMealSlot.user_id == user_id).all()}
    foods: dict[tuple, dict] = {}
    meals: dict[tuple, float] = defaultdict(float)
    latest: tuple[int, NutritionEntry, datetime] | None = None
    for entry in entries:
        food = foods.setdefault((entry.source, entry.source_id), {"name": _food_name(entry.name), "times": 0, "kcal": 0.0, "protein": 0.0})
        food["times"] += 1
        food["kcal"] += entry.kcal or 0.0
        food["protein"] += entry.protein or 0.0
        meals[(entry.date, slots.get(entry.slot_id, "Snack") if entry.slot_id else "Snack")] += entry.kcal or 0.0
        if entry.logged_at is not None:
            local = entry.logged_at.astimezone(BERLIN)
            # Minutes into the diary day; an entry after midnight for the day before counts as later.
            minutes = (local.date() - entry.date).days * 1440 + local.hour * 60 + local.minute
            if latest is None or minutes > latest[0]:
                latest = (minutes, entry, local)

    earlier = {
        (source, source_id) for source, source_id in db.query(NutritionEntry.source, NutritionEntry.source_id)
        .filter(NutritionEntry.user_id == user_id, NutritionEntry.date < start).distinct().all()
    }
    dates = {row[0] for row in db.query(NutritionEntry.date).filter(NutritionEntry.user_id == user_id, NutritionEntry.date <= end).distinct().all()}
    streak, cursor = 0, end
    while cursor in dates:
        streak += 1
        cursor -= timedelta(days=1)

    top = sorted(foods.values(), key=lambda food: (-food["times"], -food["kcal"]))[:5]
    (meal_day, meal_name), meal_kcal = max(meals.items(), key=lambda item: item[1])
    protein = max(foods.values(), key=lambda food: food["protein"])
    return {
        "top_foods": [{"name": food["name"], "times": food["times"], "kcal": round(food["kcal"])} for food in top],
        "biggest_meal": {"meal": meal_name, "date": meal_day.isoformat(), "kcal": round(meal_kcal)},
        "protein_source": {"name": protein["name"], "protein_g": round(protein["protein"])} if protein["protein"] > 0 else None,
        "latest_entry": {"name": _food_name(latest[1].name), "date": latest[1].date.isoformat(), "time": latest[2].strftime("%H:%M")} if latest else None,
        "new_foods": len(set(foods) - earlier),
        "streak_days": streak,
        "week_kcal": round(sum(entry.kcal or 0.0 for entry in entries)),
    }


# ── body ─────────────────────────────────────────────────────────────────────────

def _weight(days: list[energy_balance.Day], end: date, profile: ProfileGoal | None) -> dict:
    """Last eight weeks of morning weights with a smoothed line, the pace and the way to the goal."""
    trend_value: float | None = None
    smoothed: dict[date, float] = {}
    for day in days:
        if day.day > end:
            break
        if day.weight_kg is not None:
            trend_value = day.weight_kg if trend_value is None else trend_value + 0.15 * (day.weight_kg - trend_value)
        if trend_value is not None:
            smoothed[day.day] = trend_value
    points = [
        {"date": day.day.isoformat(), "kg": day.weight_kg, "trend_kg": round(smoothed[day.day], 2)}
        for day in days if end - timedelta(days=55) <= day.day <= end and day.day in smoothed
    ]
    trend = energy_balance.weight_trend(days, end - timedelta(days=28), end) or energy_balance.weight_trend(days, end - timedelta(days=56), end)
    rate = trend["slope_per_day"] * 7 if trend else 0.0
    stderr = trend["slope_stderr_per_day"] * 7 if trend else 0.0
    current = trend["end_trend_kg"] if trend else (points[-1]["trend_kg"] if points else None)

    goal = planned = projection = None
    if profile is not None and profile.target_weight_kg is not None and profile.target_date is not None:
        goal = {"target_kg": profile.target_weight_kg, "target_date": profile.target_date.isoformat()}
        weeks_left = (profile.target_date - end).days / 7
        if current is not None and weeks_left >= 1:
            planned = round((profile.target_weight_kg - current) / weeks_left, 2)
        if current is not None and trend:
            corridor = _corridor(current, profile.target_weight_kg, rate, stderr, end)
            if corridor.get("earliest_date") and corridor.get("latest_date"):
                projection = {"earliest": corridor["earliest_date"], "latest": corridor["latest_date"]}
    return {
        "points": points,
        "rate_kg_per_week": round(rate, 2),
        "planned_rate_kg_per_week": planned,
        "goal": goal,
        "projection": projection,
        "_current_kg": current,
        "_trend_ok": trend is not None,
    }


def _energy(days: list[energy_balance.Day], monday_after: date, week_avg: float, actual_rate: float) -> dict:
    latest = energy_balance.weekly_estimates(days, monday_after, 12)[-1]
    if latest["tdee_kcal"] is None:
        weeks = latest["window_days"] // 7
        return {
            "intake_kcal": round(week_avg), "expenditure_kcal": None, "uncertainty_kcal": None, "confidence": None,
            "expected_rate_kg_per_week": None, "actual_rate_kg_per_week": actual_rate,
            "missing": (
                f"In den letzten {weeks} Wochen gab es {latest['complete_days']} vollständig getrackte Tage und "
                f"{latest['weigh_ins']} Wiegungen. Für eine Schätzung braucht es mindestens die Hälfte der Tage mit beidem."
            ),
        }
    expenditure = latest["smoothed_tdee_kcal"]
    return {
        "intake_kcal": round(week_avg),
        "expenditure_kcal": expenditure,
        "uncertainty_kcal": latest["smoothed_uncertainty_kcal"],
        "confidence": latest["smoothed_confidence"],
        "expected_rate_kg_per_week": round((week_avg - expenditure) * 7 / energy_balance.KCAL_PER_KG, 2) if week_avg else None,
        "actual_rate_kg_per_week": actual_rate,
        "missing": None,
    }


def _phase(profile: ProfileGoal | None, current: float | None) -> str:
    if profile is None or profile.target_weight_kg is None or current is None:
        return "maintain"
    if profile.target_weight_kg < current - 0.5:
        return "cut"
    if profile.target_weight_kg > current + 0.5:
        return "bulk"
    return "maintain"


# ── proposals (Python decides, the LLM only explains) ────────────────────────────

def _allowed_proposals(phase: str, goal, energy: dict, nutrition: dict, extra: dict, weight: dict,
                       profile: ProfileGoal | None, today: date) -> tuple[list[dict], dict]:
    """Goal changes the numbers justify, with every guard rail applied; plus flags for the coach text.

    Order of checks: enough data, then adherence (eating above the goal is not a goal problem),
    then the calorie target the wanted pace needs, capped per week; a pace that cannot be reached
    safely moves the target date instead.
    """
    flags: dict[str, Any] = {"phase": phase}
    expenditure, confidence = energy["expenditure_kcal"], energy["confidence"]
    if goal is None:
        flags["no_change_reason"] = "no_calorie_goal"
        return [], flags
    if expenditure is None or confidence not in MAX_STEP or extra["complete_days"] < 5:
        flags["no_change_reason"] = "data_too_thin"
        return [], flags
    average = nutrition["avg_kcal"]
    if average - goal.kcal > ADHERENCE_GAP:
        flags["adherence_gap_kcal"] = round(average - goal.kcal)
        flags["no_change_reason"] = "eating_above_goal"
        return [], flags

    current = weight["_current_kg"]
    if profile is None or profile.target_weight_kg is None or current is None:
        # Without a weight goal there is no pace to steer towards.
        flags["no_change_reason"] = "no_weight_goal"
        return [], flags
    # pace_capped: the date asks for a faster pace than is healthy. The weekly step limit is not a reason
    # to move the date: it only spreads a large correction over several weeks.
    desired, pace_capped = 0.0, False
    if phase != "maintain":
        weeks_left = (profile.target_date - today).days / 7 if profile.target_date is not None else 0
        if weeks_left < 1:
            flags["no_change_reason"] = "target_date_missing_or_passed"
            return [], flags
        needed = (profile.target_weight_kg - current) / weeks_left
        low, high = (-MAX_LOSS_SHARE * current, 0.0) if phase == "cut" else (0.0, MAX_GAIN_SHARE * current)
        desired = min(max(needed, low), high)
        pace_capped = abs(desired - needed) > 0.01
    flags["wanted_rate_kg_per_week"] = round(desired, 2)

    proposals: list[dict] = []
    needed_kcal = expenditure + desired * energy_balance.KCAL_PER_KG / 7
    floor_hit = needed_kcal < KCAL_FLOOR
    delta = max(needed_kcal, KCAL_FLOOR) - goal.kcal
    if abs(delta) >= MIN_STEP and not (delta < 0 and goal.kcal <= KCAL_FLOOR):
        cap = MAX_STEP[confidence]
        step = round(max(-cap, min(cap, delta)) / 50) * 50
        new_kcal = max(goal.kcal + step, KCAL_FLOOR)
        if new_kcal != goal.kcal:
            proposals.append({
                "id": "kcal", "kind": "kcal", "label": "Kalorienziel pro Tag",
                "from": _de(goal.kcal), "to": _de(new_kcal), "from_value": round(goal.kcal), "to_value": round(new_kcal),
                "facts": {
                    "expenditure_kcal": expenditure, "uncertainty_kcal": energy["uncertainty_kcal"], "confidence": confidence,
                    "wanted_rate_kg_per_week": round(desired, 2), "actual_rate_kg_per_week": weight["rate_kg_per_week"],
                    "kcal_for_wanted_rate": round(needed_kcal), "max_change_per_week_kcal": cap,
                    "more_steps_may_follow": abs(max(needed_kcal, KCAL_FLOOR) - new_kcal) >= MIN_STEP,
                    "kcal_floor": KCAL_FLOOR, "avg_intake_kcal": average,
                },
            })

    if (pace_capped or floor_hit) and phase != "maintain":
        # The pace that is actually possible: the healthy maximum, or what the calorie floor allows.
        reachable = (KCAL_FLOOR - expenditure) * 7 / energy_balance.KCAL_PER_KG if floor_hit else desired
        distance = profile.target_weight_kg - current
        if reachable * distance > 0 and abs(reachable) >= 0.1:
            new_date = today + timedelta(days=round(distance / reachable * 7))
            if abs((new_date - profile.target_date).days) >= 14:
                proposals.append({
                    "id": "target_date", "kind": "target_date", "label": "Zieldatum",
                    "from": _short_date(profile.target_date), "to": _short_date(new_date),
                    "from_value": profile.target_date.isoformat(), "to_value": new_date.isoformat(),
                    "facts": {"reachable_rate_kg_per_week": round(reachable, 2), "distance_kg": round(distance, 1),
                              "target_weight_kg": profile.target_weight_kg,
                              "why": "kcal_floor" if floor_hit else "healthy_pace_limit"},
                })
    if not proposals:
        flags["no_change_reason"] = "goals_fit"
    return proposals, flags


def _goal_history(db: Session, user: User, today: date) -> list[dict]:
    """The last calorie targets with the day they started, so the LLM sees how recent a change is."""
    goals = nutrition_native.load_goals(db, user.id)[-4:]
    return [{"valid_from": goal.valid_from.isoformat(), "kcal": round(goal.kcal), "protein": round(goal.protein),
             "days_ago": (today - goal.valid_from).days} for goal in goals]


# ── hooks and comparison ─────────────────────────────────────────────────────────

def _hook_candidates(training: dict, records: list[dict], nutrition: dict, extra: dict, food: dict | None, weight: dict) -> list[dict]:
    trained = sum(1 for day in training["days"] if day["session"])
    candidates = []
    if training["planned"] or trained:
        candidates.append({"id": "trainings", "value": f"{trained} von {training['planned']}", "about": "Trainings geschafft"})
    if training["volume_kg"]:
        candidates.append({"id": "volume", "value": f"{_de(training['volume_kg'])} kg", "about": "Gesamtgewicht bewegt"})
        candidates.append({"id": "comparison", "value": "(Anzahl deines Vergleichsobjekts)", "about": "das bewegte Gewicht als Anzahl deines Vergleichsobjekts"})
    for index, record in enumerate(records):
        candidates.append({"id": f"record_{index}", "value": f"{_signed(record['e1rm_kg'] - record['previous_e1rm_kg'], 1)} kg",
                           "about": f"mehr geschätztes Maximum: {record['exercise']}"})
    if food and food["top_foods"]:
        top = food["top_foods"][0]
        candidates.append({"id": "top_food", "value": f"{top['times']}×", "about": f"am häufigsten getrackt: {top['name']}"})
    if extra["complete_days"]:
        candidates.append({"id": "on_target", "value": f"{extra['on_target_days']} von {extra['complete_days']}", "about": "getrackten Tagen im Kalorienziel"})
    if weight["_trend_ok"]:
        candidates.append({"id": "weight_rate", "value": f"{_signed(weight['rate_kg_per_week'], 2)} kg", "about": "Gewichtstrend pro Woche"})
    if food and food["streak_days"] >= 7:
        candidates.append({"id": "streak", "value": f"{food['streak_days']} Tage", "about": "am Stück getrackt"})
    if nutrition["protein_per_kg"]:
        candidates.append({"id": "protein", "value": f"{_de(nutrition['protein_per_kg'], 1)} g", "about": "Protein pro Kilo Körpergewicht am Tag"})
    if food and food["latest_entry"] and food["latest_entry"]["time"] >= "21:00":
        candidates.append({"id": "late_snack", "value": food["latest_entry"]["time"], "about": f"spätester Snack: {food['latest_entry']['name']}"})
    if food and food["new_foods"] >= 3:
        candidates.append({"id": "new_foods", "value": str(food["new_foods"]), "about": "neue Lebensmittel probiert"})
    return candidates


def _comparison(written: Any, volume: float, used: set[str]) -> dict | None:
    """The LLM's object if plausible and new, otherwise the first unused fallback object."""
    if volume <= 0:
        return None
    options = []
    if isinstance(written, dict):
        singular, plural, unit = written.get("singular"), written.get("plural"), written.get("unit_kg")
        if isinstance(singular, str) and isinstance(plural, str) and isinstance(unit, (int, float)) and not isinstance(unit, bool):
            options.append((singular.strip()[:30], plural.strip()[:30], float(unit)))
    options.extend(FALLBACK_OBJECTS)
    for singular, plural, unit in options:
        count = round(volume / unit) if unit > 0 else 0
        if singular and plural and 0.5 <= unit <= 200_000 and 1 <= count <= 9999 and singular.casefold() not in used:
            return {"count": count, "singular": singular, "plural": plural, "unit_kg": round(unit, 1) if unit < 10 else round(unit)}
    return None


# ── memory ───────────────────────────────────────────────────────────────────────

def _previous_recaps(db: Session, user_id, week_start: date, limit: int = 8) -> list[WeeklyRecap]:
    return (db.query(WeeklyRecap).filter(WeeklyRecap.user_id == user_id, WeeklyRecap.week_start < week_start)
            .order_by(WeeklyRecap.week_start.desc()).limit(limit).all())


def _memory_line(recap: WeeklyRecap) -> dict:
    payload, facts = recap.payload or {}, recap.facts or {}
    decisions = recap.decisions or {}
    return {
        "week_start": recap.week_start.isoformat(),
        "headline": payload.get("headline"),
        "avg_kcal": (payload.get("nutrition") or {}).get("avg_kcal"),
        "target_kcal": (payload.get("nutrition") or {}).get("target_kcal"),
        "weight_rate_kg_per_week": (payload.get("weight") or {}).get("rate_kg_per_week"),
        "expenditure_kcal": (payload.get("energy") or {}).get("expenditure_kcal"),
        "trainings": sum(1 for day in (payload.get("training") or {}).get("days", []) if day.get("session")),
        "coach": [item.get("title") for item in payload.get("coach", [])],
        "proposals": [
            {"label": proposal.get("label"), "from": proposal.get("from"), "to": proposal.get("to"),
             "decision": (decisions.get(proposal.get("id")) or {}).get("decision", "open")}
            for proposal in facts.get("allowed_proposals", [])
        ],
        "flags": facts.get("flags"),
    }


# ── LLM ──────────────────────────────────────────────────────────────────────────

SYSTEM_PROMPT = """You write the weekly recap of Forge, a personal training and nutrition coach app, in German (informal "du").
The app plays it like a story (similar to Spotify Wrapped); you only write the words, all numbers are given.

Rules:
- Never invent numbers, dates or foods. Use only what the context contains. Round as given.
- Tone: direct, warm, a bit witty, never cheesy. No emojis, no exclamation marks in series, no medical claims.
- Use the memory: previous_recaps, dossier and the decisions on earlier proposals. Refer to patterns across weeks when they are real
  (e.g. "das dritte Wochenende in Folge"). Respect declined proposals and the reasons in the dossier.
- Day notes and training notes explain outliers (illness, restaurant, stress); use them.
- Proposals: you may only explain allowed_proposals; you cannot change or add numbers. Write why, using their facts.
  If allowed_proposals is empty, flags.no_change_reason says why: data_too_thin (say what data is missing), eating_above_goal
  (the gap is adherence, not the goal; say so kindly and concretely), goals_fit, no_calorie_goal, no_weight_goal,
  target_date_missing_or_passed (suggest setting a new date in the profile).
- You judge whether an allowed proposal is the right step now. Withhold it (withhold) when acting would be premature, e.g. the
  calorie goal changed less than about two weeks ago (goal_history) so its effect cannot show yet, day notes explain the
  deviation (illness, holiday, travel), or the trend only just turned. Otherwise keep it. Never withhold without a concrete reason.
- Training is insight only: never propose plan changes. A muscle under its minimum for several weeks may be a focus point.

Return one JSON object:
{
  "headline": "one sentence about the most interesting thing of the week, max 60 characters",
  "hooks": [{"fact_id": "id from hook_candidates", "label": "text shown right after the value, max 48 characters"}],
  "comparison": {"singular": "Eisbär", "plural": "Eisbären", "unit_kg": 450},
  "coach": [{"title": "max 70 characters", "body": "max 320 characters"}],
  "proposal_reasons": {"<proposal id>": "why, max 300 characters"},
  "withhold": {"<proposal id>": "only if you hold a proposal back: the concrete reason in German, max 200 characters"},
  "focus": ["concrete action for the coming week, max 140 characters"],
  "dossier": "updated long-term memory in German, max 1500 characters"
}
- hooks: exactly 3 different fact_ids, the most surprising first. The label continues the value, e.g. value "49" + label
  "Eisbären gestemmt". For fact_id "comparison" the value is the count of your comparison object.
- comparison: a new, fun everyday object or animal with a realistic weight per piece, German singular and plural, no brands,
  never one from used_comparisons. The app shows: "<total> kg bewegt. Das sind <count> <plural>".
- coach: 2 or 3 insights, each with a concrete cause or pattern, not a summary of the numbers.
- focus: 1 to 3 points.
- dossier: keep what is still true, add new patterns (eating rhythm, weekends, what moved the weight, how the user reacts to
  proposals and why), drop what is outdated. Facts only, short lines.
"""


async def _write_texts(context: dict, system_prompt: str = SYSTEM_PROMPT) -> dict | None:
    try:
        client = _openai_client()
        response = await asyncio.wait_for(client.chat.completions.create(
            model=settings.recap_model or settings.openai_model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": json.dumps(context, ensure_ascii=False, default=str)},
            ],
            response_format={"type": "json_object"},
            extra_body={"reasoning": {"effort": settings.openai_reasoning_effort}},
        ), timeout=LLM_TIMEOUT_S)
        written = json.loads(_clean_json(response.choices[0].message.content or ""))
        return written if isinstance(written, dict) else None
    except Exception:  # noqa: BLE001 - the recap must still be created without texts
        log.exception("Weekly recap texts could not be written")
        return None


def _text(value: Any, limit: int) -> str:
    """Whitespace-normalised text; too long ones end at the last full sentence or word, never mid-word."""
    if not isinstance(value, str):
        return ""
    text = " ".join(value.split())
    if len(text) <= limit:
        return text
    cut = text[:limit]
    sentence = max(cut.rfind(". "), cut.rfind("? "), cut.rfind("! "))
    if sentence >= limit * 0.6:
        return cut[:sentence + 1]
    return cut[:cut.rfind(" ")].rstrip(",;:–-") + "…" if " " in cut else cut


def _hooks(written: Any, candidates: list[dict], comparison: dict | None) -> list[dict]:
    by_id = {candidate["id"]: candidate for candidate in candidates}
    hooks, used = [], set()
    for item in written if isinstance(written, list) else []:
        if not isinstance(item, dict):
            continue
        fact_id, label = item.get("fact_id"), _text(item.get("label"), 48)
        if fact_id in by_id and fact_id not in used and label:
            if fact_id == "comparison":
                if not comparison:
                    continue
                value = _de(comparison["count"])
            else:
                value = by_id[fact_id]["value"]
            hooks.append({"value": value, "label": label})
            used.add(fact_id)
        if len(hooks) == 3:
            return hooks
    for candidate in candidates:
        if len(hooks) == 3:
            break
        if candidate["id"] not in used and candidate["id"] != "comparison":
            hooks.append({"value": candidate["value"], "label": candidate["about"]})
    return hooks


NO_CHANGE_TEXT = {
    "data_too_thin": "Deine Ziele bleiben, bis dein Verbrauch sicher geschätzt ist. Vorher wäre jede Anpassung geraten.",
    "eating_above_goal": "Dein Ziel bleibt. Du lagst im Schnitt {gap} kcal am Tag darüber, daran liegt es gerade, nicht am Ziel.",
    "goals_fit": "Deine Ziele passen zu dem, was dein Körper gerade macht. Es bleibt alles, wie es ist.",
    "no_calorie_goal": "Du hast noch kein Kalorienziel. Leg eins in deinem Profil fest, dann kann ich es mitsteuern.",
    "no_weight_goal": "Ohne Gewichtsziel gibt es nichts nachzusteuern. Leg im Profil fest, wohin du willst.",
    "target_date_missing_or_passed": "Dein Zieldatum fehlt oder ist vorbei. Setz im Profil ein neues, dann plane ich das Tempo.",
}

FALLBACK_REASONS = {
    "kcal": "Dein Verbrauch und dein Gewichtstrend der letzten Wochen passen nicht mehr zu deinem Ziel. Die Änderung ist bewusst klein gehalten.",
    "target_date": "Mit einem gesunden Tempo ist dein Zielgewicht bis zum bisherigen Datum nicht erreichbar.",
}


# ── assembly ─────────────────────────────────────────────────────────────────────

def _iso_week(week_start: date) -> int:
    return week_start.isocalendar()[1]


async def generate(db: Session, user: User, week_start: date, force: bool = False) -> WeeklyRecap:
    """Build and store the recap of the week starting on ``week_start`` (a Monday)."""
    existing = db.query(WeeklyRecap).filter(WeeklyRecap.user_id == user.id, WeeklyRecap.week_start == week_start).first()
    if existing is not None and not force:
        return existing
    end = week_start + timedelta(days=6)
    monday_after = end + timedelta(days=1)
    today = berlin_today()

    profile = db.query(ProfileGoal).filter(ProfileGoal.user_id == user.id).first()
    days = energy_balance.load_days(db, user.id, monday_after - timedelta(days=energy_balance.DEFAULT_WINDOW_DAYS + 7 * 11), monday_after)
    weight = _weight(days, end, profile)
    training, workouts = _training(db, user, week_start, end)
    records = _records(db, user, week_start, workouts)
    nutrition, extra = _nutrition(db, user, week_start, end, weight["_current_kg"])
    food = _food(db, user.id, week_start, end)
    energy = _energy(days, monday_after, nutrition["avg_kcal"], weight["rate_kg_per_week"])
    phase = _phase(profile, weight["_current_kg"])
    goal = nutrition_native.goal_for_day(nutrition_native.load_goals(db, user.id), today)
    proposals, flags = _allowed_proposals(phase, goal, energy, nutrition, extra, weight, profile, today)
    candidates = _hook_candidates(training, records, nutrition, extra, food, weight)

    previous = _previous_recaps(db, user.id, week_start)
    used_objects = {
        str((((recap.payload or {}).get("training") or {}).get("comparison") or {}).get("singular", "")).casefold()
        for recap in db.query(WeeklyRecap).filter(WeeklyRecap.user_id == user.id, WeeklyRecap.week_start != week_start).all()
    } - {""}
    dossier = db.get(CoachDossier, user.id)
    notes = day_notes.notes_between(db, user.id, week_start, end)
    muscles = _muscles(workouts)
    public_weight = {key: value for key, value in weight.items() if not key.startswith("_")}

    context = {
        "week": {"number": _iso_week(week_start), "start": week_start.isoformat(), "end": end.isoformat()},
        "first_name": user.first_name,
        "phase": phase,
        "weight_goal": {"target_kg": profile.target_weight_kg, "target_date": profile.target_date, "start_kg": profile.start_weight_kg,
                        "start_date": profile.start_date} if profile else None,
        "nutrition_rules": profile.nutrition_rules if profile else None,
        "numbers": {
            "training": {**training, "trained_days": sum(1 for day in training["days"] if day["session"])},
            "records": records,
            "muscles_below_minimum": [m for m in muscles if m["sets"] < m["mev"]],
            "nutrition": {**nutrition, **{k: v for k, v in extra.items() if k != "day_kcal"}, "kcal_per_day": extra["day_kcal"]},
            "food": food,
            "weight": {**{k: v for k, v in public_weight.items() if k != "points"}, "current_trend_kg": weight["_current_kg"]},
            "energy": energy,
        },
        "day_notes": {day.isoformat(): text for day, text in notes.items()},
        "training_notes": [
            {"date": workout["local_date"], "session": workout["title"], "note": workout.get("training_note"),
             "exercise_notes": [e["session_note"] for e in workout.get("exercises", []) if e.get("session_note")]}
            for workout in workouts if workout.get("training_note") or any(e.get("session_note") for e in workout.get("exercises", []))
        ],
        "hook_candidates": candidates,
        "allowed_proposals": [{key: proposal[key] for key in ("id", "label", "from", "to", "facts")} for proposal in proposals],
        "goal_history": _goal_history(db, user, today),
        "flags": flags,
        "previous_recaps": [_memory_line(recap) for recap in previous],
        "dossier": dossier.text if dossier else "",
        "used_comparisons": sorted(used_objects),
    }
    written = await _write_texts(context) or {}

    # The LLM may hold back an allowed proposal (too early after the last change, explained outlier, ...).
    withhold = written.get("withhold") if isinstance(written.get("withhold"), dict) else {}
    withheld = {p["id"]: _text(withhold.get(p["id"]), 200) for p in proposals if _text(withhold.get(p["id"]), 200)}
    if withheld:
        flags["withheld"] = withheld
        proposals = [p for p in proposals if p["id"] not in withheld]

    comparison = _comparison(written.get("comparison"), training["volume_kg"], used_objects)
    training["comparison"] = comparison
    reasons = written.get("proposal_reasons") if isinstance(written.get("proposal_reasons"), dict) else {}
    coach = [
        {"title": _text(item.get("title"), 70), "body": _text(item.get("body"), 320)}
        for item in (written.get("coach") if isinstance(written.get("coach"), list) else [])
        if isinstance(item, dict) and _text(item.get("title"), 70) and _text(item.get("body"), 320)
    ][:3]
    focus = [_text(item, 140) for item in (written.get("focus") if isinstance(written.get("focus"), list) else []) if _text(item, 140)][:3]
    trained = sum(1 for day in training["days"] if day["session"])
    payload = {
        "week": context["week"],
        "phase": phase,
        "headline": _text(written.get("headline"), 72) or f"{trained} {'Training' if trained == 1 else 'Trainings'} und eine Woche mehr Daten.",
        "hooks": _hooks(written.get("hooks"), candidates, comparison),
        "training": training,
        "records": records,
        "muscles": muscles,
        "nutrition": nutrition,
        "food": food,
        "weight": public_weight,
        "energy": energy,
        "coach": coach,
        "proposals": [
            {"id": p["id"], "kind": p["kind"], "label": p["label"], "from": p["from"], "to": p["to"],
             "reason": _text(reasons.get(p["id"]), 300) or FALLBACK_REASONS[p["kind"]]}
            for p in proposals
        ],
        "no_change": None if proposals else (next(iter(withheld.values()), None) or NO_CHANGE_TEXT.get(flags.get("no_change_reason", ""), "").format(gap=_de(flags.get("adherence_gap_kcal", 0))) or None),
        "focus": focus,
    }
    facts = {"allowed_proposals": proposals, "flags": flags, "hook_candidates": candidates, "texts_written": bool(written)}

    recap = existing or WeeklyRecap(user_id=user.id, week_start=week_start)
    recap.payload, recap.facts, recap.model = payload, facts, (settings.recap_model or settings.openai_model) if written else None
    if existing is None:
        recap.decisions = {}
        db.add(recap)
    new_dossier = _text(written.get("dossier"), 1500) if isinstance(written.get("dossier"), str) else ""
    if new_dossier:
        if dossier is None:
            db.add(CoachDossier(user_id=user.id, text=new_dossier))
        else:
            dossier.text = new_dossier
    db.commit()
    db.refresh(recap)
    return recap


# ── reading and decisions ────────────────────────────────────────────────────────

class RecapError(ValueError):
    """A decision that cannot be applied (already decided, goal changed meanwhile)."""


def serialize(recap: WeeklyRecap) -> dict:
    return {
        "id": str(recap.id),
        "kind": "week",
        "period_start": recap.week_start.isoformat(),
        "seen": recap.seen_at is not None,
        "decisions": {key: value.get("decision") for key, value in (recap.decisions or {}).items()},
        "recap": recap.payload,
    }


def summary(recap: WeeklyRecap) -> dict:
    payload = recap.payload or {}
    return {
        "id": str(recap.id),
        "kind": "week",
        "period_start": recap.week_start.isoformat(),
        "label": f"Woche {(payload.get('week') or {}).get('number', '')}",
        "headline": payload.get("headline"),
        "seen": recap.seen_at is not None,
    }


def decide(db: Session, user: User, recap: WeeklyRecap, proposal_id: str, accepted: bool) -> WeeklyRecap:
    """Apply (or keep) one proposal of a recap; the goal must still be what the proposal started from."""
    proposal = next((item for item in (recap.facts or {}).get("allowed_proposals", []) if item["id"] == proposal_id), None)
    if proposal is None:
        raise RecapError("Diesen Vorschlag gibt es nicht.")
    if proposal_id in (recap.decisions or {}):
        raise RecapError("Über diesen Vorschlag hast du schon entschieden.")
    if accepted:
        if proposal["kind"] == "kcal":
            goal = nutrition_native.goal_for_day(nutrition_native.load_goals(db, user.id), berlin_today())
            if goal is None or round(goal.kcal) != proposal["from_value"]:
                raise RecapError("Dein Kalorienziel wurde inzwischen geändert. Der Vorschlag passt nicht mehr.")
            # Calories move through carbohydrates; protein and fat stay where they are.
            carbs = max(0.0, goal.carbs + (proposal["to_value"] - proposal["from_value"]) / 4)
            profile_goals.set_goals(db, user, {"kcal": proposal["to_value"], "carbs": round(carbs)})
        elif proposal["kind"] == "target_date":
            profile = db.query(ProfileGoal).filter(ProfileGoal.user_id == user.id).first()
            if profile is None or profile.target_date is None or profile.target_date.isoformat() != proposal["from_value"]:
                raise RecapError("Dein Zieldatum wurde inzwischen geändert. Der Vorschlag passt nicht mehr.")
            profile_goals.set_goals(db, user, {"target_date": date.fromisoformat(proposal["to_value"])})
    recap.decisions = {**(recap.decisions or {}), proposal_id: {
        "decision": "accepted" if accepted else "kept", "at": datetime.now(timezone.utc).isoformat(),
    }}
    db.commit()
    db.refresh(recap)
    return recap


def coach_tool_recaps(db: Session, user: User, args: dict) -> dict:
    """Read tool for the Coach chat and MCP: the last weekly recaps with decisions, plus the dossier."""
    limit = args.get("limit") if isinstance(args.get("limit"), int) and not isinstance(args.get("limit"), bool) else 6
    recaps = (db.query(WeeklyRecap).filter(WeeklyRecap.user_id == user.id)
              .order_by(WeeklyRecap.week_start.desc()).limit(max(1, min(limit, 26))).all())
    dossier = db.get(CoachDossier, user.id)
    months = (db.query(MonthlyRecap).filter(MonthlyRecap.user_id == user.id)
              .order_by(MonthlyRecap.month_start.desc()).limit(3).all())
    return {
        "recaps": [{**_memory_line(recap), "focus": (recap.payload or {}).get("focus", []),
                    "coach_insights": (recap.payload or {}).get("coach", [])} for recap in recaps],
        "monthly_recaps": [
            {"month_start": recap.month_start.isoformat(), "headline": (recap.payload or {}).get("headline"),
             "coach_insights": (recap.payload or {}).get("coach", []), "focus": (recap.payload or {}).get("focus", []),
             "retention": (recap.payload or {}).get("retention"), "metabolism_adaptation": ((recap.payload or {}).get("metabolism") or {}).get("adaptation"),
             "decisions": {key: value.get("decision") for key, value in (recap.decisions or {}).items()}}
            for recap in months
        ],
        "dossier": dossier.text if dossier else None,
    }


# ── batch run ────────────────────────────────────────────────────────────────────

def _has_data(db: Session, user_id, start: date, end: date) -> bool:
    if db.query(NutritionEntry.id).filter(NutritionEntry.user_id == user_id, NutritionEntry.date >= start, NutritionEntry.date <= end).first():
        return True
    if db.query(WeightEntry.id).filter(WeightEntry.user_id == user_id, WeightEntry.date >= start, WeightEntry.date <= end).first():
        return True
    return bool(completed_forge_workouts(db, user_id, since=start, until=end, limit=1))


async def run(week_start: date | None = None, username: str | None = None, force: bool = False) -> int:
    from app.database import SessionLocal

    week_start = week_start or last_full_week(berlin_today())
    if week_start.weekday() != 0:
        raise ValueError("week_start must be a Monday")
    end = week_start + timedelta(days=6)
    created = 0
    db = SessionLocal()
    try:
        query = db.query(User)
        if username:
            query = query.filter(User.username == username)
        for user in query.all():
            if not _has_data(db, user.id, week_start, end):
                continue
            try:
                await generate(db, user, week_start, force=force)
                created += 1
                log.info("Weekly recap %s for %s", week_start, user.id)
            except Exception:  # noqa: BLE001 - one account must not stop the others
                db.rollback()
                log.exception("Weekly recap failed for %s", user.id)
    finally:
        db.close()
    return created


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    parser = argparse.ArgumentParser(description="Create the weekly recaps of the last full week.")
    parser.add_argument("--week", type=date.fromisoformat, help="Monday of the week (default: last full week)")
    parser.add_argument("--username")
    parser.add_argument("--force", action="store_true", help="Rebuild an existing recap (keeps decisions)")
    arguments = parser.parse_args()
    count = asyncio.run(run(arguments.week, arguments.username, arguments.force))
    print(f"{count} recap(s) created or kept")
