"""Feuerprobe API: state, banner, the Fehdehandschuh, the Zunftbuch, Zunder, Aufträge, Bahnen and courts."""
from __future__ import annotations

from datetime import date as date_type

from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import User, UserUiPreference
from app.services.feuerprobe import data, jobs, months, service
from app.services.feuerprobe.service import FeuerprobeError

router = APIRouter(prefix="/api/feuerprobe", tags=["Feuerprobe"])
prefs_router = APIRouter(prefix="/api/preferences", tags=["Preferences"])


def _fail(error: Exception) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error))


def _today() -> date_type:
    return data.now_berlin().date()


class InviteCreate(BaseModel):
    stake: str | None = Field(default=None, max_length=service.MAX_STAKE)


class ZunderSend(BaseModel):
    message: str = Field(max_length=300)


class OpenCards(BaseModel):
    value: bool


class Appeal(BaseModel):
    target: str = Field(pattern="^(mine|theirs)$")


class StakePropose(BaseModel):
    text: str = Field(min_length=1, max_length=months.MAX_STAKE)


def _schedule_jobs(db: Session, user: User, background: BackgroundTasks) -> None:
    """Courts and appeals need the LLM: run them after the response, never in the request."""
    duel = service.open_duel(db, user.id)
    if duel is not None and jobs.needs_run(db, duel, data.settled_until()):
        background.add_task(jobs.run_duel, duel.id)


@router.get("/state")
def get_state(background: BackgroundTasks, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Everything the Feuerprobe page shows. Refreshes both Zunftbücher first."""
    result = service.state(db, current_user, full=True)
    _schedule_jobs(db, current_user, background)
    return result


@router.get("/banner")
def get_banner(background: BackgroundTasks, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The small live banner on Home (same refresh, fewer fields)."""
    result = service.state(db, current_user, full=False)
    _schedule_jobs(db, current_user, background)
    return {key: result.get(key) for key in ("member", "today", "settled_until", "first_scoring_day", "me", "duel", "invite",
                                             "courts_unseen")}


@router.post("/start")
def start(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Take part without a rival yet: own Funken, temperature and rank from the next Abstich on."""
    service.ensure_member(db, current_user.id, data.first_scoring_day())
    db.commit()
    return service.state(db, current_user)


@router.post("/invites")
def create_invite(body: InviteCreate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        invite = service.create_invite(db, current_user, body.stake)
    except FeuerprobeError as error:
        db.rollback()
        raise _fail(error) from error
    db.commit()
    return {"token": invite.token, "stake": invite.stake, "expires_at": invite.expires_at.isoformat()}


@router.delete("/invites")
def revoke_invite(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    from datetime import datetime, timezone
    invite = service.pending_invite(db, current_user.id)
    if invite is not None:
        invite.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return {"ok": True}


@router.get("/invites/{token}")
def preview_invite(token: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    invite = service.invite_by_token(db, token)
    if invite is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Diesen Fehdehandschuh gibt es nicht.")
    return service.invite_preview(db, invite, current_user)


@router.post("/invites/{token}/accept")
def accept_invite(token: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    invite = service.invite_by_token(db, token)
    if invite is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Diesen Fehdehandschuh gibt es nicht.")
    try:
        service.accept_invite(db, invite, current_user, data.first_scoring_day())
    except FeuerprobeError as error:
        db.rollback()
        raise _fail(error) from error
    db.commit()
    return service.state(db, current_user)


@router.post("/duel/end")
def end_duel(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        service.end_duel(db, current_user)
    except FeuerprobeError as error:
        db.rollback()
        raise _fail(error) from error
    db.commit()
    return service.state(db, current_user)


@router.post("/duel/open-cards")
def open_cards(body: OpenCards, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        service.set_open_cards(db, current_user, body.value)
    except FeuerprobeError as error:
        db.rollback()
        raise _fail(error) from error
    db.commit()
    return service.state(db, current_user)


@router.post("/zunder")
def send_zunder(body: ZunderSend, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    current = service.state(db, current_user, full=False)
    options = ((current.get("duel") or {}).get("zunder") or {}).get("options") or []
    try:
        service.send_zunder(db, current_user, body.message, _today(), options)
    except FeuerprobeError as error:
        db.rollback()
        raise _fail(error) from error
    db.commit()
    return service.state(db, current_user)


@router.post("/zunder/seen")
def zunder_seen(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    from datetime import datetime, timezone
    duel = service.open_duel(db, current_user.id)
    if duel is not None:
        row = service.latest_zunder(db, duel, current_user.id)
        if row is not None and row.seen_at is None:
            row.seen_at = datetime.now(timezone.utc)
            db.commit()
    return {"ok": True}


@router.post("/courts/{court_id}/seen")
def court_seen(court_id: UUID, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        service.mark_court_seen(db, current_user, court_id)
    except FeuerprobeError as error:
        db.rollback()
        raise _fail(error) from error
    db.commit()
    return {"ok": True}


@router.post("/courts/{court_id}/appeal")
def court_appeal(court_id: UUID, body: Appeal, background: BackgroundTasks,
                 current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Einspruch: a second, independent run decides; the result arrives with a later state."""
    try:
        court = service.request_appeal(db, current_user, court_id, body.target)
    except FeuerprobeError as error:
        db.rollback()
        raise _fail(error) from error
    db.commit()
    background.add_task(jobs.run_duel, court.duel_id)
    return service.state(db, current_user)


@router.get("/ledger")
def get_ledger(who: str = Query("alle", pattern="^(alle|ich|gegner)$"), rule: str | None = None,
               day: date_type | None = None, source: str | None = None, before: int | None = None,
               limit: int = Query(60, ge=1, le=200),
               current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Zunftbuch lines, newest first. Lines of the rival come with private inputs hidden."""
    if who == "ich":
        lines = service.ledger_lines(db, current_user, who="ich", rule=rule, day=day, source_type=source, before=before, limit=limit)
        return [line for line in lines if line["own"]]
    return service.ledger_lines(db, current_user, who=who, rule=rule, day=day, source_type=source, before=before, limit=limit)


@router.get("/ledger/{nr}")
def get_ledger_line(nr: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    result = service.explain_line(db, current_user, nr)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zeile nicht gefunden.")
    return result


# ── Monatseinsatz and Monatsbilanz ─────────────────────────────────────────────────

def _month_action(db: Session, user: User, action) -> dict:
    duel = service.open_duel(db, user.id)
    if duel is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Es läuft kein Duell.")
    try:
        action(duel)
    except months.MonthError as error:
        db.rollback()
        raise _fail(error) from error
    db.commit()
    return service.state(db, user)


@router.post("/month/stake")
def stake_propose(body: StakePropose, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Propose the stake of the current month (the other accepts or declines)."""
    return _month_action(db, current_user, lambda duel: months.propose(db, duel, current_user.id, body.text, _today()))


@router.post("/month/stake/accept")
def stake_accept(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _month_action(db, current_user, lambda duel: months.accept(db, duel, current_user.id, _today()))


@router.post("/month/stake/decline")
def stake_decline(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Turn the other's proposal down, or withdraw your own."""
    return _month_action(db, current_user, lambda duel: months.decline(db, duel, current_user.id, _today()))


@router.post("/month/stake/skip")
def stake_skip(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """"Ohne Einsatz" for this month: the app stops asking."""
    return _month_action(db, current_user, lambda duel: months.skip(db, duel, current_user.id, _today()))


@router.post("/month/{month_id}/seen")
def month_seen(month_id: UUID, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    duel = service.open_duel(db, current_user.id)
    if duel is None:
        return {"ok": True}
    try:
        months.mark_seen(db, duel, month_id, current_user.id)
    except months.MonthError as error:
        db.rollback()
        raise _fail(error) from error
    db.commit()
    return {"ok": True}


# ── UI preferences (Home ordering switches) ─────────────────────────────────────

PREFERENCE_DEFAULTS = {"photo_card_due_first": True, "weigh_in_first_morning": True}


class PreferencesUpdate(BaseModel):
    photo_card_due_first: bool | None = None
    weigh_in_first_morning: bool | None = None


@prefs_router.get("")
def get_preferences(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(UserUiPreference, current_user.id)
    return {**PREFERENCE_DEFAULTS, **((row.data if row else None) or {})}


@prefs_router.patch("")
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
