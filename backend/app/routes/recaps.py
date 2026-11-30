"""Weekly recaps: the newest one for the home screen, the archive, and decisions on proposals."""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import User, WeeklyRecap
from app.services import weekly_recap
from app.services.nutrition_native import berlin_today
from app.services.profile_goals import GoalError

router = APIRouter(prefix="/api/recaps", tags=["Weekly recaps"])


class DecisionRequest(BaseModel):
    accepted: bool


def _owned(db: Session, user: User, recap_id: UUID) -> WeeklyRecap:
    recap = db.query(WeeklyRecap).filter(WeeklyRecap.id == recap_id, WeeklyRecap.user_id == user.id).first()
    if recap is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rückblick nicht gefunden.")
    return recap


@router.get("")
def list_recaps(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """All recaps, newest first (headline only)."""
    recaps = db.query(WeeklyRecap).filter(WeeklyRecap.user_id == current_user.id).order_by(WeeklyRecap.week_start.desc()).all()
    return [weekly_recap.summary(recap) for recap in recaps]


@router.get("/latest")
def latest_recap(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The newest recap with its payload, or null; ``seen`` decides whether the home screen shows it."""
    recap = db.query(WeeklyRecap).filter(WeeklyRecap.user_id == current_user.id).order_by(WeeklyRecap.week_start.desc()).first()
    return weekly_recap.serialize(recap) if recap else None


@router.post("/generate")
async def generate_recap(force: bool = False, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create the recap of the last full week now (normally the Monday night job does this)."""
    recap = await weekly_recap.generate(db, current_user, weekly_recap.last_full_week(berlin_today()), force=force)
    return weekly_recap.serialize(recap)


@router.get("/{recap_id}")
def get_recap(recap_id: UUID, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return weekly_recap.serialize(_owned(db, current_user, recap_id))


@router.post("/{recap_id}/seen")
def mark_seen(recap_id: UUID, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    recap = _owned(db, current_user, recap_id)
    if recap.seen_at is None:
        recap.seen_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(recap)
    return weekly_recap.serialize(recap)


@router.post("/{recap_id}/proposals/{proposal_id}")
def decide_proposal(recap_id: UUID, proposal_id: str, data: DecisionRequest,
                    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Accept (applies the new goal) or keep a proposal."""
    recap = _owned(db, current_user, recap_id)
    try:
        recap = weekly_recap.decide(db, current_user, recap, proposal_id, data.accepted)
    except (weekly_recap.RecapError, GoalError) as error:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    return weekly_recap.serialize(recap)
