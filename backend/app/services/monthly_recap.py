"""Monthly recap: on the first night of a month the past calendar month becomes a story for the app.

Where the weekly recap steers the calorie target week by week, the monthly one shows what only
becomes visible over weeks (strength curves, average muscle volume, body and progress photos,
whether muscle is kept while losing weight, the course of the energy expenditure, eating and
recovery patterns) and makes the strategic proposals: target date, protein target and an optional
two-week diet break. As in the weekly recap Python computes every number and decides what may be
proposed; the LLM writes the words and may hold a proposal back with a reason.

Run for every account (Dokploy schedule, 1st of the month 04:00 Europe/Berlin)::

    python -m app.services.monthly_recap [--month 2026-11] [--username NAME] [--force]
"""

from __future__ import annotations

import argparse
import asyncio
import logging
import statistics
from calendar import monthrange
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.config import settings
from app.models import CoachDossier, ForgeProgressPhoto, MonthlyRecap, NutritionGoal, ProfileGoal, User, WeeklyRecap
from app.services import analytics_tools, day_notes, energy_balance, nutrition_native, profile_goals
from app.services.forge_session_adapter import completed_forge_workouts
from app.services.nutrition_native import berlin_today
from app.services.weekly_recap import (
    MAX_LOSS_SHARE, MAX_GAIN_SHARE, RecapError, _comparison, _de, _e1rm, _food, _hooks, _memory_line, _muscles,
    _phase, _short_date, _signed, _text, _volume, _weight, _working_sets, _write_texts,
)

log = logging.getLogger(__name__)

MONTH_NAMES = ("Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember")
WEEKDAY_SHORT = ("Mo", "Di", "Mi", "Do", "Fr", "Sa", "So")
# Protein targets in g per kg body weight (Morton 2018: benefit plateaus around 1.6; higher in a deficit, Helms 2014).
PROTEIN_MIN = {"cut": 1.8, "maintain": 1.6, "bulk": 1.6}
PROTEIN_SUGGEST = {"cut": 2.0, "maintain": 1.8, "bulk": 1.8}
# A diet break is offered after this many weeks in a deficit (MATADOR: 2-week breaks; ICECAP: helps hunger and adherence).
DIET_BREAK_AFTER_WEEKS = 8
DIET_BREAK_DAYS = 14


def last_full_month(today: date) -> date:
    first = today.replace(day=1)
    return (first - timedelta(days=1)).replace(day=1)


def _month_end(month_start: date) -> date:
    return month_start.replace(day=monthrange(month_start.year, month_start.month)[1])


# ── training ─────────────────────────────────────────────────────────────────────

def _strength_curves(workouts: list[dict], limit: int = 4) -> list[dict]:
    """Best estimated 1RM per session for the most trained lifts, with the change over the month from a fitted line."""
    sessions: dict[tuple, list[tuple[date, float]]] = defaultdict(list)
    titles: dict[tuple, str] = {}
    for workout in workouts:
        day = date.fromisoformat(workout["local_date"])
        for exercise in workout.get("exercises", []):
            values = [_e1rm(item.get("weight_kg"), item.get("reps")) for item in _working_sets(exercise)]
            values = [value for value in values if value]
            if values:
                key = (exercise.get("exercise_id") or str(exercise.get("title", "")).casefold(), exercise.get("machine_profile") or "")
                sessions[key].append((day, max(values)))
                titles[key] = exercise["title"]
    curves = []
    for key, points in sorted(sessions.items(), key=lambda item: -len(item[1]))[:limit]:
        if len(points) < 3:
            continue
        first = points[0][0]
        fit = energy_balance.linreg([float((day - first).days) for day, _ in points], [value for _, value in points])
        span = (points[-1][0] - first).days
        start = fit["intercept"] if fit else points[0][1]
        end = fit["intercept"] + fit["slope"] * span if fit else points[-1][1]
        curves.append({
            "exercise": titles[key],
            "points": [{"date": day.isoformat(), "e1rm_kg": round(value, 1)} for day, value in points],
            "start_kg": round(start, 1),
            "end_kg": round(end, 1),
            "change_pct": round((end - start) / start * 100, 1) if start else 0.0,
        })
    return curves


def _numbers(workouts: list[dict], previous: list[dict], nutrition_rows: list[dict], previous_rows: list[dict], start: date) -> dict:
    complete = [row for row in nutrition_rows if row["complete"]]
    previous_complete = [row for row in previous_rows if row["complete"]]
    weeks: dict[date, list[dict]] = defaultdict(list)
    for workout in workouts:
        day = date.fromisoformat(workout["local_date"])
        weeks[day - timedelta(days=day.weekday())].append(workout)
    best = max(weeks.items(), key=lambda item: _volume(item[1]), default=None)
    return {
        "sessions": len(workouts),
        "volume_kg": round(_volume(workouts)),
        "minutes": round(sum(workout.get("duration_min") or 0 for workout in workouts)),
        "tracked_days": len(complete),
        "days_in_month": len(nutrition_rows),
        "avg_kcal": round(sum(row["calories"] for row in complete) / len(complete)) if complete else 0,
        "previous": {
            "sessions": len(previous),
            "volume_kg": round(_volume(previous)),
            "avg_kcal": round(sum(row["calories"] for row in previous_complete) / len(previous_complete)) if previous_complete else None,
        } if previous or previous_complete else None,
        "best_week": {"start": best[0].isoformat(), "sessions": len(best[1]), "volume_kg": round(_volume(best[1]))} if best else None,
        "comparison": None,
    }


# ── body ─────────────────────────────────────────────────────────────────────────

def _photos(db: Session, user_id, start: date, end: date) -> dict | None:
    """First and last progress photo of the month, preferring a view that was taken at least twice."""
    photos = (db.query(ForgeProgressPhoto).filter(ForgeProgressPhoto.user_id == user_id, ForgeProgressPhoto.taken_on >= start,
                                                  ForgeProgressPhoto.taken_on <= end).order_by(ForgeProgressPhoto.taken_on).all())
    by_view: dict[str, list[ForgeProgressPhoto]] = defaultdict(list)
    for photo in photos:
        by_view[photo.view].append(photo)
    candidates = [items for items in by_view.values() if len(items) >= 2 and items[0].taken_on != items[-1].taken_on]
    if not candidates:
        return None
    items = max(candidates, key=lambda group: (group[-1].taken_on - group[0].taken_on).days)
    shot = lambda photo: {"id": str(photo.id), "date": photo.taken_on.isoformat(), "view": photo.view}  # noqa: E731
    return {"first": shot(items[0]), "last": shot(items[-1])}


def _retention(weight_change: float, curves: list[dict]) -> dict:
    """Weight against strength: losing weight while strength holds suggests the deficit spares muscle."""
    strength = statistics.mean(curve["change_pct"] for curve in curves) if curves else None
    if strength is None:
        verdict = "unclear"
    elif strength > 2:
        verdict = "gained"
    elif weight_change <= -0.5 and strength >= -1:
        verdict = "kept"
    elif weight_change <= -0.5 and strength < -3:
        verdict = "losing"
    else:
        verdict = "stable"
    return {"weight_change_kg": round(weight_change, 1), "strength_change_pct": round(strength, 1) if strength is not None else None, "verdict": verdict}


def _metabolism(days: list[energy_balance.Day], month_end: date) -> dict:
    """Weekly expenditure over the month (and the weeks before) plus the adaptation check of two 28-day windows."""
    monday_after = month_end + timedelta(days=1)
    series = energy_balance.weekly_estimates(days, monday_after, 8)
    latest = series[-1]
    weeks = [{"end": item["end"], "expenditure_kcal": item["smoothed_tdee_kcal"] if item["tdee_kcal"] is not None else None,
              "intake_kcal": item["avg_intake_kcal"]} for item in series]
    payload: dict[str, Any] = {
        "weeks": weeks,
        "current_kcal": latest["smoothed_tdee_kcal"] if latest["tdee_kcal"] is not None else None,
        "uncertainty_kcal": latest["smoothed_uncertainty_kcal"] if latest["tdee_kcal"] is not None else None,
        "confidence": latest["smoothed_confidence"] if latest["tdee_kcal"] is not None else None,
        "adaptation": None,
        "missing": None if latest["tdee_kcal"] is not None else "Für einen Verlauf des Verbrauchs fehlen noch vollständig getrackte Tage und Wiegungen.",
    }
    recent = energy_balance.estimate(days, monday_after, 28)
    earlier = energy_balance.estimate(days, monday_after - timedelta(days=28), 28)
    if recent["tdee_kcal"] is not None and earlier["tdee_kcal"] is not None:
        change = recent["tdee_kcal"] - earlier["tdee_kcal"]
        explained = 22 * (recent["weight_trend_end_kg"] - earlier["weight_trend_start_kg"])
        payload["adaptation"] = {
            "change_kcal": round(change),
            "explained_by_weight_kcal": round(explained),
            "unexplained_kcal": round(change - explained),
            "possible": change - explained <= -100 and "low" not in (recent["confidence"], earlier["confidence"]),
        }
    return payload


# ── patterns ─────────────────────────────────────────────────────────────────────

async def _patterns(db: Session, user: User, rows: list[dict], start: date, end: date) -> dict:
    by_weekday: dict[int, list[float]] = defaultdict(list)
    deviations: dict[int, list[float]] = defaultdict(list)
    for row in rows:
        if row["complete"]:
            weekday = date.fromisoformat(row["date"]).weekday()
            by_weekday[weekday].append(row["calories"])
            if row["goals"]["calories"]:
                deviations[weekday].append(row["calories"] - row["goals"]["calories"])
    targets = [row["goals"]["calories"] for row in rows if row["goals"]["calories"]]
    week_part = [d for w in range(4) for d in deviations.get(w, [])]
    weekend = [d for w in range(4, 7) for d in deviations.get(w, [])]
    insights = []
    try:
        sleep = await analytics_tools.sleep_and_performance(db, user, {"start_date": (end - timedelta(days=59)).isoformat(), "end_date": end.isoformat()})
        correlation = sleep.get("correlation") or {}
        if correlation.get("reliable"):
            short, good = correlation["short_sleep_under_6_5h"], correlation["good_sleep_7_5h_plus"]
            if short["workouts"] >= 3 and good["workouts"] >= 3 and short["avg_performance_index"] and good["avg_performance_index"]:
                insights.append({"label": "Schlaf und Kraft", "detail": (
                    f"Nach weniger als 6,5 Stunden Schlaf lag deine Trainingsleistung bei {_de(short['avg_performance_index'])}, "
                    f"nach mindestens 7,5 Stunden bei {_de(good['avg_performance_index'])} (100 = dein Trend).")})
    except Exception:  # noqa: BLE001 - optional insight (Google Health may be missing)
        log.info("Sleep pattern skipped", exc_info=True)
    try:
        steps = (await analytics_tools.performance_correlations(db, user, {"start_date": (end - timedelta(days=89)).isoformat(), "end_date": end.isoformat()})).get("previous_day_steps")
        if steps and (steps.get("correlation") or {}).get("reliable"):
            r = steps["correlation"]["r"]
            insights.append({"label": "Schritte am Vortag", "detail": (
                "An Tagen nach vielen Schritten warst du im Training " + ("stärker." if r > 0 else "schwächer.")
                + f" Der Zusammenhang ist {'deutlich' if abs(r) >= 0.4 else 'schwach, aber messbar'}.")})
    except Exception:  # noqa: BLE001
        log.info("Step pattern skipped", exc_info=True)
    return {
        "weekdays": [{"day": WEEKDAY_SHORT[w], "avg_kcal": round(statistics.mean(by_weekday[w])) if by_weekday.get(w) else None} for w in range(7)],
        "target_kcal": round(statistics.mean(targets)) if targets else 0,
        "weekend_gap_kcal": round(statistics.mean(weekend) - statistics.mean(week_part)) if week_part and weekend else None,
        "insights": insights,
    }


# ── review of the month's weekly proposals ───────────────────────────────────────

def _review(db: Session, user_id, start: date, end: date) -> list[dict]:
    weeks = (db.query(WeeklyRecap).filter(WeeklyRecap.user_id == user_id, WeeklyRecap.week_start >= start - timedelta(days=6),
                                          WeeklyRecap.week_start <= end).order_by(WeeklyRecap.week_start).all())
    items = []
    for recap in weeks:
        decisions = recap.decisions or {}
        for proposal in (recap.facts or {}).get("allowed_proposals", []):
            items.append({
                "week": (recap.payload.get("week") or {}).get("number"),
                "label": proposal["label"], "from": proposal["from"], "to": proposal["to"],
                "decision": (decisions.get(proposal["id"]) or {}).get("decision", "open"),
            })
    return items


# ── strategic proposals ──────────────────────────────────────────────────────────

def _strategic_proposals(phase: str, goal, profile: ProfileGoal | None, weight: dict, metabolism: dict, protein_avg: float,
                         today: date) -> tuple[list[dict], dict]:
    flags: dict[str, Any] = {"phase": phase}
    proposals: list[dict] = []
    current = weight["_current_kg"]
    rate = weight["rate_kg_per_week"]

    # Target date: the current pace says the goal lands clearly earlier or later than planned.
    if profile and profile.target_weight_kg is not None and profile.target_date is not None and weight["projection"] and current:
        earliest, latest = date.fromisoformat(weight["projection"]["earliest"]), date.fromisoformat(weight["projection"]["latest"])
        healthy = abs(rate) <= (MAX_LOSS_SHARE if rate < 0 else MAX_GAIN_SHARE) * current
        if healthy and not earliest - timedelta(days=21) <= profile.target_date <= latest + timedelta(days=21):
            middle = earliest + (latest - earliest) / 2
            proposals.append({
                "id": "target_date", "kind": "target_date", "label": "Zieldatum",
                "from": _short_date(profile.target_date), "to": _short_date(middle),
                "from_value": profile.target_date.isoformat(), "to_value": middle.isoformat(),
                "facts": {"rate_kg_per_week": rate, "projection": weight["projection"], "target_weight_kg": profile.target_weight_kg},
            })

    # Protein: below the evidence-based minimum per kg for this phase.
    if goal is not None and current:
        per_kg = goal.protein / current
        flags["protein_target_per_kg"] = round(per_kg, 2)
        if per_kg < PROTEIN_MIN[phase]:
            suggested = round(PROTEIN_SUGGEST[phase] * current / 5) * 5
            if suggested > goal.protein:
                proposals.append({
                    "id": "protein", "kind": "protein", "label": "Protein pro Tag",
                    "from": f"{_de(goal.protein)} g", "to": f"{_de(suggested)} g", "from_value": round(goal.protein), "to_value": suggested,
                    "facts": {"target_per_kg": round(per_kg, 2), "suggested_per_kg": PROTEIN_SUGGEST[phase], "avg_eaten_g": round(protein_avg),
                              "body_weight_kg": round(current, 1), "kcal_stay_same": True},
                })

    # Diet break: long enough in a deficit and a usable expenditure to set maintenance.
    if phase == "cut" and goal is not None and profile is not None and profile.start_date is not None and metabolism["current_kcal"]:
        weeks_in_deficit = (today - profile.start_date).days / 7
        flags["weeks_in_deficit"] = round(weeks_in_deficit, 1)
        maintenance = round(metabolism["current_kcal"] / 50) * 50
        if weeks_in_deficit >= DIET_BREAK_AFTER_WEEKS and metabolism["confidence"] in ("high", "medium") and maintenance - goal.kcal >= 150:
            proposals.append({
                "id": "diet_break", "kind": "diet_break", "label": f"Diätpause, {DIET_BREAK_DAYS} Tage",
                "from": _de(goal.kcal), "to": _de(maintenance), "from_value": round(goal.kcal), "to_value": maintenance,
                "facts": {"weeks_in_deficit": round(weeks_in_deficit, 1), "maintenance_kcal": maintenance, "days": DIET_BREAK_DAYS,
                          "afterwards_kcal": round(goal.kcal), "adaptation": metabolism["adaptation"]},
            })
    if not proposals:
        flags["no_change_reason"] = "strategy_fits"
    return proposals, flags


# ── LLM ──────────────────────────────────────────────────────────────────────────

SYSTEM_PROMPT = """You write the monthly recap of Forge, a personal training and nutrition coach app, in German (informal "du").
The app plays it like a story (similar to Spotify Wrapped); you only write the words, all numbers are given.
The weekly recaps steer the calorie target; the monthly one looks at the big picture over the whole month.

Rules:
- Never invent numbers, dates or foods. Use only what the context contains.
- Tone: direct, warm, a bit witty, never cheesy. No emojis, no medical claims.
- Use the memory (previous monthly recaps, the weekly recaps of this month, the dossier, decisions on proposals).
- Statistics: correlations are associations, not causes. Say "hängt zusammen", never "verursacht".
- Proposals: only explain allowed_proposals (target date, protein, diet break); you cannot change numbers. Withhold one
  (withhold) when it is premature or does not fit what you see, with a concrete reason. A diet break is an option, never a must:
  research (MATADOR, ICECAP) shows it can help hunger and adherence; whether it improves fat loss is mixed.
- Training: you may give concrete training hints as focus points (e.g. muscles under their minimum all month, a lift that
  stalled), but never change the plan yourself.

Return one JSON object:
{
  "headline": "one sentence about the month, max 60 characters",
  "hooks": [{"fact_id": "id from hook_candidates", "label": "text right after the value, max 48 characters"}],
  "comparison": {"singular": "Pottwal", "plural": "Pottwale", "unit_kg": 15000},
  "coach": [{"title": "max 70 characters", "body": "max 360 characters"}],
  "review": "how the month's proposals and decisions worked out, max 360 characters (empty if there were none)",
  "proposal_reasons": {"<proposal id>": "why, max 300 characters"},
  "withhold": {"<proposal id>": "concrete reason, max 200 characters"},
  "focus": ["concrete point for the next month, max 140 characters"],
  "dossier": "updated long-term memory in German, max 1500 characters"
}
- hooks: exactly 3 different fact_ids, most surprising first. For "comparison" the value is the count of your object.
- comparison: a new fun object or animal for the month's total load, realistic weight, German singular/plural, no brands,
  never one from used_comparisons.
- coach: 2 or 3 insights about patterns over the month (strength vs. weight, metabolism, weekends, recovery).
- focus: 1 to 3 points for the coming month.
- dossier: keep what is still true, add the month's patterns, drop what is outdated. Facts only, short lines.
"""

FALLBACK_REASONS = {
    "target_date": "Dein aktuelles Tempo zeigt deutlich, wann du dein Ziel erreichst. Das Datum sollte dazu passen.",
    "protein": "Dein Protein-Ziel liegt unter dem, was für den Erhalt deiner Muskeln empfohlen wird. Die Kalorien bleiben gleich.",
    "diet_break": "Nach vielen Wochen im Defizit kann eine kurze Pause auf Erhaltungsniveau Hunger und Durchhalten verbessern.",
}
NO_CHANGE_TEXT = "Deine Strategie passt. Die Feinsteuerung der Kalorien läuft weiter über die Wochenrückblicke."


def _hook_candidates(numbers: dict, curves: list[dict], body: dict, food: dict | None, metabolism: dict, retention: dict) -> list[dict]:
    candidates = [{"id": "sessions", "value": str(numbers["sessions"]), "about": "Trainings im Monat"}]
    if numbers["volume_kg"]:
        candidates.append({"id": "volume", "value": f"{_de(numbers['volume_kg'])} kg", "about": "Gesamtgewicht bewegt"})
        candidates.append({"id": "comparison", "value": "(Anzahl deines Vergleichsobjekts)", "about": "das bewegte Gewicht als Anzahl deines Objekts"})
    if numbers["tracked_days"]:
        candidates.append({"id": "tracked", "value": f"{numbers['tracked_days']} von {numbers['days_in_month']}", "about": "Tagen vollständig getrackt"})
    for index, curve in enumerate(curves[:3]):
        candidates.append({"id": f"strength_{index}", "value": f"{_signed(curve['change_pct'], 1)} %", "about": f"geschätztes Maximum: {curve['exercise']}"})
    if body["change_kg"]:
        candidates.append({"id": "weight", "value": f"{_signed(body['change_kg'], 1)} kg", "about": "Gewichtstrend im Monat"})
    if food and food["top_foods"]:
        top = food["top_foods"][0]
        candidates.append({"id": "top_food", "value": f"{top['times']}×", "about": f"am häufigsten getrackt: {top['name']}"})
    if metabolism["current_kcal"]:
        candidates.append({"id": "expenditure", "value": f"{_de(metabolism['current_kcal'])} kcal", "about": "geschätzter Verbrauch am Tag"})
    if retention["verdict"] in ("kept", "gained"):
        candidates.append({"id": "retention", "value": "Kraft", "about": "gehalten, während das Gewicht sank" if retention["verdict"] == "kept" else "gestiegen"})
    return candidates


# ── assembly ─────────────────────────────────────────────────────────────────────

async def generate(db: Session, user: User, month_start: date, force: bool = False) -> MonthlyRecap:
    existing = db.query(MonthlyRecap).filter(MonthlyRecap.user_id == user.id, MonthlyRecap.month_start == month_start).first()
    if existing is not None and not force:
        return existing
    end = _month_end(month_start)
    previous_start = last_full_month(month_start)
    today = berlin_today()
    profile = db.query(ProfileGoal).filter(ProfileGoal.user_id == user.id).first()

    days = energy_balance.load_days(db, user.id, month_start - timedelta(days=90), end + timedelta(days=1))
    weight = _weight(days, end, profile)
    month_points = [point for point in weight["points"] if point["date"] >= month_start.isoformat()]
    change = (month_points[-1]["trend_kg"] - month_points[0]["trend_kg"]) if len(month_points) > 1 else 0.0
    body = {
        "points": month_points, "change_kg": round(change, 1), "rate_kg_per_week": weight["rate_kg_per_week"],
        "goal": weight["goal"], "projection": weight["projection"], "photos": _photos(db, user.id, month_start, end),
    }
    workouts = completed_forge_workouts(db, user.id, since=month_start, until=end, newest_first=False)
    previous_workouts = completed_forge_workouts(db, user.id, since=previous_start, until=month_start - timedelta(days=1), newest_first=False)
    rows = nutrition_native.nutrition_range(db, user, month_start, end)["days"]
    previous_rows = nutrition_native.nutrition_range(db, user, previous_start, month_start - timedelta(days=1))["days"]
    numbers = _numbers(workouts, previous_workouts, rows, previous_rows, month_start)
    curves = _strength_curves(workouts)
    retention = _retention(change, curves)
    metabolism = _metabolism(days, end)
    patterns = await _patterns(db, user, rows, month_start, end)
    food = _food(db, user.id, month_start, end)
    complete = [row for row in rows if row["complete"]]
    protein_avg = statistics.mean(row["protein"] for row in complete) if complete else 0.0
    phase = _phase(profile, weight["_current_kg"])
    goal = nutrition_native.goal_for_day(nutrition_native.load_goals(db, user.id), today)
    proposals, flags = _strategic_proposals(phase, goal, profile, weight, metabolism, protein_avg, today)
    review = _review(db, user.id, month_start, end)
    candidates = _hook_candidates(numbers, curves, body, food, metabolism, retention)
    muscles = _muscles(workouts, weeks=max(1.0, ((end - month_start).days + 1) / 7))

    used_objects = {
        str((((recap.payload or {}).get(section) or {}).get("comparison") or {}).get("singular", "")).casefold()
        for model, section in ((WeeklyRecap, "training"), (MonthlyRecap, "numbers"))
        for recap in db.query(model).filter(model.user_id == user.id).all()
        if not (model is MonthlyRecap and recap.month_start == month_start)
    } - {""}
    dossier = db.get(CoachDossier, user.id)
    previous_months = (db.query(MonthlyRecap).filter(MonthlyRecap.user_id == user.id, MonthlyRecap.month_start < month_start)
                       .order_by(MonthlyRecap.month_start.desc()).limit(3).all())
    month_weeks = (db.query(WeeklyRecap).filter(WeeklyRecap.user_id == user.id, WeeklyRecap.week_start >= month_start - timedelta(days=6),
                                                 WeeklyRecap.week_start <= end).order_by(WeeklyRecap.week_start).all())
    context = {
        "month": {"name": MONTH_NAMES[month_start.month - 1], "year": month_start.year, "start": month_start.isoformat(), "end": end.isoformat()},
        "first_name": user.first_name,
        "phase": phase,
        "weight_goal": {"target_kg": profile.target_weight_kg, "target_date": profile.target_date, "start_kg": profile.start_weight_kg,
                        "start_date": profile.start_date} if profile else None,
        "numbers": numbers,
        "strength_curves": [{k: v for k, v in curve.items() if k != "points"} | {"sessions": len(curve["points"])} for curve in curves],
        "muscles_avg_sets_per_week": muscles,
        "body": {k: v for k, v in body.items() if k != "points"},
        "retention": retention,
        "metabolism": metabolism,
        "patterns": patterns,
        "food": food,
        "protein_avg_g": round(protein_avg),
        "goal_history": [{"valid_from": g.valid_from.isoformat(), "kcal": round(g.kcal), "protein": round(g.protein)}
                         for g in nutrition_native.load_goals(db, user.id)[-6:]],
        "day_notes": {day.isoformat(): text for day, text in day_notes.notes_between(db, user.id, month_start, end).items()},
        "weekly_proposals_this_month": review,
        "weekly_recaps_this_month": [_memory_line(recap) for recap in month_weeks],
        "previous_monthly_recaps": [
            {"month": recap.month_start.isoformat(), "headline": (recap.payload or {}).get("headline"),
             "coach": [c.get("title") for c in (recap.payload or {}).get("coach", [])],
             "decisions": recap.decisions} for recap in previous_months
        ],
        "hook_candidates": candidates,
        "allowed_proposals": [{key: p[key] for key in ("id", "label", "from", "to", "facts")} for p in proposals],
        "flags": flags,
        "dossier": dossier.text if dossier else "",
        "used_comparisons": sorted(used_objects),
    }
    written = await _write_texts(context, SYSTEM_PROMPT) or {}

    withhold = written.get("withhold") if isinstance(written.get("withhold"), dict) else {}
    withheld = {p["id"]: _text(withhold.get(p["id"]), 200) for p in proposals if _text(withhold.get(p["id"]), 200)}
    if withheld:
        flags["withheld"] = withheld
        proposals = [p for p in proposals if p["id"] not in withheld]
    numbers["comparison"] = _comparison(written.get("comparison"), numbers["volume_kg"], used_objects)
    reasons = written.get("proposal_reasons") if isinstance(written.get("proposal_reasons"), dict) else {}
    coach = [
        {"title": _text(item.get("title"), 70), "body": _text(item.get("body"), 360)}
        for item in (written.get("coach") if isinstance(written.get("coach"), list) else [])
        if isinstance(item, dict) and _text(item.get("title"), 70) and _text(item.get("body"), 360)
    ][:3]
    name = MONTH_NAMES[month_start.month - 1]
    payload = {
        "month": {"year": month_start.year, "month": month_start.month, "name": name, "start": month_start.isoformat(), "end": end.isoformat()},
        "phase": phase,
        "headline": _text(written.get("headline"), 72) or f"Dein {name} in Zahlen.",
        "hooks": _hooks(written.get("hooks"), candidates, numbers["comparison"]),
        "numbers": numbers,
        "strength": curves,
        "muscles": muscles if workouts else [],
        "body": body,
        "retention": retention,
        "metabolism": metabolism,
        "patterns": patterns,
        "review": {"items": review, "summary": _text(written.get("review"), 360)},
        "coach": coach,
        "proposals": [
            {"id": p["id"], "kind": p["kind"], "label": p["label"], "from": p["from"], "to": p["to"],
             "reason": _text(reasons.get(p["id"]), 300) or FALLBACK_REASONS[p["kind"]]}
            for p in proposals
        ],
        "no_change": None if proposals else (next(iter(withheld.values()), None) or NO_CHANGE_TEXT),
        "focus": [_text(item, 140) for item in (written.get("focus") if isinstance(written.get("focus"), list) else []) if _text(item, 140)][:3],
    }
    facts = {"allowed_proposals": proposals, "flags": flags, "hook_candidates": candidates, "texts_written": bool(written)}

    recap = existing or MonthlyRecap(user_id=user.id, month_start=month_start)
    recap.payload, recap.facts, recap.model = payload, facts, (settings.recap_model or settings.openai_model) if written else None
    if existing is None:
        recap.decisions = {}
        db.add(recap)
    new_dossier = _text(written.get("dossier"), 1500)
    if new_dossier:
        if dossier is None:
            db.add(CoachDossier(user_id=user.id, text=new_dossier))
        else:
            dossier.text = new_dossier
    db.commit()
    db.refresh(recap)
    return recap


# ── decisions ────────────────────────────────────────────────────────────────────

def decide(db: Session, user: User, recap: MonthlyRecap, proposal_id: str, accepted: bool) -> MonthlyRecap:
    proposal = next((item for item in (recap.facts or {}).get("allowed_proposals", []) if item["id"] == proposal_id), None)
    if proposal is None:
        raise RecapError("Diesen Vorschlag gibt es nicht.")
    if proposal_id in (recap.decisions or {}):
        raise RecapError("Über diesen Vorschlag hast du schon entschieden.")
    if accepted:
        today = berlin_today()
        goals = nutrition_native.load_goals(db, user.id)
        goal = nutrition_native.goal_for_day(goals, today)
        if proposal["kind"] == "target_date":
            profile = db.query(ProfileGoal).filter(ProfileGoal.user_id == user.id).first()
            if profile is None or profile.target_date is None or profile.target_date.isoformat() != proposal["from_value"]:
                raise RecapError("Dein Zieldatum wurde inzwischen geändert. Der Vorschlag passt nicht mehr.")
            profile_goals.set_goals(db, user, {"target_date": date.fromisoformat(proposal["to_value"])})
        elif proposal["kind"] == "protein":
            if goal is None or round(goal.protein) != proposal["from_value"]:
                raise RecapError("Dein Protein-Ziel wurde inzwischen geändert. Der Vorschlag passt nicht mehr.")
            # Same calories: the extra protein replaces carbohydrates gram for gram (both 4 kcal/g).
            carbs = max(0.0, goal.carbs - (proposal["to_value"] - proposal["from_value"]))
            profile_goals.set_goals(db, user, {"protein": proposal["to_value"], "carbs": round(carbs)})
        elif proposal["kind"] == "diet_break":
            if goal is None or round(goal.kcal) != proposal["from_value"]:
                raise RecapError("Dein Kalorienziel wurde inzwischen geändert. Der Vorschlag passt nicht mehr.")
            if any(item.valid_from > today for item in goals):
                raise RecapError("Es ist schon eine spätere Zieländerung geplant.")
            back = {key: getattr(goal, key) for key in ("kcal", "protein", "carbs", "fat", "sugar", "salt", "fiber")}
            # Maintenance from today, the current targets again after the break.
            carbs = max(0.0, goal.carbs + (proposal["to_value"] - proposal["from_value"]) / 4)
            profile_goals.set_goals(db, user, {"kcal": proposal["to_value"], "carbs": round(carbs)})
            db.add(NutritionGoal(user_id=user.id, valid_from=today + timedelta(days=DIET_BREAK_DAYS), **back))
            db.commit()
    recap.decisions = {**(recap.decisions or {}), proposal_id: {
        "decision": "accepted" if accepted else "kept", "at": datetime.now(timezone.utc).isoformat(),
    }}
    db.commit()
    db.refresh(recap)
    return recap


def serialize(recap: MonthlyRecap) -> dict:
    return {
        "id": str(recap.id),
        "kind": "month",
        "period_start": recap.month_start.isoformat(),
        "seen": recap.seen_at is not None,
        "decisions": {key: value.get("decision") for key, value in (recap.decisions or {}).items()},
        "recap": recap.payload,
    }


def summary(recap: MonthlyRecap) -> dict:
    payload = recap.payload or {}
    month = payload.get("month") or {}
    return {
        "id": str(recap.id), "kind": "month", "period_start": recap.month_start.isoformat(),
        "label": f"{month.get('name', '')} {month.get('year', '')}".strip(), "headline": payload.get("headline"), "seen": recap.seen_at is not None,
    }


# ── batch run ────────────────────────────────────────────────────────────────────

async def run(month_start: date | None = None, username: str | None = None, force: bool = False) -> int:
    from app.database import SessionLocal
    from app.services.weekly_recap import _has_data

    month_start = month_start or last_full_month(berlin_today())
    end = _month_end(month_start)
    created = 0
    db = SessionLocal()
    try:
        query = db.query(User)
        if username:
            query = query.filter(User.username == username)
        for user in query.all():
            if not _has_data(db, user.id, month_start, end):
                continue
            try:
                await generate(db, user, month_start, force=force)
                created += 1
                log.info("Monthly recap %s for %s", month_start, user.id)
            except Exception:  # noqa: BLE001 - one account must not stop the others
                db.rollback()
                log.exception("Monthly recap failed for %s", user.id)
    finally:
        db.close()
    return created


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    parser = argparse.ArgumentParser(description="Create the monthly recaps of the last full month.")
    parser.add_argument("--month", type=lambda value: date.fromisoformat(f"{value}-01"), help="YYYY-MM (default: last full month)")
    parser.add_argument("--username")
    parser.add_argument("--force", action="store_true")
    arguments = parser.parse_args()
    count = asyncio.run(run(arguments.month, arguments.username, arguments.force))
    print(f"{count} monthly recap(s) created or kept")
