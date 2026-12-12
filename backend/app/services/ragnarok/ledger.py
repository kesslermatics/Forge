"""The Spielprotokoll: append-only XP lines, reconciled against the engine.

``reconcile`` is the only writer. It compares the engine's expected value per key with the sum already booked
under that key and appends only the difference:

* a key seen for the first time → a ``regel`` line (also when it is worth 0, so the reasoning stays visible),
* a changed value → a ``korrektur`` line with the difference, pointing to the last line of that key,
* a key the engine no longer produces (deleted session, ...) → a ``storno`` line that brings it to 0,
* the same value but new flags → an ``info`` line.

The XP total is the sum of all lines; nothing else is stored.
"""
from __future__ import annotations

import zlib
from collections import defaultdict

from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.models import RagnarokBooking
from app.services.ragnarok import rules
from app.services.ragnarok.engine import Expected
from app.services.ragnarok.format import de

EPSILON = 0.05


def lock_user(db: Session, user_id) -> None:
    """Serialise reconciliations of one player (two open tabs must not book the same difference twice)."""
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": zlib.crc32(f"ragnarok:{user_id}".encode())})


def _line(user_id, item: Expected, *, kind: str, xp: float, corrects: RagnarokBooking | None = None,
          reason: str | None = None) -> RagnarokBooking:
    return RagnarokBooking(
        user_id=user_id, key=item.key, rule=item.rule, version=rules.RULES.get(item.rule, 1), day=item.day,
        xp=round(xp, 1), kind=kind, source_type=item.source_type, source_id=item.source_id, title=item.title[:200],
        inputs=dict(item.inputs), calc=item.calc, reason=reason if reason is not None else item.reason,
        flags=list(item.flags), corrects_id=corrects.id if corrects else None,
    )


def reconcile(db: Session, user_id, expected: list[Expected]) -> list[RagnarokBooking]:
    """Append the lines that make the Spielprotokoll match ``expected``. Caller commits."""
    lock_user(db, user_id)
    existing = (db.query(RagnarokBooking).filter(RagnarokBooking.user_id == user_id)
                .order_by(RagnarokBooking.id.asc()).all())
    sums: dict[str, float] = defaultdict(float)
    last: dict[str, RagnarokBooking] = {}
    for line in existing:
        sums[line.key] += line.xp
        last[line.key] = line
    new: list[RagnarokBooking] = []
    wanted = {item.key: item for item in expected}
    for key, item in wanted.items():
        target = round(item.xp, 1)
        booked = round(sums.get(key, 0.0), 1)
        previous = last.get(key)
        if previous is None:
            new.append(_line(user_id, item, kind="regel", xp=target))
        elif abs(target - booked) >= EPSILON:
            if "ausgesetzt" in (previous.flags or []) and "ausgesetzt" not in item.flags:
                reason = f"freigegeben: {item.reason}"
            elif previous.version != rules.RULES.get(item.rule, 1):
                reason = f"Regeländerung, Korrektur zu #{previous.id}: neu {de(target, 1)} statt {de(booked, 1)} · {item.reason}"
            else:
                reason = f"Korrektur zu #{previous.id}: neu {de(target, 1)} statt {de(booked, 1)} · {item.reason}"
            new.append(_line(user_id, item, kind="korrektur", xp=target - booked, corrects=previous, reason=reason))
        elif sorted(previous.flags or []) != sorted(item.flags):
            new.append(_line(user_id, item, kind="info", xp=0.0, corrects=previous))
    for key, previous in last.items():
        if key not in wanted and abs(sums[key]) >= EPSILON:
            new.append(RagnarokBooking(
                user_id=user_id, key=key, rule=previous.rule, version=previous.version, day=previous.day,
                xp=round(-sums[key], 1), kind="storno", source_type=previous.source_type, source_id=previous.source_id,
                title=previous.title, inputs=previous.inputs, calc=f"bisher {de(sums[key], 1)} → 0",
                reason=f"Gegenbuchung zu #{previous.id}: Quelle entfernt oder Regel greift nicht mehr",
                flags=[], corrects_id=previous.id,
            ))
    for line in new:
        db.add(line)
    db.flush()
    return new


def total(db: Session, user_id) -> float:
    value = db.query(func.coalesce(func.sum(RagnarokBooking.xp), 0.0)).filter(RagnarokBooking.user_id == user_id).scalar()
    return round(float(value or 0.0), 1)


def total_until(db: Session, user_id, booking_id: int) -> float:
    value = (db.query(func.coalesce(func.sum(RagnarokBooking.xp), 0.0))
             .filter(RagnarokBooking.user_id == user_id, RagnarokBooking.id <= booking_id).scalar())
    return round(float(value or 0.0), 1)


def last_id(db: Session, user_id) -> int:
    return int(db.query(func.coalesce(func.max(RagnarokBooking.id), 0)).filter(RagnarokBooking.user_id == user_id).scalar() or 0)


def net_by_key(db: Session, user_id) -> dict[str, float]:
    out: dict[str, float] = defaultdict(float)
    for key, xp in db.query(RagnarokBooking.key, RagnarokBooking.xp).filter(RagnarokBooking.user_id == user_id).all():
        out[key] += xp
    return out
