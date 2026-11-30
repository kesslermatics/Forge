"""Weekly and monthly recaps: the one for the home screen, the archive, and decisions on proposals."""

from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import MonthlyRecap, User, WeeklyRecap
from app.services import monthly_recap, weekly_recap
from app.services.nutrition_native import berlin_today
from app.services.profile_goals import GoalError

router = APIRouter(prefix="/api/recaps", tags=["Recaps"])


class DecisionRequest(BaseModel):
    accepted: bool


def _serialize(recap: WeeklyRecap | MonthlyRecap) -> dict:
    return monthly_recap.serialize(recap) if isinstance(recap, MonthlyRecap) else weekly_recap.serialize(recap)


def _owned(db: Session, user: User, recap_id: UUID) -> WeeklyRecap | MonthlyRecap:
    for model in (WeeklyRecap, MonthlyRecap):
        recap = db.query(model).filter(model.id == recap_id, model.user_id == user.id).first()
        if recap is not None:
            return recap
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rückblick nicht gefunden.")


def _period_end(recap: WeeklyRecap | MonthlyRecap):
    if isinstance(recap, MonthlyRecap):
        return monthly_recap._month_end(recap.month_start)
    return recap.week_start + timedelta(days=6)


@router.get("")
def list_recaps(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """All weekly and monthly recaps, newest period first (headline only)."""
    weeks = db.query(WeeklyRecap).filter(WeeklyRecap.user_id == current_user.id).all()
    months = db.query(MonthlyRecap).filter(MonthlyRecap.user_id == current_user.id).all()
    ordered = sorted([*weeks, *months], key=lambda recap: (_period_end(recap), isinstance(recap, MonthlyRecap)), reverse=True)
    return [monthly_recap.summary(recap) if isinstance(recap, MonthlyRecap) else weekly_recap.summary(recap) for recap in ordered]


@router.get("/latest")
def latest_recap(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The recap for the home screen: an unseen monthly one first, then an unseen weekly one, else the newest weekly one."""
    month = (db.query(MonthlyRecap).filter(MonthlyRecap.user_id == current_user.id, MonthlyRecap.seen_at.is_(None))
             .order_by(MonthlyRecap.month_start.desc()).first())
    if month is not None:
        return _serialize(month)
    week = db.query(WeeklyRecap).filter(WeeklyRecap.user_id == current_user.id).order_by(WeeklyRecap.week_start.desc()).first()
    if week is not None:
        return _serialize(week)
    month = db.query(MonthlyRecap).filter(MonthlyRecap.user_id == current_user.id).order_by(MonthlyRecap.month_start.desc()).first()
    return _serialize(month) if month else None


@router.post("/generate")
async def generate_recap(kind: Literal["week", "month"] = "week", force: bool = False,
                         current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create the recap of the last full week or month now (normally the scheduled jobs do this)."""
    if kind == "month":
        recap = await monthly_recap.generate(db, current_user, monthly_recap.last_full_month(berlin_today()), force=force)
    else:
        recap = await weekly_recap.generate(db, current_user, weekly_recap.last_full_week(berlin_today()), force=force)
    return _serialize(recap)


@router.get("/{recap_id}")
def get_recap(recap_id: UUID, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _serialize(_owned(db, current_user, recap_id))


@router.post("/{recap_id}/seen")
def mark_seen(recap_id: UUID, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    recap = _owned(db, current_user, recap_id)
    if recap.seen_at is None:
        recap.seen_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(recap)
    return _serialize(recap)


@router.post("/{recap_id}/proposals/{proposal_id}")
def decide_proposal(recap_id: UUID, proposal_id: str, data: DecisionRequest,
                    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Accept (applies the new goal) or keep a proposal."""
    recap = _owned(db, current_user, recap_id)
    try:
        if isinstance(recap, MonthlyRecap):
            recap = monthly_recap.decide(db, current_user, recap, proposal_id, data.accepted)
        else:
            recap = weekly_recap.decide(db, current_user, recap, proposal_id, data.accepted)
    except (weekly_recap.RecapError, GoalError) as error:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    return _serialize(recap)
