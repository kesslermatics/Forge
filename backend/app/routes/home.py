"""Everything the home screen shows, in one answer.

The page used to ask nineteen times and every card appeared when its own answer came, so the page kept moving under
the finger. Now it is drawn once, complete.
"""
from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends
from fastapi.encoders import jsonable_encoder
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.dependencies import get_current_user
from app.models import (
    ForgePlanExercise, ForgeProgramRoutine, ForgeProgressPhoto, ForgeTrainingPlan, ForgeTrainingProgram, RagnarokFight, User,
)
from app.routes import briefing, crave_inbox, forge, goals, nutrition_tracking, preferences, ranks, recaps, user
from app.schemas import ForgeSessionResponse
from app.services import forge_home
from app.services.nutrition_native import berlin_today
from app.services.ragnarok import pause as ragnarok_pause
from app.services.ragnarok import service as ragnarok_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/home", tags=["Home"])


def _training(db: Session, current_user: User) -> dict[str, Any]:
    """The routine that is due and the others to choose from, by name and size only (the plan page has the rest)."""
    program = db.query(ForgeTrainingProgram).options(
        selectinload(ForgeTrainingProgram.routines).joinedload(ForgeProgramRoutine.plan),
    ).filter(
        ForgeTrainingProgram.user_id == current_user.id, ForgeTrainingProgram.is_active.is_(True),
    ).order_by(ForgeTrainingProgram.created_at).first()
    if program is None or not program.routines:
        return {"mode": None, "program_id": None, "routine_id": None, "plans": []}
    distinct: dict[Any, ForgeTrainingPlan] = {item.plan.id: item.plan for item in program.routines}
    sizes = dict(db.query(ForgePlanExercise.plan_id, func.count(ForgePlanExercise.id)).filter(
        ForgePlanExercise.plan_id.in_(distinct)).group_by(ForgePlanExercise.plan_id).all())
    if program.mode == "weekly":
        weekday = datetime.now(ZoneInfo("Europe/Berlin")).weekday()
        due = next((item.plan for item in program.routines if weekday in (item.weekdays or [])), None)
    else:
        due = program.routines[program.rotation_cursor % len(program.routines)].plan
    return {
        "mode": program.mode,
        "program_id": program.id,
        "routine_id": due.id if due else None,
        "plans": [{
            "id": plan.id, "name": plan.name, "description": plan.description, "plan_type": plan.plan_type,
            "default_duration_minutes": plan.default_duration_minutes, **forge.plan_image_facts(plan),
            "exercise_count": sizes.get(plan.id, 0),
        } for plan in distinct.values()],
    }


def _active(db: Session, current_user: User) -> dict | None:
    session = forge.get_active_session(current_user=current_user, db=db)
    return ForgeSessionResponse.model_validate(session).model_dump(mode="json") if session else None


def _latest_photo(db: Session, current_user: User) -> str | None:
    latest = db.query(func.max(ForgeProgressPhoto.taken_on)).filter(ForgeProgressPhoto.user_id == current_user.id).scalar()
    return latest.isoformat() if latest else None


def _ragnarok_card(db: Session, current_user: User) -> bool:
    """Whether the creature of the week gets a place on Home. Its own answer takes longer and fills the place later."""
    if not ragnarok_service.allowed(current_user) or ragnarok_pause.current(ragnarok_pause.of(db, current_user.id)):
        return False
    return db.query(RagnarokFight.id).filter(RagnarokFight.user_id == current_user.id).first() is not None


@router.get("")
def get_home(background: BackgroundTasks, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """One part failing leaves only its own card out: it is `null` then."""
    today = berlin_today()
    who = {"current_user": current_user, "db": db}
    parts: dict[str, Callable[[], Any]] = {
        "me": lambda: user.account(db, current_user),
        "preferences": lambda: preferences.get_preferences(**who),
        "training": lambda: _training(db, current_user),
        "active": lambda: _active(db, current_user),
        "facts": lambda: forge_home.home(db, current_user),
        "weights": lambda: briefing.get_weight_history(**who, days=90, start_date=None),
        "clothing": lambda: briefing.get_weight_clothing(**who),
        "day": lambda: nutrition_tracking.get_day(date=today, **who),
        "inbox": lambda: crave_inbox.list_inbox(**who),
        "consistency": lambda: briefing.get_consistency(**who),
        "recap": lambda: recaps.latest_recap(**who),
        "ranks": lambda: ranks.get_ranks(background, **who),
        "note": lambda: goals.read_day_note(date=today, **who),
        "latest_photo": lambda: _latest_photo(db, current_user),
        "ragnarok": lambda: _ragnarok_card(db, current_user),
    }
    answer: dict[str, Any] = {"date": today.isoformat()}
    failed: list[str] = []
    for name, build in parts.items():
        try:
            answer[name] = jsonable_encoder(build())
        except Exception:  # noqa: BLE001 - the rest of the page is still worth showing
            logger.exception("Home: %s konnte nicht geladen werden", name)
            db.rollback()
            answer[name] = None
            failed.append(name)
    answer["failed"] = failed
    return answer
