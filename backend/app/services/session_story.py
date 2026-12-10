"""Session story: the short full-screen story played right after a workout.

Python computes every number from the session and the history before it (volume, new records,
each exercise against the last time, weekly sets per muscle). The LLM only writes the headline,
one coach sentence and an everyday object as weight comparison; without it the story still works.

The numbers come at once (``build``) so the story can play; the texts follow in a second request
(``texts``) that waits for the LLM. Once written they are cached and arrive with the numbers.

The payload matches ``frontend/src/components/sessionStory/types.ts``.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.models import ForgeSessionStory, ForgeWorkoutSession, User
from app.services.ai_service import _canonical_forge_muscle, _clean_json, _openai_client
from app.services.analytics_tools import LANDMARKS
from app.services.forge_session_adapter import LOCAL_TZ, completed_forge_workouts
from app.services.weekly_recap import MUSCLE_LABELS, _comparison, _text

log = logging.getLogger(__name__)

# The texts load while the story already plays; a miss is retried on the next open.
LLM_TIMEOUT_S = 12
# Headline, one sentence and a comparison need no long thinking: "low" answers in about 2 s
# instead of about 7 s with the model's default thinking.
REASONING_EFFORT = "low"
# Best set within ±1 % of last time counts as the same level.
SAME_BAND = 0.01
MAX_RECORDS = 3


class StoryError(Exception):
    pass


def _e1rm(weight: Any, reps: Any) -> float | None:
    """Epley, as the app shows it live during the workout."""
    if not isinstance(weight, (int, float)) or not isinstance(reps, int) or weight <= 0 or reps < 1:
        return None
    return round(weight * (1 + reps / 30), 1)


def _working(exercise: dict) -> list[dict]:
    return [
        item for item in exercise.get("sets", [])
        if item.get("type") != "warmup" and isinstance(item.get("reps"), int) and item["reps"] > 0
    ]


def _key(exercise: dict) -> tuple[str, str]:
    return (exercise.get("exercise_id") or str(exercise.get("title", "")).casefold(), exercise.get("machine_profile") or "")


def _best(sets: list[dict]) -> dict | None:
    """Heaviest set by estimated 1RM; for bodyweight sets the one with most reps."""
    weighted = [(value, item) for item in sets if (value := _e1rm(item.get("weight_kg"), item.get("reps")))]
    if weighted:
        value, item = max(weighted, key=lambda pair: pair[0])
        return {"weight_kg": item["weight_kg"], "reps": item["reps"], "e1rm_kg": value}
    if sets:
        item = max(sets, key=lambda entry: entry["reps"])
        return {"weight_kg": None, "reps": item["reps"], "e1rm_kg": None}
    return None


def _volume(workout: dict) -> float:
    return sum(
        item["weight_kg"] * item["reps"]
        for exercise in workout.get("exercises", []) for item in _working(exercise)
        if isinstance(item.get("weight_kg"), (int, float)) and item["weight_kg"] > 0
    )


def _verdict(best: dict | None, last: dict | None) -> tuple[str, float | None]:
    if best is None:
        return "none", None
    if last is None:
        return "new", None
    if best["e1rm_kg"] and last["e1rm_kg"]:
        change = (best["e1rm_kg"] - last["e1rm_kg"]) / last["e1rm_kg"]
    elif best["e1rm_kg"] is None and last["e1rm_kg"] is None:
        change = (best["reps"] - last["reps"]) / max(1, last["reps"])
    else:
        return "new", None
    verdict = "up" if change > SAME_BAND else "down" if change < -SAME_BAND else "same"
    return verdict, round(change * 100, 1)


def _muscles(today: dict, week: list[dict]) -> list[dict]:
    """Muscles hit today: effective sets today and this week so far (primary 1, secondary 0.5)."""
    def count(workouts: list[dict]) -> dict[str, float]:
        sets: dict[str, float] = defaultdict(float)
        for workout in workouts:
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
        return sets

    today_sets, week_sets = count([today]), count(week)
    rows = [
        {"muscle": MUSCLE_LABELS.get(muscle, muscle), "today": round(today_sets[muscle] * 2) / 2,
         "week": round(week_sets[muscle] * 2) / 2, "mev": mev, "mav_low": mav_low, "mav_high": mav_high}
        for muscle, (mev, mav_low, mav_high, _mrv) in LANDMARKS.items() if today_sets.get(muscle)
    ]
    rows.sort(key=lambda row: (-row["today"], -row["week"]))
    return rows


def _signature(session: ForgeWorkoutSession) -> str:
    logged = [
        (str(exercise.source_exercise_id), exercise.name, item.set_type, item.actual_weight_kg, item.actual_reps)
        for exercise in session.exercises for item in exercise.sets if item.completed
    ]
    raw = json.dumps([logged, session.training_note or "", session.cardio_minutes], default=str)
    return hashlib.sha256(raw.encode()).hexdigest()


def compute(db: Session, user: User, session: ForgeWorkoutSession) -> tuple[dict, dict]:
    """The numbers of the story and the context the LLM writes from."""
    if session.status != "completed" or session.completed_at is None:
        raise StoryError("Die Story gibt es erst nach dem Training.")
    local_day = session.started_at.astimezone(LOCAL_TZ).date()
    history = completed_forge_workouts(db, user.id, until=local_day)
    today = next((workout for workout in history if workout["id"] == str(session.id)), None)
    if today is None:
        raise StoryError("Training nicht gefunden.")
    started = session.started_at.isoformat()
    before = [workout for workout in history if workout["id"] != today["id"] and workout["start_time"] < started]  # newest first

    # Best estimated 1RM of every exercise before today, and the last time it was trained.
    prior_best: dict[tuple, float] = {}
    last_time: dict[tuple, dict] = {}
    for workout in before:
        for exercise in workout.get("exercises", []):
            sets = _working(exercise)
            if not sets:
                continue
            key = _key(exercise)
            if key not in last_time:
                last_time[key] = {**(_best(sets) or {}), "date": workout["local_date"]}
            for item in sets:
                value = _e1rm(item.get("weight_kg"), item.get("reps"))
                if value:
                    prior_best[key] = max(prior_best.get(key, 0.0), value)

    exercises, records = [], []
    for exercise in today.get("exercises", []):
        sets = _working(exercise)
        if not sets:
            continue
        key = _key(exercise)
        best = _best(sets)
        last = last_time.get(key)
        verdict, change = _verdict(best, last if last and last.get("reps") else None)
        exercises.append({
            "name": exercise["title"],
            "sets": [{"weight_kg": item.get("weight_kg"), "reps": item["reps"]} for item in sets],
            "best": best,
            "last": last if last and last.get("reps") else None,
            "verdict": verdict,
            "change_pct": change,
        })
        previous = prior_best.get(key)
        if best and best["e1rm_kg"] and previous and best["e1rm_kg"] > previous:
            records.append({
                "exercise": exercise["title"], "weight_kg": best["weight_kg"], "reps": best["reps"],
                "e1rm_kg": best["e1rm_kg"], "previous_e1rm_kg": round(previous, 1),
                "_gain": (best["e1rm_kg"] - previous) / previous,
            })
    records.sort(key=lambda record: -record["_gain"])
    records = [{k: v for k, v in record.items() if k != "_gain"} for record in records[:MAX_RECORDS]]

    # The same routine last time; ad-hoc sessions compare with the last one of the same name.
    same = next((workout for workout in before if (
        today["source_plan_id"] and workout["source_plan_id"] == today["source_plan_id"]
    ) or (not today["source_plan_id"] and workout["title"] == today["title"])), None)

    monday = local_day - timedelta(days=local_day.weekday())
    week = [workout for workout in history if monday.isoformat() <= workout["local_date"] <= local_day.isoformat() and workout["start_time"] <= started]
    all_working = [item for exercise in today.get("exercises", []) for item in _working(exercise)]
    heaviest = max(
        ((exercise["title"], item) for exercise in today.get("exercises", []) for item in _working(exercise)
         if isinstance(item.get("weight_kg"), (int, float)) and item["weight_kg"] > 0),
        key=lambda pair: pair[1]["weight_kg"], default=None,
    )
    volume = _volume(today)
    story = {
        "session": {
            "id": str(session.id),
            "name": session.name,
            "date": local_day.isoformat(),
            "duration_min": round(today.get("duration_min") or 0),
            "cardio_minutes": session.cardio_minutes if session.cardio_done else None,
            "exercises": len(exercises),
            "sets": len(all_working),
            "reps": sum(item["reps"] for item in all_working),
        },
        "week": {"start": monday.isoformat(), "session_number": len(week)},
        "volume_kg": round(volume),
        "previous": {
            "date": same["local_date"], "volume_kg": round(_volume(same)), "duration_min": round(same.get("duration_min") or 0),
        } if same else None,
        "heaviest": {"exercise": heaviest[0], "weight_kg": heaviest[1]["weight_kg"], "reps": heaviest[1]["reps"]} if heaviest else None,
        "records": records,
        "exercises": exercises,
        "muscles": _muscles(today, week),
        "comparison": None,
        "headline": "",
        "coach": "",
    }
    context = {
        "session": story["session"],
        "plan_description": today.get("plan_description") or "",
        "volume_kg": story["volume_kg"],
        "previous_same_session": story["previous"],
        "session_number_this_week": len(week),
        "records": records,
        "exercises": [{k: exercise[k] for k in ("name", "best", "last", "verdict", "change_pct")} for exercise in exercises],
        "muscles_this_week": story["muscles"],
        "training_note": today.get("training_note") or "",
        "exercise_notes": [
            {"exercise": exercise["title"], "note": exercise["session_note"]}
            for exercise in today.get("exercises", []) if exercise.get("session_note")
        ],
    }
    return story, context


SYSTEM_PROMPT = """You write the short story Forge, a personal training coach app, plays right after a workout. German, informal "du".
You get the numbers of the workout that just ended; they are correct and final. Return JSON only:
{
  "headline": "max 60 characters, a punchy line about THIS workout (e.g. the record, the comeback, the grind). No emoji, no exclamation spam.",
  "coach": "1-2 sentences, max 220 characters. One concrete observation from the data (an exercise that moved, a stall, a muscle close to its weekly range, a note the user wrote) and what to take into the next session. Never invent numbers; only use numbers from the input.",
  "comparison": {"singular": "Elefantenbaby", "plural": "Elefantenbabys", "unit_kg": 100}
}
comparison: an everyday object, animal or thing whose typical weight makes the moved volume tangible; fun and surprising, not a car every time.
unit_kg must be a realistic weight of ONE such object. Do not use any object listed in used_objects.
If there are no records and most exercises went down, be honest but encouraging; mention notes (sleep, pain, busy gym) if they explain it."""


async def _write(context: dict) -> dict | None:
    try:
        client = _openai_client()
        response = await asyncio.wait_for(client.chat.completions.create(
            model=settings.recap_model or settings.openai_model,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": json.dumps(context, ensure_ascii=False, default=str)},
            ],
            response_format={"type": "json_object"},
            extra_body={"reasoning": {"effort": REASONING_EFFORT}},
        ), timeout=LLM_TIMEOUT_S)
        written = json.loads(_clean_json(response.choices[0].message.content or ""))
        return written if isinstance(written, dict) else None
    except Exception:  # noqa: BLE001 - the story works without texts
        log.exception("Session story texts could not be written")
        return None


def _used_objects(db: Session, user_id, session_id) -> list[str]:
    rows = (db.query(ForgeSessionStory).filter(ForgeSessionStory.user_id == user_id, ForgeSessionStory.session_id != session_id)
            .order_by(ForgeSessionStory.created_at.desc()).limit(12).all())
    return [row.texts["comparison"]["singular"] for row in rows if isinstance((row.texts or {}).get("comparison"), dict) and row.texts["comparison"].get("singular")]


def _shown(texts: dict, volume_kg: float) -> dict:
    """The stored texts as the story shows them; the comparison counts the current volume."""
    comparison = texts.get("comparison")
    if isinstance(comparison, dict) and comparison.get("unit_kg"):
        # Keep the count exact for the current volume.
        comparison = {**comparison, "count": round(volume_kg / comparison["unit_kg"])} if volume_kg else None
        if comparison and comparison["count"] < 1:
            comparison = None
    else:
        comparison = None
    return {"headline": texts.get("headline") or "", "coach": texts.get("coach") or "", "comparison": comparison}


def _stored(db: Session, session: ForgeWorkoutSession) -> ForgeSessionStory | None:
    return db.query(ForgeSessionStory).filter(ForgeSessionStory.session_id == session.id).first()


def build(db: Session, user: User, session: ForgeWorkoutSession) -> dict:
    """The numbers of the story, at once. Texts come along when they are already written for these sets;
    otherwise ``texts_pending`` tells the app to fetch them with ``texts``."""
    story, _context = compute(db, user, session)
    stored = _stored(db, session)
    cached = stored is not None and stored.signature == _signature(session)
    story.update(_shown((stored.texts or {}) if cached else {}, story["volume_kg"]))
    story["texts_pending"] = not cached
    return story


async def texts(db: Session, user: User, session: ForgeWorkoutSession) -> dict:
    """Headline, coach sentence and comparison: from the cache, or written now (waits for the LLM)."""
    story, context = compute(db, user, session)
    signature = _signature(session)
    stored = _stored(db, session)
    if stored is not None and stored.signature == signature:
        return _shown(stored.texts or {}, story["volume_kg"])
    used = _used_objects(db, user.id, session.id)
    written = await _write({**context, "used_objects": used}) or {}
    fresh = {
        "headline": _text(written.get("headline"), 70),
        "coach": _text(written.get("coach"), 240),
        "comparison": _comparison(written.get("comparison"), story["volume_kg"], {name.casefold() for name in used}),
    }
    # Only what the LLM wrote is kept; without it the plain story is shown and the next open tries again.
    if written:
        if stored is None:
            stored = ForgeSessionStory(session_id=session.id, user_id=user.id)
            db.add(stored)
        stored.signature, stored.texts = signature, fresh
        stored.model = settings.recap_model or settings.openai_model
        stored.created_at = datetime.now(timezone.utc)
        try:
            db.commit()
        except IntegrityError:  # a parallel open stored its texts first; these are shown all the same
            db.rollback()
    return _shown(fresh, story["volume_kg"])
