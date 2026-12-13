"""Ranks per exercise (docs/raenge-konzept.md).

Every exercise the LLM could map to a reference gets a rank from the Strength Level standards: the user's best
estimated 1RM of the last 8 weeks against the table at their own sex and current bodyweight (7-day average). Nothing
is stored in kilograms: the limits come from the table every time, so a bulk without more strength costs ranks.

Seven leagues with three steps each (I lowest, III highest) and Legende above. A promotion counts at once, a demotion
only after 7 days in a row below the held step. Barbell and dumbbell exercises always get a rank; machines and cables
only with a machine profile, a sure mapping and a plausible result.
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import re
import statistics
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    ForgeExercise, ForgeExerciseRank, ForgeRankEvent, ForgeSessionExercise, ForgeSessionSet, ForgeWorkoutSession, User,
    UserUiPreference, WeightEntry,
)

log = logging.getLogger(__name__)

WINDOW_DAYS = 56            # the best estimated 1RM of the last 8 weeks
MAX_REPS = 12               # above that the estimate is too rough
DEMOTION_DAYS = 7
PLAUSIBLE_SPREAD = 30.0     # percentage points from the median of the free-weight exercises
ANCHORS = (5.0, 20.0, 50.0, 80.0, 95.0)
TIERS = (("eisen", "Eisen", 0.0, 5.0), ("bronze", "Bronze", 5.0, 20.0), ("silber", "Silber", 20.0, 35.0),
         ("gold", "Gold", 35.0, 50.0), ("platin", "Platin", 50.0, 65.0), ("diamant", "Diamant", 65.0, 80.0),
         ("meister", "Meister", 80.0, 95.0))
LEGEND = len(TIERS) * 3     # 21
ROMAN = ("I", "II", "III")


@lru_cache(maxsize=1)
def standards() -> dict:
    return json.loads((Path(__file__).resolve().parents[1] / "data" / "strength_standards.json").read_text())


def references() -> dict[str, dict]:
    return standards()["exercises"]


# ── the ladder ─────────────────────────────────────────────────────────────────────

def division_bounds(index: int) -> tuple[float, float]:
    if index >= LEGEND:
        return 95.0, 100.0
    _, _, lo, hi = TIERS[index // 3]
    step = (hi - lo) / 3
    return lo + step * (index % 3), lo + step * (index % 3 + 1)


def division_of(percent: float) -> int:
    if percent >= 95.0:
        return LEGEND
    for tier, (_, _, lo, hi) in enumerate(TIERS):
        if percent < hi:
            return tier * 3 + min(2, int((max(percent, lo) - lo) // ((hi - lo) / 3)))
    return LEGEND


def describe(index: int) -> dict:
    if index >= LEGEND:
        return {"division": LEGEND, "tier": "legende", "tier_name": "Legende", "step": 0, "label": "Legende"}
    key, name, _, _ = TIERS[index // 3]
    return {"division": index, "tier": key, "tier_name": name, "step": index % 3 + 1, "label": f"{name} {ROMAN[index % 3]}"}


# ── the tables ─────────────────────────────────────────────────────────────────────

def norms(reference: str, sex: str, bodyweight: float) -> list[float]:
    """The five limits (5 / 20 / 50 / 80 / 95 %) at this bodyweight, interpolated between the 10-kg rows."""
    rows = references()[reference]["female" if sex == "w" else "male"]
    if bodyweight <= rows[0][0]:
        return list(rows[0][1:])
    for low, high in zip(rows, rows[1:]):
        if bodyweight <= high[0]:
            share = (bodyweight - low[0]) / (high[0] - low[0])
            return [a + (b - a) * share for a, b in zip(low[1:], high[1:])]
    return list(rows[-1][1:])


def percent_of(value: float, limits: list[float]) -> float:
    """Stronger than … % of lifters: log-interpolated between the limits, linear below the first, gently above the last."""
    if value <= 0:
        return 0.0
    if value < limits[0]:
        return max(0.0, 5.0 * (value - 0.5 * limits[0]) / (0.5 * limits[0]))
    if value >= limits[-1]:
        return min(99.9, 95.0 + 5.0 * math.log(value / limits[-1]) / math.log(1.25))
    for i in range(4):
        if limits[i] <= value < limits[i + 1]:
            return ANCHORS[i] + (ANCHORS[i + 1] - ANCHORS[i]) * math.log(value / limits[i]) / math.log(limits[i + 1] / limits[i])
    return 99.9


def value_at(percent: float, limits: list[float]) -> float:
    """The inverse: the load (in the table's unit) that is stronger than `percent` % of lifters."""
    if percent <= 5.0:
        return limits[0] * (0.5 + 0.5 * percent / 5.0)
    if percent >= 95.0:
        return limits[-1] * 1.25 ** ((percent - 95.0) / 5.0)
    for i in range(4):
        if ANCHORS[i] <= percent <= ANCHORS[i + 1]:
            return limits[i] * (limits[i + 1] / limits[i]) ** ((percent - ANCHORS[i]) / (ANCHORS[i + 1] - ANCHORS[i]))
    return limits[-1]


def epley(weight: float, reps: int) -> float:
    return weight * (1 + reps / 30)


@dataclass
class Scale:
    """From what the user logs to the table's unit: (logged + offset) · factor, then compared as an estimated 1RM."""
    factor: float = 1.0
    offset: float = 0.0

    def to_table(self, weight: float, reps: int) -> float:
        return epley(weight + self.offset, reps) * self.factor


def scale_for(reference: dict, reading: str | None, per_side_profile: bool, bodyweight: float) -> Scale:
    unit = reference["unit"]
    if unit == "added":                                   # pull-ups, dips: bodyweight plus the belt
        return Scale(1.0, bodyweight)
    if unit in ("per_hand", "per_side"):                  # the table counts one dumbbell or one side
        return Scale(0.5 if reading == "combined" else 1.0, 0.0)
    if reading == "single" or (reading is None and per_side_profile):
        return Scale(2.0, 0.0)                            # one side of a machine logged, the table wants both
    return Scale(1.0, 0.0)


# ── the user's numbers ─────────────────────────────────────────────────────────────

def preferences(db: Session, user_id) -> dict:
    from app.routes.preferences import PREFERENCE_DEFAULTS

    row = db.get(UserUiPreference, user_id)
    return {**PREFERENCE_DEFAULTS, **((row.data if row else None) or {})}


def bodyweight(db: Session, user_id, today: date) -> float | None:
    """The average of the last 7 days; without a weigh-in there, the last one ever."""
    rows = db.query(WeightEntry.date, WeightEntry.weight_kg).filter(WeightEntry.user_id == user_id, WeightEntry.date <= today) \
        .order_by(WeightEntry.date.desc()).limit(40).all()
    recent = [w for d, w in rows if d > today - timedelta(days=7)]
    if recent:
        return round(sum(recent) / len(recent), 1)
    return rows[0][1] if rows else None


@dataclass
class Best:
    weight: float
    reps: int
    day: date
    session_id: Any
    profile_used: bool = False


def best_sets(db: Session, user_id, today: date, exercise_ids: list | None = None) -> dict[Any, list[tuple]]:
    """Every completed working set of the last 8 weeks per library exercise: (weight, reps, day, session, profile)."""
    since = today - timedelta(days=WINDOW_DAYS)
    query = db.query(ForgeSessionExercise.source_exercise_id, ForgeSessionSet.actual_weight_kg, ForgeSessionSet.actual_reps,
                     ForgeWorkoutSession.started_at, ForgeWorkoutSession.id, ForgeSessionExercise.source_machine_profile_id) \
        .join(ForgeSessionExercise, ForgeSessionSet.session_exercise_id == ForgeSessionExercise.id) \
        .join(ForgeWorkoutSession, ForgeSessionExercise.session_id == ForgeWorkoutSession.id) \
        .filter(ForgeWorkoutSession.user_id == user_id, ForgeWorkoutSession.status == "completed",
                ForgeSessionSet.completed.is_(True), ForgeSessionSet.set_type == "working",
                ForgeSessionSet.actual_reps >= 1, ForgeSessionSet.actual_reps <= MAX_REPS,
                ForgeSessionExercise.source_exercise_id.isnot(None))
    if exercise_ids is not None:
        query = query.filter(ForgeSessionExercise.source_exercise_id.in_(exercise_ids))
    out: dict[Any, list[tuple]] = {}
    for exercise_id, weight, reps, started, session_id, profile_id in query.all():
        day = started.date() if started else today
        if day < since or day > today:
            continue
        out.setdefault(exercise_id, []).append((float(weight or 0.0), int(reps), day, session_id, profile_id is not None))
    return out


# ── one exercise ───────────────────────────────────────────────────────────────────

@dataclass
class Standing:
    exercise: ForgeExercise
    reference: str | None
    reason: str | None = None              # why there is no rank
    percent: float | None = None
    division: int | None = None
    best: Best | None = None
    scale: Scale = field(default_factory=Scale)
    limits: list[float] | None = None
    suspect: str | None = None


REASONS = {
    "unmapped": "Wird gerade eingeordnet.",
    "no_reference": "Für diese Übung gibt es keine Normtabelle.",
    "no_profile": "Geräte und Kabel bekommen einen Rang nur mit Geräteprofil.",
    "unsure": "Die Zuordnung ist nicht sicher genug für einen Gerät-Rang.",
    "implausible": "Weicht zu weit von deinen anderen Übungen ab; vermutlich rechnet das Gerät anders.",
    "no_sets": "Keine passenden Sätze in den letzten 8 Wochen (Arbeitssätze mit 1 bis 12 Wiederholungen).",
    "no_bodyweight": "Ohne Körpergewicht gibt es keine Ränge. Wieg dich einmal.",
}


def standing(exercise: ForgeExercise, sets: list[tuple], sex: str, weight: float | None) -> Standing:
    ref_key = exercise.rank_reference
    if exercise.rank_mapped_at is None:
        return Standing(exercise, None, "unmapped")
    if not ref_key or ref_key not in references():
        return Standing(exercise, None, "no_reference")
    ref = references()[ref_key]
    if ref["kind"] in ("machine", "cable"):
        has_profile = bool(exercise.machine_profiles) or any(item[4] for item in sets)
        if not has_profile:
            return Standing(exercise, ref_key, "no_profile")
        if exercise.rank_confidence != "high":
            return Standing(exercise, ref_key, "unsure")
    if weight is None:
        return Standing(exercise, ref_key, "no_bodyweight")
    per_side = any((p.load_basis or "") == "per_side" for p in exercise.machine_profiles)
    scale = scale_for(ref, exercise.load_reading, per_side, weight)
    limits = norms(ref_key, sex, weight)
    usable = [item for item in sets if item[0] > 0 or ref["unit"] == "added"]
    if not usable:
        return Standing(exercise, ref_key, "no_sets", scale=scale, limits=limits)
    top = max(usable, key=lambda item: scale.to_table(item[0], item[1]))
    value = scale.to_table(top[0], top[1])
    pct = round(percent_of(value, limits), 1)
    return Standing(exercise, ref_key, None, pct, division_of(pct), Best(top[0], top[1], top[2], top[3], top[4]), scale, limits)


def check_plausibility(rows: list[Standing]) -> None:
    """Machines far from the free weights get no rank; a dumbbell far above may be logged as both together."""
    free = [row.percent for row in rows if row.percent is not None and references()[row.reference]["kind"] == "free"]
    if len(free) < 3:
        return
    median = statistics.median(free)
    for row in rows:
        if row.percent is None:
            continue
        ref = references()[row.reference]
        gap = row.percent - median
        if ref["kind"] in ("machine", "cable") and abs(gap) > PLAUSIBLE_SPREAD:
            row.reason, row.percent, row.division = "implausible", None, None
        elif ref["unit"] == "per_hand" and gap > PLAUSIBLE_SPREAD and row.exercise.load_reading is None:
            row.suspect = "Trägst du hier beide Hanteln zusammen ein? Dann stell es in der Übung auf „beide zusammen“."


def standings(db: Session, user: User, today: date | None = None) -> tuple[list[Standing], dict]:
    from app.services.nutrition_native import berlin_today

    today = today or berlin_today()
    prefs = preferences(db, user.id)
    sex = prefs.get("strength_sex") or "m"
    weight = bodyweight(db, user.id, today)
    exercises = db.query(ForgeExercise).filter(ForgeExercise.user_id == user.id).order_by(ForgeExercise.name).all()
    sets = best_sets(db, user.id, today)
    rows = [standing(exercise, sets.get(exercise.id, []), sex, weight) for exercise in exercises]
    check_plausibility(rows)
    return rows, {"sex": sex, "bodyweight": weight, "enabled": bool(prefs.get("ranks_enabled", True)), "today": today}


# ── holding a rank ─────────────────────────────────────────────────────────────────

def refresh(db: Session, user: User, *, session_id=None, today: date | None = None) -> list[ForgeRankEvent]:
    """Promote at once, demote after 7 days below; every change becomes an event. Returns the new events."""
    from app.services.ragnarok import ledger

    ledger.lock_user(db, user.id)                         # two visits at once must not create a rank twice
    rows, context = standings(db, user, today)
    today = context["today"]
    held = {row.exercise_id: row for row in db.query(ForgeExerciseRank).filter(ForgeExerciseRank.user_id == user.id)}
    events: list[ForgeRankEvent] = []
    for row in rows:
        current = held.get(row.exercise.id)
        if row.division is None:
            continue
        if current is None:
            db.add(ForgeExerciseRank(exercise_id=row.exercise.id, user_id=user.id, division=row.division, percent=row.percent,
                                     e1rm=row.best and round(row.scale.to_table(row.best.weight, row.best.reps), 1), bodyweight=context["bodyweight"]))
            events.append(ForgeRankEvent(user_id=user.id, exercise_id=row.exercise.id, from_division=None, to_division=row.division,
                                         percent=row.percent, session_id=session_id, reason="start"))
            continue
        current.percent, current.bodyweight = row.percent, context["bodyweight"]
        current.e1rm = round(row.scale.to_table(row.best.weight, row.best.reps), 1)
        if row.division > current.division:
            events.append(ForgeRankEvent(user_id=user.id, exercise_id=row.exercise.id, from_division=current.division,
                                         to_division=row.division, percent=row.percent, session_id=session_id, reason="kraft"))
            current.division, current.below_since = row.division, None
        elif row.division < current.division:
            if current.below_since is None:
                current.below_since = today
            elif (today - current.below_since).days >= DEMOTION_DAYS:
                events.append(ForgeRankEvent(user_id=user.id, exercise_id=row.exercise.id, from_division=current.division,
                                             to_division=row.division, percent=row.percent, session_id=None, reason="abstieg"))
                current.division, current.below_since = row.division, None
        else:
            current.below_since = None
    for event in events:
        db.add(event)
    db.flush()
    return events


# ── the view ───────────────────────────────────────────────────────────────────────

def _round_up(value: float, step: float = 0.5) -> float:
    return math.ceil(value / step - 1e-9) * step


def exercise_view(row: Standing, held: ForgeExerciseRank | None, context: dict) -> dict:
    ref = references().get(row.reference or "")
    out: dict[str, Any] = {
        "exercise_id": str(row.exercise.id), "name": row.exercise.name, "equipment": row.exercise.equipment,
        "reference": row.reference, "reference_name": ref["name"] if ref else None, "approximate": bool(row.exercise.rank_approximate),
        "kind": ref["kind"] if ref else None, "unit": ref["unit"] if ref else None, "reading": row.exercise.load_reading,
        "reason": REASONS.get(row.reason) if row.reason else None, "suspect": row.suspect, "rank": None,
    }
    if row.limits is not None:
        out["scale"] = {"factor": row.scale.factor, "offset": row.scale.offset}
        out["thresholds"] = [{**describe(i), "value": round(value_at(division_bounds(i)[0], row.limits), 1)} for i in range(LEGEND + 1)]
    if row.percent is None or row.division is None:
        return out
    shown = held.division if held is not None and held.division > row.division else row.division
    out["rank"] = {**describe(shown), "percent": row.percent, "live_division": row.division,
                   "falling": bool(held and held.below_since and held.division > row.division),
                   "below_since": held.below_since.isoformat() if held and held.below_since else None}
    best = row.best
    out["best"] = {"weight": best.weight, "reps": best.reps, "date": best.day.isoformat(),
                   "e1rm": round(row.scale.to_table(best.weight, best.reps), 1)}
    if shown < LEGEND:
        target = value_at(division_bounds(shown + 1)[0], row.limits)           # in the table's unit
        logged_e1rm = target / row.scale.factor                              # back to (logged + offset) as 1RM
        reps_needed = math.ceil(max(0.0, (logged_e1rm / (best.weight + row.scale.offset) - 1) * 30)) if best.weight + row.scale.offset > 0 else None
        out["next"] = {**describe(shown + 1), "table_value": round(target, 1),
                       "reps_at_weight": {"weight": best.weight, "reps": reps_needed} if reps_needed is not None and reps_needed <= MAX_REPS else None,
                       "weight_at_reps": {str(r): _round_up(logged_e1rm / (1 + r / 30) - row.scale.offset) for r in (5, 8, 10)}}
    return out


def overall_of(views: list[dict]) -> dict | None:
    """The average rank: the mean 'stronger than' of every exercise with a rank, on the same ladder."""
    percents = [row["rank"]["percent"] for row in views if row.get("rank")]
    if not percents:
        return None
    mean = round(sum(percents) / len(percents), 1)
    return {**describe(division_of(mean)), "percent": mean, "count": len(percents)}


def overview(db: Session, user: User) -> dict:
    rows, context = standings(db, user)
    held = {row.exercise_id: row for row in db.query(ForgeExerciseRank).filter(ForgeExerciseRank.user_id == user.id)}
    views = [exercise_view(row, held.get(row.exercise.id), context) for row in rows]
    return {
        "enabled": context["enabled"], "sex": context["sex"], "bodyweight": context["bodyweight"],
        "source": standards()["source"], "comparison": standards()["comparison"],
        "overall": overall_of(views), "exercises": views,
        "mapping_pending": any(row.reason == "unmapped" for row in rows),
    }


def session_events(db: Session, user: User, session_id) -> list[dict]:
    events = db.query(ForgeRankEvent, ForgeExercise).join(ForgeExercise, ForgeRankEvent.exercise_id == ForgeExercise.id) \
        .filter(ForgeRankEvent.user_id == user.id, ForgeRankEvent.session_id == session_id).order_by(ForgeRankEvent.id).all()
    return [{"exercise_id": str(ex.id), "name": ex.name, "from": describe(ev.from_division) if ev.from_division is not None else None,
             "to": describe(ev.to_division), "percent": ev.percent, "first": ev.from_division is None} for ev, ex in events]


def history(db: Session, user: User, exercise_id) -> list[dict]:
    rows = db.query(ForgeRankEvent).filter(ForgeRankEvent.user_id == user.id, ForgeRankEvent.exercise_id == exercise_id) \
        .order_by(ForgeRankEvent.id).all()
    return [{"date": (row.created_at or datetime.now(timezone.utc)).date().isoformat(),
             "from": describe(row.from_division)["label"] if row.from_division is not None else None,
             "to": describe(row.to_division)["label"], "percent": row.percent, "reason": row.reason} for row in rows]


# ── the mapping (once per exercise, by the LLM) ───────────────────────────────────

MAPPING_PROMPT = """Ordne eine Übung aus einem Trainingsprotokoll einer Referenzübung zu, für die es Kraftnormen gibt.

Übung: „{name}“ · Ausrüstung: {equipment} · Hauptmuskel: {muscle}{profiles}

Referenzübungen (Schlüssel: Name, Art):
{catalogue}

Regeln:
- Lang- und Kurzhantelübungen bekommen IMMER die nächstverwandte Referenz derselben Bewegung. Ist es nicht genau dieselbe Übung (z. B. Kurzhantel-Preacher-Curl → Kurzhantel-Curl), setze "approximate": true.
- Maschinen und Kabel nur, wenn es wirklich dieselbe Bewegung an einem vergleichbaren Gerät ist. Sonst "reference": null.
- Klimmzüge, Chin-ups und Dips gehören zu ihren Referenzen; andere Körpergewichtsübungen (Liegestütz, Plank, Crunch) bekommen null.
- "confidence": "high" nur, wenn du dir sicher bist, dass Bewegung und Gerät passen.
- "reading": wie das Gewicht vermutlich eingetragen ist: "single" (eine Hantel, eine Seite, ein Arm), "combined" (beide zusammen) oder null, wenn unklar oder bei Langhantel und normalen Maschinen.

Antworte nur mit JSON: {{"reference": "<schlüssel oder null>", "approximate": true|false, "confidence": "high|medium|low", "reading": "single|combined|null"}}"""


def _catalogue() -> str:
    return "\n".join(f"- {key}: {ref['name']} ({ref['kind']})" for key, ref in references().items())


def parse_mapping(text: str) -> dict | None:
    match = re.search(r"\{.*\}", text or "", re.S)
    if not match:
        return None
    try:
        data = json.loads(match.group(0))
    except ValueError:
        return None
    reference = data.get("reference")
    if reference in (None, "null", ""):
        reference = None
    elif reference not in references():
        return None
    confidence = data.get("confidence") if data.get("confidence") in ("high", "medium", "low") else "low"
    reading = data.get("reading") if data.get("reading") in ("single", "combined") else None
    return {"reference": reference, "approximate": bool(data.get("approximate")), "confidence": confidence, "reading": reading}


async def ask_llm(prompt: str) -> str:
    from openai import AsyncOpenAI

    client = AsyncOpenAI(api_key=settings.openai_api_key, base_url=settings.openai_base_url)
    response = await asyncio.wait_for(client.chat.completions.create(
        model=settings.openai_model, messages=[{"role": "user", "content": prompt}],
        extra_body={"reasoning": {"effort": "low"}},
    ), timeout=40)
    return response.choices[0].message.content or ""


async def map_exercise(exercise: ForgeExercise) -> dict | None:
    profiles = ", ".join(p.name for p in exercise.machine_profiles)
    prompt = MAPPING_PROMPT.format(name=exercise.name, equipment=exercise.equipment, muscle=exercise.primary_muscle_group,
                                   profiles=f" · Geräteprofil: {profiles}" if profiles else "", catalogue=_catalogue())
    try:
        return parse_mapping(await ask_llm(prompt))
    except Exception:  # noqa: BLE001 - tried again on the next visit
        log.exception("Could not map exercise %s to a rank reference", exercise.id)
        return None


def apply_mapping(exercise: ForgeExercise, mapping: dict) -> None:
    exercise.rank_reference = mapping["reference"]
    exercise.rank_approximate = mapping["approximate"]
    exercise.rank_confidence = mapping["confidence"]
    if exercise.load_reading is None and mapping["reading"]:
        exercise.load_reading = mapping["reading"]
    exercise.rank_mapped_at = datetime.now(timezone.utc)


async def map_pending(user_id, limit: int = 40) -> int:
    """Map the user's exercises that were never looked at (new ones and, once, all old ones)."""
    from app.database import SessionLocal

    db = SessionLocal()
    try:
        exercises = db.query(ForgeExercise).filter(ForgeExercise.user_id == user_id, ForgeExercise.rank_mapped_at.is_(None)).limit(limit).all()
        done = 0
        for exercise in exercises:
            mapping = await map_exercise(exercise)
            if mapping is None:
                continue
            apply_mapping(exercise, mapping)
            db.commit()
            done += 1
        if done:
            user = db.get(User, user_id)
            refresh(db, user)
            db.commit()
        return done
    finally:
        db.close()


# ── tools for the coach and MCP ───────────────────────────────────────────────────

def _find(rows: list[dict], name: str) -> dict | None:
    wanted = (name or "").strip().casefold()
    return next((row for row in rows if row["name"].casefold() == wanted), None) or \
        next((row for row in rows if wanted and wanted in row["name"].casefold()), None)


async def tool_list_ranks(db: Session, user: User, _args: dict) -> dict:
    data = overview(db, user)
    overall = data["overall"]
    return {"sex": data["sex"], "bodyweight_kg_7d": data["bodyweight"], "source": data["source"], "comparison_group": data["comparison"],
            "overall_rank": {"rank": overall["label"], "average_stronger_than_percent": overall["percent"], "from_exercises": overall["count"]} if overall else None,
            "exercises": [{"name": row["name"], "rank": row["rank"]["label"] if row["rank"] else None,
                           "stronger_than_percent": row["rank"]["percent"] if row["rank"] else None,
                           "reference": row["reference_name"], "approximate": row["approximate"], "why_no_rank": row["reason"]}
                          for row in data["exercises"]]}


async def tool_exercise_rank(db: Session, user: User, args: dict) -> dict:
    return exercise_rank_info(db, user, args)


def exercise_rank_info(db: Session, user: User, args: dict) -> dict:
    data = overview(db, user)
    row = _find(data["exercises"], args.get("exercise_name", ""))
    if row is None:
        return {"error": "Übung nicht gefunden. Nutze list_ranks für die Namen."}
    unit = {"total": "kg gesamt", "per_hand": "kg pro Hantel", "per_side": "kg pro Seite", "added": "kg Körpergewicht plus Zusatzgewicht"}.get(row.get("unit") or "", "kg")
    return {**{k: row.get(k) for k in ("name", "reference_name", "approximate", "reading", "reason", "suspect", "best", "next")},
            "rank": row["rank"], "bodyweight_kg_7d": data["bodyweight"], "sex": data["sex"], "table_unit": unit,
            "limits_at_your_bodyweight": [{"label": t["label"], "from_value": t["value"]} for t in row.get("thresholds", [])],
            "how_it_works": "Beste geschätzte 1RM (Epley) der letzten 8 Wochen aus Arbeitssätzen mit 1–12 Wdh., verglichen mit der "
                            "Strength-Level-Tabelle bei deinem Geschlecht und Körpergewicht (7-Tage-Schnitt). Aufstieg sofort, "
                            "Abstieg nach 7 Tagen unter der Grenze.",
            "comparison_group": data["comparison"], "source": data["source"]}


async def tool_strength_standards(db: Session, user: User, args: dict) -> dict:
    key = args.get("reference") or ""
    if key not in references():
        match = _find([{"name": ref["name"], "key": k} for k, ref in references().items()], key)
        key = match["key"] if match else ""
    if not key:
        return {"error": "Unbekannte Referenz.", "references": {k: ref["name"] for k, ref in references().items()}}
    prefs = preferences(db, user.id)
    sex = args.get("sex") or prefs.get("strength_sex") or "m"
    from app.services.nutrition_native import berlin_today

    weight = float(args.get("bodyweight") or bodyweight(db, user.id, berlin_today()) or 80.0)
    limits = norms(key, sex, weight)
    ref = references()[key]
    return {"reference": ref["name"], "sex": sex, "bodyweight": weight, "unit": ref["unit"],
            "levels": [{"level": name, "stronger_than_percent": pct, "value": round(v, 1)} for name, pct, v in zip(standards()["levels"], ANCHORS, limits)],
            "divisions": [{"label": describe(i)["label"], "from_value": round(value_at(division_bounds(i)[0], limits), 1)} for i in range(LEGEND + 1)],
            "source": standards()["source"], "comparison_group": standards()["comparison"]}


async def tool_rank_history(db: Session, user: User, args: dict) -> dict:
    exercise = next((e for e in db.query(ForgeExercise).filter(ForgeExercise.user_id == user.id)
                     if e.name.casefold() == (args.get("exercise_name") or "").strip().casefold()), None)
    if exercise is None:
        return {"error": "Übung nicht gefunden."}
    return {"name": exercise.name, "changes": history(db, user, exercise.id)}


def _declaration(name: str, description: str, properties: dict, required: list[str] | None = None) -> dict:
    return {"type": "function", "function": {"name": name, "description": description,
                                             "parameters": {"type": "object", "properties": properties, "required": required or []}}}


RANK_TOOLS = {"list_ranks": tool_list_ranks, "get_exercise_rank": tool_exercise_rank,
              "get_strength_standards": tool_strength_standards, "get_rank_history": tool_rank_history}
RANK_STATUS_TEXT = {"list_ranks": "Ich schaue mir deine Ränge an.", "get_exercise_rank": "Ich prüfe deinen Rang in dieser Übung.",
                    "get_strength_standards": "Ich lese die Normtabelle.", "get_rank_history": "Ich schaue mir deine Auf- und Abstiege an."}
RANK_DECLARATIONS = [
    _declaration("list_ranks", "The overall rank (average of all ranked exercises) and every exercise with its strength rank (Eisen I … Meister III, Legende) and 'stronger than X %' from the Strength Level standards; for exercises without a rank the reason.", {}),
    _declaration("get_exercise_rank", "Why the user has a rank in one exercise: best estimated 1RM with set and date, bodyweight, the limits of every step at their bodyweight and what is missing for the next step. Explain from these numbers, never estimate yourself.",
                 {"exercise_name": {"type": "string", "description": "Exact or partial exercise name"}}, ["exercise_name"]),
    _declaration("get_strength_standards", "The Strength Level table of one reference exercise at a sex and bodyweight: the five levels with their percentiles and the derived steps. Says who the comparison group is.",
                 {"reference": {"type": "string", "description": "Reference key or name, e.g. bench-press"}, "sex": {"type": "string", "enum": ["m", "w"]},
                  "bodyweight": {"type": "number", "description": "kg; default the user's 7-day average"}}, ["reference"]),
    _declaration("get_rank_history", "Rank promotions and demotions of one exercise with dates.", {"exercise_name": {"type": "string"}}, ["exercise_name"]),
]
