"""Monatseinsatz and Monatsbilanz.

The duel runs on without rounds; only the stake is settled per calendar month:

* In the first ``STAKE_DAYS`` days of a month (for the first duel month: until three days after the
  start) one proposes a stake, the other accepts or declines. Either may say "ohne Einsatz". A proposal
  nobody answered in time binds nobody.
* The invite's stake is the stake of the first month (accepting the invite agrees to it).
* After the month close (and its Monatsgericht) the Monatsbilanz is written once: Funken of both in the
  month, lead days, verdicts, and who won the stake. More Funken in the month wins; rest days and the
  training rhythm do not matter, only what the month adds up to.

A duel month with fewer than ``courts.MIN_MONTH_DAYS`` days (a start late in the month) has no
Monatsbilanz; its stake moves to the next month.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.models import FeuerprobeCourt, FeuerprobeDuel, FeuerprobeLeadDay, FeuerprobeMonth
from app.services.feuerprobe import courts, ledger
from app.services.feuerprobe.lanes import month_end, month_start

STAKE_DAYS = 3                 # the stake is agreed in the first three days of a month
MAX_STAKE = 300
TIE = 0.5                      # Funken: closer than this is a draw
COURT_WAIT_DAYS = 3            # a Monatsgericht that keeps failing does not block the Bilanz for longer
MONTH_NAMES = ("Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember")


class MonthError(ValueError):
    pass


def label(month: date) -> str:
    return f"{MONTH_NAMES[month.month - 1]} {month.year}"


def next_month(month: date) -> date:
    return month_end(month) + timedelta(days=1)


def first_month(duel: FeuerprobeDuel) -> date:
    """The first month that counts: the start month if the duel has enough days in it, else the next."""
    start = month_start(duel.started_on)
    days = (month_end(start) - duel.started_on).days + 1
    return start if days >= courts.MIN_MONTH_DAYS else next_month(start)


def current_month(duel: FeuerprobeDuel, today: date) -> date:
    """The month whose stake is being agreed or played for now (before the first month: that one)."""
    return max(month_start(today), first_month(duel))


def window_until(duel: FeuerprobeDuel, month: date) -> date:
    """Last day on which the stake of ``month`` can be proposed or accepted."""
    opens = max(month, duel.started_on)
    return opens + timedelta(days=STAKE_DAYS - 1)


def row(db: Session, duel: FeuerprobeDuel, month: date) -> FeuerprobeMonth:
    found = db.query(FeuerprobeMonth).filter(FeuerprobeMonth.duel_id == duel.id, FeuerprobeMonth.month == month).first()
    if found is None:
        found = FeuerprobeMonth(duel_id=duel.id, month=month, status="offen", skipped=[], seen={})
        db.add(found)
        db.flush()
    return found


def start_with_invite(db: Session, duel: FeuerprobeDuel, stake: str | None) -> FeuerprobeMonth:
    """Accepting the invite agrees to its stake for the first month."""
    item = row(db, duel, first_month(duel))
    if stake:
        item.stake, item.status, item.proposed_by = stake, "steht", duel.user_a_id
        item.decided_at = datetime.now(timezone.utc)
    return item


# ── agreeing on the stake ────────────────────────────────────────────────────────

def _open_row(db: Session, duel: FeuerprobeDuel, today: date) -> FeuerprobeMonth:
    month = current_month(duel, today)
    if today > window_until(duel, month):
        raise MonthError(f"Der Einsatz für {label(month)} wird nur in den ersten {STAKE_DAYS} Tagen festgelegt. "
                         f"Der nächste am 1. {MONTH_NAMES[next_month(month).month - 1]}.")
    return row(db, duel, month)


def propose(db: Session, duel: FeuerprobeDuel, user_id, text: str, today: date) -> FeuerprobeMonth:
    text = " ".join((text or "").split())[:MAX_STAKE]
    if not text:
        raise MonthError("Bitte einen Einsatz eintragen.")
    item = _open_row(db, duel, today)
    if item.status == "steht":
        raise MonthError("Für diesen Monat steht der Einsatz schon.")
    item.stake, item.status, item.proposed_by, item.declined = text, "vorgeschlagen", user_id, None
    item.skipped = []
    return item


def accept(db: Session, duel: FeuerprobeDuel, user_id, today: date) -> FeuerprobeMonth:
    item = _open_row(db, duel, today)
    if item.status != "vorgeschlagen" or str(item.proposed_by) == str(user_id):
        raise MonthError("Es gibt keinen Vorschlag zum Annehmen.")
    item.status, item.decided_at = "steht", datetime.now(timezone.utc)
    return item


def decline(db: Session, duel: FeuerprobeDuel, user_id, today: date) -> FeuerprobeMonth:
    """Turn the other's proposal down, or withdraw your own."""
    item = _open_row(db, duel, today)
    if item.status != "vorgeschlagen":
        raise MonthError("Es gibt keinen offenen Vorschlag.")
    item.declined = {"text": item.stake, "by": str(user_id), "own": str(item.proposed_by) == str(user_id)}
    item.stake, item.status, item.proposed_by = None, "offen", None
    return item


def skip(db: Session, duel: FeuerprobeDuel, user_id, today: date) -> FeuerprobeMonth:
    """"Ohne Einsatz": no more asking this month. When both say so, the month runs without a stake."""
    item = _open_row(db, duel, today)
    if item.status == "steht":
        raise MonthError("Für diesen Monat steht der Einsatz schon.")
    if item.status == "vorgeschlagen" and str(item.proposed_by) != str(user_id):
        item.declined = {"text": item.stake, "by": str(user_id), "own": False}
        item.stake, item.proposed_by = None, None
    elif item.status == "vorgeschlagen":
        item.stake, item.proposed_by = None, None
    skipped = {str(x) for x in (item.skipped or [])} | {str(user_id)}
    item.skipped = sorted(skipped)
    item.status = "ohne" if {str(duel.user_a_id), str(duel.user_b_id)} <= skipped else "offen"
    return item


def binding_stake(item: FeuerprobeMonth | None) -> str | None:
    return item.stake if item is not None and item.status == "steht" else None


# ── month close ─────────────────────────────────────────────────────────────────

def _side_total(court: FeuerprobeCourt | None, side: str) -> float | None:
    if court is None or court.status != "geurteilt":
        return None
    return round(sum(card.get("funken", 0.0) for card in (court.verdicts or {}).get(side, {}).get("scored", [])), 1)


def close_months(db: Session, duel: FeuerprobeDuel, settled: date) -> list[FeuerprobeMonth]:
    """Write the Monatsbilanz of every finished month (once its Monatsgericht has spoken). Caller commits."""
    closed = []
    month = first_month(duel)
    while month_end(month) <= settled:
        item = row(db, duel, month)
        court = (db.query(FeuerprobeCourt).filter(FeuerprobeCourt.duel_id == duel.id, FeuerprobeCourt.kind == "monat",
                                                   FeuerprobeCourt.period_start == max(month, duel.started_on)).first())
        if item.result is None:
            waiting = court is not None and court.status != "geurteilt" and settled <= month_end(month) + timedelta(days=COURT_WAIT_DAYS)
            if not waiting:
                item.result = summarize(db, duel, month, court, item)
                item.closed_at = datetime.now(timezone.utc)
                closed.append(item)
        elif _court_mark(court) != item.result.get("court_mark"):
            # The Monatsgericht spoke late (after COURT_WAIT_DAYS) or an appeal was decided: the Bilanz follows.
            item.result = summarize(db, duel, month, court, item)
            closed.append(item)
        month = next_month(month)
    if closed:
        db.flush()
    return closed


def _court_mark(court: FeuerprobeCourt | None) -> str:
    """Changes whenever the Monatsgericht's Funken can have changed (judged, appeal decided)."""
    if court is None:
        return "-"
    decided = sum(1 for appeal in (court.appeals or {}).values() if appeal.get("status") == "entschieden")
    return f"{court.status}:{decided}"


def summarize(db: Session, duel: FeuerprobeDuel, month: date, court: FeuerprobeCourt | None, item: FeuerprobeMonth) -> dict[str, Any]:
    first, last = max(month, duel.started_on), month_end(month)

    def total(user_id) -> float:
        return round(sum(value for day, value, _ in ledger.day_sums(db, user_id) if first <= day <= last), 1)

    sum_a, sum_b = total(duel.user_a_id), total(duel.user_b_id)
    leads = (db.query(FeuerprobeLeadDay.leader).filter(FeuerprobeLeadDay.duel_id == duel.id, FeuerprobeLeadDay.day >= first,
                                                       FeuerprobeLeadDay.day <= last).all())
    winner = None if abs(sum_a - sum_b) < TIE else ("a" if sum_a > sum_b else "b")
    verdicts = (court.verdicts or {}) if court is not None and court.status == "geurteilt" else {}
    return {
        "first": first.isoformat(), "last": last.isoformat(), "days": (last - first).days + 1,
        "sum_a": sum_a, "sum_b": sum_b, "winner": winner,
        "lead_a": sum(1 for (leader,) in leads if leader == "a"), "lead_b": sum(1 for (leader,) in leads if leader == "b"),
        "court_a": _side_total(court, "a"), "court_b": _side_total(court, "b"),
        "beiname_a": verdicts.get("a", {}).get("beiname"), "beiname_b": verdicts.get("b", {}).get("beiname"),
        "stake": binding_stake(item), "court_mark": _court_mark(court),
    }


# ── views ──────────────────────────────────────────────────────────────────────

def view(db: Session, duel: FeuerprobeDuel, viewer_id, today: date) -> dict[str, Any]:
    """The stake of the current month from the viewer's side, with what the app should ask."""
    month = current_month(duel, today)
    item = db.query(FeuerprobeMonth).filter(FeuerprobeMonth.duel_id == duel.id, FeuerprobeMonth.month == month).first()
    until = window_until(duel, month)
    is_open = today <= until
    status = item.status if item else "offen"
    mine = item is not None and item.proposed_by is not None and str(item.proposed_by) == str(viewer_id)
    skipped = item is not None and str(viewer_id) in {str(x) for x in (item.skipped or [])}
    prompt = None
    if is_open and status == "vorgeschlagen" and not mine:
        prompt = "antworten"
    elif is_open and status == "offen" and not skipped:
        prompt = "festlegen"
    declined = None
    if item is not None and item.declined:
        declined = {"text": item.declined.get("text"), "by_me": item.declined.get("by") == str(viewer_id),
                    "own": bool(item.declined.get("own"))}
    return {
        "month": month.isoformat(), "label": label(month), "stake": item.stake if item else None, "status": status,
        "mine": mine, "skipped": skipped, "open": is_open, "until": until.isoformat(), "prompt": prompt, "declined": declined,
        "starts": max(month, duel.started_on).isoformat(),
    }


def summary_view(item: FeuerprobeMonth, viewer_is_a: bool, viewer_id) -> dict[str, Any]:
    r = item.result or {}
    me, other = ("a", "b") if viewer_is_a else ("b", "a")
    winner = r.get("winner")
    return {
        "id": str(item.id), "month": item.month.isoformat(), "label": label(item.month), "days": r.get("days"),
        "mine": r.get(f"sum_{me}"), "theirs": r.get(f"sum_{other}"),
        "lead_days": {"me": r.get(f"lead_{me}"), "rival": r.get(f"lead_{other}")},
        "court": {"mine": r.get(f"court_{me}"), "theirs": r.get(f"court_{other}")},
        "beiname": {"mine": r.get(f"beiname_{me}"), "theirs": r.get(f"beiname_{other}")},
        "winner": None if winner is None else ("me" if winner == me else "rival"),
        "stake": r.get("stake"), "seen": str(viewer_id) in (item.seen or {}),
    }


def summaries(db: Session, duel: FeuerprobeDuel, viewer_is_a: bool, viewer_id, limit: int = 12) -> list[dict[str, Any]]:
    rows = (db.query(FeuerprobeMonth).filter(FeuerprobeMonth.duel_id == duel.id, FeuerprobeMonth.result.isnot(None))
            .order_by(FeuerprobeMonth.month.desc()).limit(limit).all())
    return [summary_view(item, viewer_is_a, viewer_id) for item in rows]


def mark_seen(db: Session, duel: FeuerprobeDuel, month_id, viewer_id) -> None:
    item = db.get(FeuerprobeMonth, month_id)
    if item is None or item.duel_id != duel.id:
        raise MonthError("Diesen Monat gibt es nicht.")
    seen = dict(item.seen or {})
    seen[str(viewer_id)] = datetime.now(timezone.utc).isoformat()
    item.seen = seen
