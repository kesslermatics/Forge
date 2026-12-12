"""Feuerprobe service: membership, the Fehdehandschuh, the duel, lead days, visibility and the state for the app."""
from __future__ import annotations

import logging
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models import (
    FeuerprobeBooking, FeuerprobeCourt, FeuerprobeDuel, FeuerprobeInvite, FeuerprobeLane, FeuerprobeLeadDay, FeuerprobeMember,
    FeuerprobeZunder, User,
)
from app.services.feuerprobe import courts, data, engine, lanes, ledger, months, orders, rules
from app.services.feuerprobe.format import de, pct

log = logging.getLogger(__name__)

INVITE_HOURS = 48
MAX_STAKE = 300


class FeuerprobeError(ValueError):
    """A user-facing rule violation (shown as the error message)."""


def _aware(moment: datetime) -> datetime:
    """Postgres returns aware timestamps; treat a naive one (e.g. SQLite in tests) as UTC."""
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def display_name(user: User) -> str:
    return (user.first_name or user.username or "Schmied").strip()


# ── membership and duel lookup ───────────────────────────────────────────────────

def member(db: Session, user_id) -> FeuerprobeMember | None:
    return db.get(FeuerprobeMember, user_id)


def ensure_member(db: Session, user_id, today: date) -> FeuerprobeMember:
    row = member(db, user_id)
    if row is None:
        row = FeuerprobeMember(user_id=user_id, started_on=today)
        db.add(row)
        db.flush()
    return row


def open_duel(db: Session, user_id) -> FeuerprobeDuel | None:
    return (db.query(FeuerprobeDuel)
            .filter(FeuerprobeDuel.ended_at.is_(None),
                    or_(FeuerprobeDuel.user_a_id == user_id, FeuerprobeDuel.user_b_id == user_id))
            .order_by(FeuerprobeDuel.created_at.desc()).first())


def rival_id(duel: FeuerprobeDuel, user_id):
    return duel.user_b_id if duel.user_a_id == user_id else duel.user_a_id


def is_a(duel: FeuerprobeDuel, user_id) -> bool:
    return duel.user_a_id == user_id


def open_cards(duel: FeuerprobeDuel) -> bool:
    return bool(duel.open_cards_a and duel.open_cards_b)


# ── refresh: engine → Zunftbuch ──────────────────────────────────────────────────

def refresh(db: Session, user_id, *, moment: datetime | None = None) -> engine.Snapshot | None:
    """Bring a member's Zunftbuch up to date with their data (and create this week's Aufträge). Caller commits."""
    row = member(db, user_id)
    if row is None:
        return None
    snapshot = data.load_snapshot(db, user_id, row.started_on, moment=moment)
    ledger.lock_user(db, user_id)
    orders.ensure_orders(db, user_id, snapshot)
    ledger.reconcile(db, user_id, engine.expected_bookings(snapshot))
    return snapshot


# ── invites ──────────────────────────────────────────────────────────────────────

def create_invite(db: Session, user: User, stake: str | None) -> FeuerprobeInvite:
    if open_duel(db, user.id) is not None:
        raise FeuerprobeError("Du stehst schon in einem Duell.")
    now = datetime.now(timezone.utc)
    for old in db.query(FeuerprobeInvite).filter(FeuerprobeInvite.from_user_id == user.id, FeuerprobeInvite.accepted_at.is_(None),
                                                 FeuerprobeInvite.revoked_at.is_(None)).all():
        old.revoked_at = now
    invite = FeuerprobeInvite(token=secrets.token_urlsafe(18), from_user_id=user.id,
                              stake=(stake or "").strip()[:MAX_STAKE] or None,
                              expires_at=now + timedelta(hours=INVITE_HOURS))
    db.add(invite)
    db.flush()
    return invite


def pending_invite(db: Session, user_id) -> FeuerprobeInvite | None:
    now = datetime.now(timezone.utc)
    return (db.query(FeuerprobeInvite)
            .filter(FeuerprobeInvite.from_user_id == user_id, FeuerprobeInvite.accepted_at.is_(None),
                    FeuerprobeInvite.revoked_at.is_(None), FeuerprobeInvite.expires_at > now)
            .order_by(FeuerprobeInvite.created_at.desc()).first())


def invite_by_token(db: Session, token: str) -> FeuerprobeInvite | None:
    return db.query(FeuerprobeInvite).filter(FeuerprobeInvite.token == token).first()


def invite_preview(db: Session, invite: FeuerprobeInvite, viewer: User) -> dict[str, Any]:
    sender = db.get(User, invite.from_user_id)
    now = datetime.now(timezone.utc)
    state = "offen"
    if invite.revoked_at is not None:
        state = "zurueckgezogen"
    elif invite.accepted_at is not None:
        state = "angenommen"
    elif _aware(invite.expires_at) <= now:
        state = "abgelaufen"
    elif invite.from_user_id == viewer.id:
        state = "eigene"
    elif open_duel(db, viewer.id) is not None:
        state = "schon_im_duell"
    return {"from": display_name(sender) if sender else "?", "stake": invite.stake, "expires_at": _aware(invite.expires_at).isoformat(),
            "state": state}


def accept_invite(db: Session, invite: FeuerprobeInvite, user: User, start: date) -> FeuerprobeDuel:
    """Start the duel with the next Abstich (``start`` = ``data.first_scoring_day()``)."""
    preview = invite_preview(db, invite, user)
    messages = {
        "zurueckgezogen": "Dieser Fehdehandschuh wurde zurückgezogen.",
        "angenommen": "Dieser Fehdehandschuh wurde schon aufgehoben.",
        "abgelaufen": "Dieser Fehdehandschuh ist abgelaufen.",
        "eigene": "Du kannst deinen eigenen Handschuh nicht aufheben.",
        "schon_im_duell": "Du stehst schon in einem Duell.",
    }
    if preview["state"] != "offen":
        raise FeuerprobeError(messages[preview["state"]])
    if open_duel(db, invite.from_user_id) is not None:
        raise FeuerprobeError("Dein Herausforderer steht inzwischen in einem anderen Duell.")
    ensure_member(db, invite.from_user_id, start)
    ensure_member(db, user.id, start)
    duel = FeuerprobeDuel(user_a_id=invite.from_user_id, user_b_id=user.id, started_on=start, stake=invite.stake)
    db.add(duel)
    db.flush()
    invite.accepted_at = datetime.now(timezone.utc)
    invite.accepted_by = user.id
    invite.duel_id = duel.id
    months.start_with_invite(db, duel, invite.stake)
    return duel


def end_duel(db: Session, user: User) -> None:
    duel = open_duel(db, user.id)
    if duel is None:
        raise FeuerprobeError("Es läuft kein Duell.")
    duel.ended_at = datetime.now(timezone.utc)
    duel.ended_by = user.id


def set_open_cards(db: Session, user: User, value: bool) -> FeuerprobeDuel:
    duel = open_duel(db, user.id)
    if duel is None:
        raise FeuerprobeError("Es läuft kein Duell.")
    if is_a(duel, user.id):
        duel.open_cards_a = value
    else:
        duel.open_cards_b = value
    return duel


# ── lead days ────────────────────────────────────────────────────────────────────

def update_lead_days(db: Session, duel: FeuerprobeDuel, settled: date) -> None:
    """Freeze who led after every settled day since the duel started."""
    known = {row.day for row in db.query(FeuerprobeLeadDay.day).filter(FeuerprobeLeadDay.duel_id == duel.id).all()}
    days = []
    cursor = duel.started_on
    while cursor <= settled:
        if cursor not in known:
            days.append(cursor)
        cursor += timedelta(days=1)
    if not days:
        return
    sums_a = duel_sums(db, duel, duel.user_a_id)
    sums_b = duel_sums(db, duel, duel.user_b_id)
    for day in days:
        share = rules.front_share(ledger.window_at(sums_a, day), ledger.window_at(sums_b, day))
        db.add(FeuerprobeLeadDay(duel_id=duel.id, day=day, share_a=round(share, 4), leader=rules.leader(share)))
    db.flush()


def duel_sums(db: Session, duel: FeuerprobeDuel, user_id) -> list[tuple[date, float, bool]]:
    """Day sums from the duel start on: Funken from before the duel give no head start at the front."""
    return [item for item in ledger.day_sums(db, user_id) if item[0] >= duel.started_on]


def lead_counts(db: Session, duel: FeuerprobeDuel) -> dict[str, int]:
    rows = db.query(FeuerprobeLeadDay.leader).filter(FeuerprobeLeadDay.duel_id == duel.id).all()
    return {"a": sum(1 for (leader,) in rows if leader == "a"), "b": sum(1 for (leader,) in rows if leader == "b")}


def front_history(db: Session, duel: FeuerprobeDuel, days: int = 28) -> list[dict]:
    rows = (db.query(FeuerprobeLeadDay).filter(FeuerprobeLeadDay.duel_id == duel.id)
            .order_by(FeuerprobeLeadDay.day.desc()).limit(days).all())
    return [{"day": row.day.isoformat(), "share_a": row.share_a, "leader": row.leader} for row in reversed(rows)]


# ── visibility ───────────────────────────────────────────────────────────────────

PRIVATE_INPUTS = {"kcal", "goal", "protein", "counted_goal", "body_kg", "kg", "trend_kg", "start_kg", "target_kg",
                  "required", "actual", "sigma", "tdee"}
WEIGHT_INPUTS = {"kg", "trend_kg", "start_kg", "target_kg", "body_kg", "required", "actual", "sigma"}


def _masked_calc(line: FeuerprobeBooking, cards_open: bool) -> str:
    inputs = line.inputs or {}
    value = de(line.funken, 1)
    if line.rule == "R-KCAL":
        if "in_band" not in inputs:
            return line.reason
        where = "im Band" if inputs.get("in_band") else "außerhalb des Bands"
        return f"Kalorien {where} · D {de(inputs.get('d', 1), 2)} → {value}"
    if line.rule == "R-PROT":
        return "Protein erreicht → 30" if line.funken >= 30 else f"Protein verfehlt → {value}"
    if line.rule == "R-TRACK":
        return line.calc if line.provisional else ("Tag vollständig → 5" if line.funken > 0 else "Tag unvollständig → 0")
    if line.rule == "R-TREND" and not cards_open:
        return (f"{pct(inputs.get('q', 0), 0)} des Solltempos · T {de(inputs.get('t', 0), 2)} · c {de(inputs.get('c', 0), 2)} · "
                f"D {de(inputs.get('d', 1), 2)} → {value}")
    if line.rule == "R-MEIL" and not cards_open:
        return f"{de(inputs.get('share_pct', 0), 1)} % des Wegs geschafft · D {de(inputs.get('d', 1), 2)} → {value}"
    if line.rule == "R-BAHN" and not cards_open:
        rival = inputs.get("rival_rel")
        return (f"{inputs.get('best_set', '')} · relative Kraft {de(inputs.get('rel', 0), 2)}"
                + (f" gegen {de(rival, 2)}" if rival is not None else "") + f" → {value}")
    if line.rule == "R-AUFTRAG" and inputs.get("area") != "training":
        outcome = "erfüllt" if inputs.get("done") else "verfehlt"
        return f"{outcome} · D {de(inputs.get('d', 1), 2)} → {value}" if inputs.get("done") else f"{outcome} → {value}"
    return line.calc


def serialize_line(line: FeuerprobeBooking, *, settled: date, net: dict[str, float], own: bool, cards_open: bool,
                   names: dict[str, str]) -> dict[str, Any]:
    inputs = dict(line.inputs or {})
    calc = line.calc
    reason = line.reason
    title = line.title
    if not own:
        hidden = PRIVATE_INPUTS - (WEIGHT_INPUTS if cards_open else set())
        inputs = {k: v for k, v in inputs.items() if k not in hidden}
        calc = _masked_calc(line, cards_open)
        if line.rule in ("R-KCAL", "R-PROT", "R-TRACK"):
            reason = reason.split(":")[0] if ":" in reason and "kcal" in reason else reason
        if line.rule == "R-AUFTRAG" and (line.inputs or {}).get("template") not in SAFE_ORDER_TEXT:
            title = f"Auftrag {orders.AREA_LABEL.get((line.inputs or {}).get('area'), '')}".strip()
    return {
        "nr": line.id, "at": line.created_at.isoformat() if line.created_at else None, "day": line.day.isoformat(),
        "user_id": str(line.user_id), "name": names.get(str(line.user_id), "?"), "own": own,
        "rule": line.rule, "version": line.version, "label": f"{line.rule} v{line.version}", "kind": line.kind,
        "funken": line.funken, "status": ledger.status(line, settled, net), "title": title,
        "source_type": line.source_type, "source_id": line.source_id if own else None,
        "inputs": inputs, "calc": calc, "reason": reason, "flags": line.flags or [], "corrects": line.corrects_id,
        "llm": line.llm,
    }


def ledger_lines(db: Session, viewer: User, *, who: str = "alle", rule: str | None = None, day: date | None = None,
                 source_type: str | None = None, before: int | None = None, limit: int = 60,
                 day_from: date | None = None, day_to: date | None = None) -> list[dict]:
    duel = open_duel(db, viewer.id)
    users = [viewer.id]
    names = {str(viewer.id): display_name(viewer)}
    if duel is not None:
        other = db.get(User, rival_id(duel, viewer.id))
        if other is not None:
            names[str(other.id)] = display_name(other)
            if who in ("alle", "gegner"):
                users.append(other.id)
    if who == "gegner":
        users = users[1:]
    if not users:
        return []
    query = db.query(FeuerprobeBooking).filter(FeuerprobeBooking.user_id.in_(users))
    if rule:
        query = query.filter(FeuerprobeBooking.rule == rule)
    if day:
        query = query.filter(FeuerprobeBooking.day == day)
    if day_from:
        query = query.filter(FeuerprobeBooking.day >= day_from)
    if day_to:
        query = query.filter(FeuerprobeBooking.day <= day_to)
    if source_type:
        query = query.filter(FeuerprobeBooking.source_type == source_type)
    if before:
        query = query.filter(FeuerprobeBooking.id < before)
    lines = query.order_by(FeuerprobeBooking.id.desc()).limit(max(1, min(limit, 200))).all()
    settled = data.settled_until()
    nets = {uid: ledger.net_by_key(db, uid) for uid in users}
    cards = open_cards(duel) if duel else False
    return [serialize_line(line, settled=settled, net=nets[line.user_id], own=line.user_id == viewer.id,
                           cards_open=cards, names=names) for line in lines]


def explain_line(db: Session, viewer: User, nr: int) -> dict | None:
    line = db.get(FeuerprobeBooking, nr)
    if line is None:
        return None
    duel = open_duel(db, viewer.id)
    allowed = {viewer.id} | ({rival_id(duel, viewer.id)} if duel else set())
    if line.user_id not in allowed:
        return None
    owner = db.get(User, line.user_id)
    names = {str(line.user_id): display_name(owner) if owner else "?"}
    history = (db.query(FeuerprobeBooking).filter(FeuerprobeBooking.user_id == line.user_id, FeuerprobeBooking.key == line.key)
               .order_by(FeuerprobeBooking.id.asc()).all())
    settled = data.settled_until()
    net = ledger.net_by_key(db, line.user_id)
    own = line.user_id == viewer.id
    cards = open_cards(duel) if duel else False
    return {"line": serialize_line(line, settled=settled, net=net, own=own, cards_open=cards, names=names),
            "history": [serialize_line(h, settled=settled, net=net, own=own, cards_open=cards, names=names) for h in history],
            "net": round(net.get(line.key, 0.0), 1)}


# ── zunder ───────────────────────────────────────────────────────────────────────

def zunder_options(me: dict, rival: dict | None, leads: dict[str, int]) -> list[str]:
    if rival is None:
        return []
    options = [
        f"{de(me['standing']['temperature'], 0)} °C hier. Und bei dir?",
        "Schon gewogen heute? Ich schon.",
        "Die Esse ist heiß. Kommst du noch?",
    ]
    if leads["me"] > leads["rival"]:
        options.insert(0, f"{leads['me']} Führungstage zu {leads['rival']}. Nur so nebenbei.")
    elif leads["rival"] > leads["me"]:
        options.insert(0, f"Genieß deine {leads['rival']} Führungstage. Lange bleiben's nicht.")
    if me["standing"]["today"] > 0:
        options.append(f"+{de(me['standing']['today'], 0)} Funken heute. Dein Zug.")
    return options[:5]


def send_zunder(db: Session, user: User, message: str, today: date, allowed: list[str]) -> FeuerprobeZunder:
    duel = open_duel(db, user.id)
    if duel is None:
        raise FeuerprobeError("Ohne Duell kein Zunder.")
    if message not in allowed:
        raise FeuerprobeError("Bitte einen der vorgeschlagenen Sprüche wählen.")
    exists = (db.query(FeuerprobeZunder).filter(FeuerprobeZunder.duel_id == duel.id, FeuerprobeZunder.from_user_id == user.id,
                                                FeuerprobeZunder.day == today).first())
    if exists is not None:
        raise FeuerprobeError("Heute hast du schon Zunder gegeben.")
    row = FeuerprobeZunder(duel_id=duel.id, from_user_id=user.id, day=today, message=message)
    db.add(row)
    db.flush()
    return row


def latest_zunder(db: Session, duel: FeuerprobeDuel, to_user_id) -> FeuerprobeZunder | None:
    return (db.query(FeuerprobeZunder)
            .filter(FeuerprobeZunder.duel_id == duel.id, FeuerprobeZunder.from_user_id != to_user_id)
            .order_by(FeuerprobeZunder.created_at.desc()).first())


# ── the state for the app ────────────────────────────────────────────────────────

def sync_duel(db: Session, duel: FeuerprobeDuel, *, moment: datetime | None = None) -> tuple[engine.Snapshot | None, engine.Snapshot | None]:
    """Refresh both Zunftbücher, book lanes and verdicts, create due draws, freeze lead days. Caller commits."""
    moment = moment or data.now_berlin()
    today = moment.astimezone(data.BERLIN).date()
    settled = data.settled_until(moment)
    snap_a = refresh(db, duel.user_a_id, moment=moment)
    snap_b = refresh(db, duel.user_b_id, moment=moment)
    if duel.ended_at is None and snap_a is not None and snap_b is not None:
        lane_rows = db.query(FeuerprobeLane).filter(FeuerprobeLane.duel_id == duel.id).all()
        items_a, items_b = lanes.lane_bookings(duel, lane_rows, snap_a, snap_b, settled, today)
        court_rows = db.query(FeuerprobeCourt).filter(FeuerprobeCourt.duel_id == duel.id).all()
        for user_id, side, items in ((duel.user_a_id, "a", items_a), (duel.user_b_id, "b", items_b)):
            ledger.reconcile(db, user_id, items, rules_scope=("R-BAHN",), key_prefix=lanes.lane_prefix(duel.id))
            verdicts = [item for court in court_rows for item in courts.court_bookings(court, side)]
            ledger.reconcile(db, user_id, verdicts, rules_scope=("G-ZWISCHEN", "G-MONAT"), key_prefix=courts.court_prefix(duel.id))
        courts.ensure_courts(db, duel, today, settled)
        update_lead_days(db, duel, settled)
        months.close_months(db, duel, settled)
    return snap_a, snap_b


def _person(db: Session, user: User, today: date, settled: date) -> dict[str, Any]:
    row = member(db, user.id)
    return {"id": str(user.id), "name": display_name(user), "started_on": row.started_on.isoformat() if row else None,
            "standing": ledger.standing(db, user.id, today, settled).as_dict()}


def chronicle(db: Session, viewer: User, limit: int = 12) -> list[dict]:
    """Notable lines of both: everything except zero-value bookings, newest first."""
    lines = ledger_lines(db, viewer, limit=80)
    notable = [line for line in lines if abs(line["funken"]) >= 0.05 or "ausgesetzt" in line["flags"] or "nachgetragen" in line["flags"]]
    return notable[:limit]


SAFE_ORDER_TEXT = {"plateau", "zielsatz", "einheiten", "sonntag_band", "sofort", "montagsdelle", "uhrzeit", "ballaststoffe"}


def orders_view(db: Session, user_id, snapshot: engine.Snapshot | None, *, own: bool) -> dict[str, Any]:
    """This week's Aufträge with live progress. For the rival only area, wording without numbers and the outcome."""
    if snapshot is None:
        return {"week": None, "items": [], "first_week": None}
    week = orders.monday_of(snapshot.today)
    first_week = snapshot.start_on + timedelta(days=(7 - snapshot.start_on.weekday()) % 7)
    body = engine.Body(snapshot.weights)
    flags = engine.session_flags(snapshot)
    progress = orders.live_progress(snapshot, body, flags, week)
    net = ledger.net_by_key(db, user_id)
    d_now = engine.d_for_day(snapshot, body, snapshot.today)
    items = []
    for order in sorted((o for o in snapshot.orders if o.week_start == week), key=lambda o: orders.AREAS.index(o.area)):
        state_ = progress.get(order.area, {})
        key = f"auftrag:{week.isoformat()}:{order.area}"
        booked = net.get(key)
        item = {"area": order.area, "area_label": orders.AREA_LABEL[order.area], "template": order.template,
                "done": state_.get("done", False), "decided": state_.get("decided", False),
                "decided_on": state_.get("decided_on"), "funken": round(booked, 1) if booked is not None else None,
                "potential": round(rules.ORDER_FUNKEN * (d_now if order.area in orders.WITH_D else 1.0), 1)}
        if own:
            item.update(text=order.text, progress=state_.get("progress"), rate=order.params.get("rate"))
        else:
            item.update(text=order.text if order.template in SAFE_ORDER_TEXT else f"Auftrag {orders.AREA_LABEL[order.area]}",
                        progress=None)
        items.append(item)
    return {"week": week.isoformat(), "items": items, "first_week": first_week.isoformat()}


def courts_unseen(db: Session, user_id) -> int:
    duel = open_duel(db, user_id)
    return courts.unseen(db, duel, user_id) if duel else 0


def mark_court_seen(db: Session, user: User, court_id) -> None:
    duel = open_duel(db, user.id)
    court = db.get(FeuerprobeCourt, court_id)
    if duel is None or court is None or court.duel_id != duel.id:
        raise FeuerprobeError("Dieses Gericht gibt es nicht.")
    seen = dict(court.seen or {})
    seen[str(user.id)] = datetime.now(timezone.utc).isoformat()
    court.seen = seen


def request_appeal(db: Session, user: User, court_id, target: str) -> FeuerprobeCourt:
    """Einspruch gegen das eigene (``mine``) oder das gegnerische (``theirs``) Urteil eines Gerichts."""
    duel = open_duel(db, user.id)
    court = db.get(FeuerprobeCourt, court_id)
    if duel is None or court is None or court.duel_id != duel.id:
        raise FeuerprobeError("Dieses Gericht gibt es nicht.")
    if target not in ("mine", "theirs"):
        raise FeuerprobeError("Unbekanntes Ziel.")
    if not courts.can_appeal(db, duel, court, user.id, datetime.now(timezone.utc)):
        raise FeuerprobeError("Einspruch ist nur einmal pro Monat und bis 7 Tage nach dem Urteil möglich.")
    mine = "a" if is_a(duel, user.id) else "b"
    side = mine if target == "mine" else ("b" if mine == "a" else "a")
    appeals = dict(court.appeals or {})
    appeals[str(user.id)] = {"target": side, "target_label": target, "at": datetime.now(timezone.utc).isoformat(), "status": "offen"}
    court.appeals = appeals
    return court


def state(db: Session, user: User, *, full: bool = True, moment: datetime | None = None) -> dict[str, Any]:
    """Refresh both Zunftbücher, then describe the Feuerprobe from ``user``'s point of view."""
    moment = moment or data.now_berlin()
    today = moment.astimezone(data.BERLIN).date()
    settled = data.settled_until(moment)
    me_member = member(db, user.id)
    duel = open_duel(db, user.id)
    rival: User | None = db.get(User, rival_id(duel, user.id)) if duel else None
    snap_me = snap_rival = None
    if duel is not None:
        snap_a, snap_b = sync_duel(db, duel, moment=moment)
        snap_me, snap_rival = (snap_a, snap_b) if is_a(duel, user.id) else (snap_b, snap_a)
    elif me_member is not None:
        snap_me = refresh(db, user.id, moment=moment)
    db.commit()

    result: dict[str, Any] = {
        "member": me_member is not None, "today": today.isoformat(), "settled_until": settled.isoformat(),
        "first_scoring_day": data.first_scoring_day(moment).isoformat(),
        "me": _person(db, user, today, settled) if me_member is not None else {"id": str(user.id), "name": display_name(user), "standing": None},
        "duel": None, "invite": None, "courts_unseen": 0,
    }
    invite = pending_invite(db, user.id)
    if invite is not None:
        result["invite"] = {"token": invite.token, "stake": invite.stake, "expires_at": _aware(invite.expires_at).isoformat()}
    if duel is not None and rival is not None:
        other = _person(db, rival, today, settled)
        mine_is_a = is_a(duel, user.id)
        counts = lead_counts(db, duel)
        leads = {"me": counts["a" if mine_is_a else "b"], "rival": counts["b" if mine_is_a else "a"]}
        week_me = ledger.window_at(duel_sums(db, duel, user.id), today)
        week_rival = ledger.window_at(duel_sums(db, duel, rival.id), today)
        share = rules.front_share(week_me, week_rival)
        history = front_history(db, duel)
        zunder = latest_zunder(db, duel, user.id)
        sent_today = (db.query(FeuerprobeZunder).filter(FeuerprobeZunder.duel_id == duel.id, FeuerprobeZunder.from_user_id == user.id,
                                                        FeuerprobeZunder.day == today).first() is not None)
        leader_side = rules.leader(share)
        result["duel"] = {
            "id": str(duel.id), "started_on": duel.started_on.isoformat(), "stake": duel.stake, "running": today >= duel.started_on,
            "rival": other, "share": round(share, 4), "leader": {"a": "me", "b": "rival", None: None}[leader_side],
            "lead_days": leads, "front_funken": {"me": round(week_me, 1), "rival": round(week_rival, 1)},
            "history": [{"day": h["day"], "share": h["share_a"] if mine_is_a else round(1 - h["share_a"], 4)} for h in history],
            "open_cards": {"mine": duel.open_cards_a if mine_is_a else duel.open_cards_b,
                           "theirs": duel.open_cards_b if mine_is_a else duel.open_cards_a},
            "zunder": {
                "received": {"message": zunder.message, "day": zunder.day.isoformat(), "seen": zunder.seen_at is not None} if zunder else None,
                "sent_today": sent_today,
                "options": [] if sent_today else zunder_options(result["me"], other, leads),
            },
        }
        result["courts_unseen"] = courts.unseen(db, duel, user.id)
        result["duel"]["month"] = months.view(db, duel, user.id, today)
        result["duel"]["months"] = months.summaries(db, duel, mine_is_a, user.id, limit=12 if full else 1)
        if full:
            names = {"a" if mine_is_a else "b": display_name(user), "b" if mine_is_a else "a": display_name(rival)}
            lane_rows = db.query(FeuerprobeLane).filter(FeuerprobeLane.duel_id == duel.id).all()
            if snap_me is not None and snap_rival is not None:
                snap_a, snap_b = (snap_me, snap_rival) if mine_is_a else (snap_rival, snap_me)
                result["duel"]["lanes"] = lanes.view(duel, lane_rows, snap_a, snap_b, today, mine_is_a, settled)
            result["duel"]["courts"] = courts.view(db, duel, user, names)
            result["duel"]["next_court"] = _next_court(duel, today)
            result["duel"]["rival_orders"] = orders_view(db, rival.id, snap_rival, own=False)
    if full and me_member is not None:
        monday = today - timedelta(days=today.weekday())
        result["muscle_week"] = {
            "week": monday.isoformat(),
            "mine": engine.week_muscles(snap_me, monday, today) if snap_me is not None else [],
            # The rival's sets only with open cards on both sides, like the details in the Zunftbuch.
            "theirs": (engine.week_muscles(snap_rival, monday, today)
                       if duel is not None and snap_rival is not None and open_cards(duel) else None),
        }
        result["orders"] = orders_view(db, user.id, snap_me, own=True)
        result["chronicle"] = chronicle(db, user)
    return result


def _next_court(duel: FeuerprobeDuel, today: date) -> dict[str, str]:
    """The next verdict date of each court kind."""
    verdict = courts.first_verdict_monday(duel.started_on)
    while verdict <= today:
        verdict += timedelta(days=14)
    # The next Monatsgericht: the first month with enough duel days (a short start month has none).
    month_close = lanes.month_end(months.current_month(duel, today)) + timedelta(days=1)
    return {"zwischen": verdict.isoformat(), "monat": month_close.isoformat()}
