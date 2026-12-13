"""Small per-user switches for the app surface (Home ordering). They never change any scoring."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from typing import Literal

from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import User, UserUiPreference

router = APIRouter(prefix="/api/preferences", tags=["Preferences"])

PREFERENCE_DEFAULTS = {"photo_card_due_first": True, "weigh_in_first_morning": True, "ragnarok_enabled": True,
                       "ranks_enabled": True, "strength_sex": "m"}


class PreferencesUpdate(BaseModel):
    photo_card_due_first: bool | None = None
    weigh_in_first_morning: bool | None = None
    ragnarok_enabled: bool | None = None          # off: no tab, no Home card, no page in the training story
    ranks_enabled: bool | None = None             # off: no ranks in training, no rank page in the story
    strength_sex: Literal["m", "w"] | None = None  # which strength standards the ranks use


@router.get("")
def get_preferences(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(UserUiPreference, current_user.id)
    return {**PREFERENCE_DEFAULTS, **((row.data if row else None) or {})}


@router.patch("")
def update_preferences(body: PreferencesUpdate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(UserUiPreference, current_user.id)
    if row is None:
        row = UserUiPreference(user_id=current_user.id, data={})
        db.add(row)
    merged = {**PREFERENCE_DEFAULTS, **(row.data or {})}
    merged.update({key: value for key, value in body.model_dump().items() if value is not None})
    row.data = merged
    db.commit()
    return merged
