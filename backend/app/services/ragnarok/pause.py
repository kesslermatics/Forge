"""Phase 8: the pause. A player who is ill or away pauses their city (docs/spiel-konzept.md, section 18).

While it lasts the creature waits (no defeat, no new creature), the devices gather no dust and the trial rests.
Training still counts. Afterwards the fight goes on with exactly the days it had left, so a pause never saves a
fight that was going to be lost; only where a fight may not run that long (a wave of Ragnarök, the days before it)
the missed days come off its life instead.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import RagnarokFight, RagnarokPause
from app.services.ragnarok import economy, trials
from app.services.ragnarok.data import aware


def of(db: Session, user_id) -> list[RagnarokPause]:
    return db.query(RagnarokPause).filter(RagnarokPause.user_id == user_id).order_by(RagnarokPause.starts_on, RagnarokPause.id).all()


def current(pauses: list[RagnarokPause]) -> RagnarokPause | None:
    return next((item for item in pauses if item.ends_on is None), None)


def days(pauses: list[RagnarokPause], today: date) -> frozenset[date]:
    """Every paused day up to today (a running pause includes today)."""
    out: set[date] = set()
    for item in pauses:
        day, end = item.starts_on, min(item.ends_on or today, today)
        while day <= end:
            out.add(day)
            day += timedelta(days=1)
    return frozenset(out)


def start(db: Session, user_id, today: date) -> None:
    if current(of(db, user_id)) is None:
        db.add(RagnarokPause(user_id=user_id, starts_on=today))
        db.flush()


def limit(fight: RagnarokFight) -> date | None:
    """The last day a fight may run: a wave ends with its week, an ordinary creature before Ragnarök."""
    wave = economy.wave_on(fight.starts_on)
    if wave:
        return wave["end"]
    return economy.RAGNAROK_START - timedelta(days=1) if fight.starts_on < economy.RAGNAROK_START else None


def thaw(fight: RagnarokFight, since: date, today: date, now: datetime) -> None:
    """The fight goes on from today with the days it had left when the pause began."""
    if fight.outcome != "offen" or since > fight.ends_on:
        return
    total_days = (fight.ends_on - fight.starts_on).days + 1
    remaining = (fight.ends_on - max(since, fight.starts_on)).days + 1
    end = today + timedelta(days=remaining - 1)
    last = limit(fight)
    if last is not None and end > last:
        lost = min(remaining, (end - last).days)
        if lost >= total_days:                                   # paused for the whole fight: it moved on
            fight.outcome, fight.decided_at = "verschont", now
            return
        fight.hp = max(1, round(fight.hp * (total_days - lost) / total_days))
        end = last
    fight.ends_on = end


def resume(db: Session, user_id, today: date, now: datetime) -> None:
    running = current(of(db, user_id))
    if running is None:
        return
    if running.starts_on >= today:                               # started and ended today: no day was paused
        db.delete(running)
        db.flush()
        return
    running.ends_on = today - timedelta(days=1)
    from app.services.ragnarok.beasts import latest_fight

    fight = latest_fight(db, user_id)
    if fight is not None:
        thaw(fight, running.starts_on, today, now)
    trial = trials.open_trial(db, user_id)
    if trial is not None and aware(trial.starts_at) <= now:       # the trial starts again, with its full window
        trial.starts_at = now.astimezone(timezone.utc)
        trial.due_on = today + timedelta(days=trials.WINDOW_EXTRA_DAYS)
        trial.progress = {}
    db.flush()
