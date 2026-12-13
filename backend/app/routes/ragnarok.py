"""Ragnarök, the base-building game (docs/spiel-konzept.md). While it is being built only RAGNAROK_USERS see it;
everyone else gets ``{"access": false}`` and the app shows "Ragnarök – im Bau"."""
from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import User
from app.services.ragnarok import gyms, images, reviews, service

router = APIRouter(prefix="/api/ragnarok", tags=["Ragnarök"])


class GymBody(BaseModel):
    district: str
    plot: int


class HeartBody(BaseModel):
    exercise_key: str


class ItemBody(BaseModel):
    item: str


class StapleBody(BaseModel):
    staple_key: str


def _schedule(background: BackgroundTasks, jobs: list[gyms.Job]) -> None:
    for kind, row_id in jobs:
        background.add_task(images.run, kind, row_id)


class SeenBody(BaseModel):
    booking_id: int | None = None
    stage: int | None = None
    welcomed: bool | None = None
    tutorial: str | None = None


def _require(user: User) -> None:
    if not service.allowed(user):
        raise HTTPException(status_code=403, detail="Ragnarök ist noch im Bau.")


@router.get("")
def get_state(background: BackgroundTasks, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    fresh: list[gyms.Job] = []
    state = service.state(db, current_user, jobs=fresh)
    if state.get("access"):
        _schedule(background, fresh + [job for job in gyms.stale_jobs(db, current_user.id) if job not in fresh])
        for planned in service.review_jobs(db, current_user, state["city"]):
            background.add_task(reviews.run, current_user.id, planned)
    return state


@router.get("/summary")
def get_summary(background: BackgroundTasks, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The Home card: the creature of the week and what waits in the city."""
    fresh: list[gyms.Job] = []
    state = service.state(db, current_user, jobs=fresh)
    if not state.get("access"):
        return {"access": False}
    _schedule(background, fresh)
    return service.summary(state)


@router.get("/strike/{session_id}")
def get_strike(session_id: str, background: BackgroundTasks, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The page of the training story: what this session did to the creature (null when it did nothing)."""
    fresh: list[gyms.Job] = []
    result = service.strike(db, current_user, session_id, jobs=fresh)
    _schedule(background, fresh)
    return {"strike": result}


def _act(work):
    try:
        return work()
    except (service.RagnarokError, gyms.GymError) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.post("/gyms/{gym_id}/collect")
def post_collect(gym_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    return _act(lambda: service.collect_gold(db, current_user, gym_id))


@router.post("/gyms/{gym_id}/upgrade")
def post_upgrade(gym_id: int, background: BackgroundTasks, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    _schedule(background, _act(lambda: service.upgrade_gym(db, current_user, gym_id)))
    return {"ok": True}


@router.post("/gyms/{gym_id}/equipment")
def post_equipment(gym_id: int, body: ItemBody, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    _act(lambda: service.buy_item(db, current_user, gym_id, body.item))
    return {"ok": True}


@router.delete("/gyms/{gym_id}/equipment/{item}")
def delete_equipment(gym_id: int, item: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    _act(lambda: service.remove_item(db, current_user, gym_id, item))
    return {"ok": True}


@router.post("/gyms/{gym_id}/bar")
def post_bar(gym_id: int, body: StapleBody, background: BackgroundTasks, current_user: User = Depends(get_current_user),
             db: Session = Depends(get_db)):
    _require(current_user)
    _schedule(background, _act(lambda: service.bar_place(db, current_user, gym_id, body.staple_key)))
    return {"ok": True}


@router.delete("/gyms/{gym_id}/bar")
def delete_bar(gym_id: int, staple_key: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    _act(lambda: service.bar_remove(db, current_user, gym_id, staple_key))
    return {"ok": True}


class BeastSeenBody(BaseModel):
    fight_id: int
    damage: float


class PauseBody(BaseModel):
    on: bool


@router.post("/pause")
def post_pause(body: PauseBody, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Phase 8: pause the city (illness, holiday) or play on."""
    _act(lambda: service.set_pause(db, current_user, body.on))
    return {"ok": True}


@router.post("/walhall")
def post_walhall(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    return {"walhall": _act(lambda: service.build_walhall(db, current_user))}


@router.post("/beast/seen")
def post_beast_seen(body: BeastSeenBody, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    service.beast_seen(db, current_user, body.fight_id, body.damage)
    return {"ok": True}


@router.post("/gyms/{gym_id}/reviews-seen")
def post_reviews_seen(gym_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    _act(lambda: service.reviews_seen(db, current_user, gym_id))
    return {"ok": True}


@router.post("/gyms")
def post_gym(body: GymBody, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    try:
        return service.found_gym(db, current_user, body.district, body.plot)
    except (service.RagnarokError, gyms.GymError) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.post("/gyms/{gym_id}/hearts")
def post_heart(gym_id: int, body: HeartBody, background: BackgroundTasks, current_user: User = Depends(get_current_user),
               db: Session = Depends(get_db)):
    _require(current_user)
    try:
        jobs = service.place_heart(db, current_user, gym_id, body.exercise_key)
    except (service.RagnarokError, gyms.GymError) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    _schedule(background, jobs)
    return {"ok": True}


@router.delete("/hearts/{heart_id}")
def delete_heart(heart_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    try:
        service.take_down_heart(db, current_user, heart_id)
    except gyms.GymError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return {"ok": True}


@router.get("/media/{token}")
async def get_media(token: str):
    """A picture of the game. The link itself is signed and expires; no login header, so it works in an <img> tag."""
    key = images.resolve(token)
    if key is None:
        raise HTTPException(status_code=404, detail="Bild nicht gefunden.")
    try:
        content = await run_in_threadpool(images.load, key)
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Bild nicht gefunden.") from error
    return Response(content=content, media_type="image/webp", headers={"Cache-Control": "private, max-age=604800, immutable"})


@router.post("/seen")
def post_seen(body: SeenBody, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require(current_user)
    try:
        service.mark_seen(db, current_user, booking_id=body.booking_id, stage=body.stage, welcomed=body.welcomed, tutorial=body.tutorial)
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
