"""Ranks per exercise (docs/raenge-konzept.md): the overview for training, the promotions of one session for the
story, the history, and how the weight of an exercise is entered."""
from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import ForgeExercise, User
from app.services import ranks

router = APIRouter(prefix="/api/forge/ranks", tags=["Ranks"])


@router.get("")
def get_ranks(background: BackgroundTasks, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ranks.refresh(db, current_user)
    db.commit()
    data = ranks.overview(db, current_user)
    if data["mapping_pending"]:
        background.add_task(ranks.map_pending, current_user.id)
    return data


@router.get("/session/{session_id}")
def get_session_ranks(session_id: UUID, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"events": ranks.session_events(db, current_user, session_id)}


@router.get("/{exercise_id}/history")
def get_rank_history(exercise_id: UUID, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"changes": ranks.history(db, current_user, exercise_id)}


class ReadingBody(BaseModel):
    reading: Literal["single", "combined"] | None = None


@router.put("/{exercise_id}/reading")
def set_reading(exercise_id: UUID, body: ReadingBody, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Weight entered as one side/dumbbell or both together: the rank is computed again at once."""
    exercise = db.query(ForgeExercise).filter(ForgeExercise.id == exercise_id, ForgeExercise.user_id == current_user.id).first()
    if exercise is None:
        raise HTTPException(status_code=404, detail="Übung nicht gefunden.")
    exercise.load_reading = body.reading
    db.flush()
    ranks.refresh(db, current_user)
    db.commit()
    return {"ok": True}
