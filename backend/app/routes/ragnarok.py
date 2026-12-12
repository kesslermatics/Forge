"""Ragnarök, the base-building game (docs/spiel-konzept.md). While it is being built only RAGNAROK_USERS see it;
everyone else gets ``{"access": false}`` and the app shows "Ragnarök – im Bau"."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import User
from app.services.ragnarok import service

router = APIRouter(prefix="/api/ragnarok", tags=["Ragnarök"])


class SeenBody(BaseModel):
    booking_id: int | None = None
    stage: int | None = None
    welcomed: bool | None = None


def _require(user: User) -> None:
    if not service.allowed(user):
        raise HTTPException(status_code=403, detail="Ragnarök ist noch im Bau.")


@router.get("")
def get_state(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return service.state(db, current_user)


@router.post("/seen")
def post_seen(body: SeenBody, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    try:
        service.mark_seen(db, current_user, booking_id=body.booking_id, stage=body.stage, welcomed=body.welcomed)
    except service.RagnarokError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return {"ok": True}


@router.get("/chronicle")
def get_chronicle(before_id: int | None = None, limit: int = 40, current_user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    _require(current_user)
    return {"lines": service.chronicle(db, current_user.id, before_id=before_id, limit=max(1, min(limit, 100)))}


@router.get("/trials/{trial_id}/heid")
async def get_heid(trial_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    try:
        return await service.heid_for_trial(db, current_user, trial_id)
    except service.RagnarokError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
