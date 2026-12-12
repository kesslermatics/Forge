"""The training archive: every completed session with its volume and new records, and the wall of
records in the order they were set. Months and the calendar are built from this in the app.
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import User
from app.services.forge_session_adapter import completed_forge_workouts
from app.services.records import best as _best, identity as _key, working as _working
from app.services.session_story import _volume

MAX_SESSIONS = 500


def overview(db: Session, user: User) -> dict:
    history = completed_forge_workouts(db, user.id, newest_first=False)
    best: dict[tuple, float] = {}
    sessions, records = [], []
    for workout in history:
        new_records = 0
        for exercise in workout.get("exercises", []):
            top = _best(_working(exercise))
            if not top or not top["e1rm_kg"]:
                continue
            key = _key(exercise)
            previous = best.get(key)
            if previous and top["e1rm_kg"] > previous:
                new_records += 1
                records.append({
                    "date": workout["local_date"], "session_id": workout["id"], "exercise": exercise["title"],
                    "weight_kg": top["weight_kg"], "reps": top["reps"], "e1rm_kg": top["e1rm_kg"], "previous_e1rm_kg": round(previous, 1),
                })
            best[key] = max(previous or 0.0, top["e1rm_kg"])
        sessions.append({
            "id": workout["id"], "name": workout["title"], "plan_id": workout["source_plan_id"], "date": workout["local_date"],
            "minutes": round(workout.get("duration_min") or 0), "volume_kg": round(_volume(workout)),
            "sets": sum(len(_working(exercise)) for exercise in workout.get("exercises", [])), "records": new_records,
        })
    sessions.reverse()
    records.reverse()
    return {"sessions": sessions[:MAX_SESSIONS], "records": records[:MAX_SESSIONS]}
