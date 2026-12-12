"""The Zunftbuch: append-only bookings, reconciliation against the engine, and everything derived from it.

``reconcile`` is the only writer for rule bookings. It compares the engine's expected value per key
with the sum already booked under that key and appends only the difference:

* a key seen for the first time → a ``regel`` line (also when it is worth 0, so the reasoning is visible),
* a changed value → a ``korrektur`` line with the difference, pointing to the last line of that key,
* a key the engine no longer produces (deleted session, ...) → a ``storno`` line that brings it to 0,
* the same value but new flags (e.g. suspended → released) → an ``info`` line.

Temperature, Glut, rank and the front are sums over these lines; nothing else is stored.
"""
from __future__ import annotations

import zlib
from collections import defaultdict
from dataclasses import dataclass
from datetime import date

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import FeuerprobeBooking
from app.services.feuerprobe import rules
from app.services.feuerprobe.engine import Expected
from app.services.feuerprobe.format import de

ENGINE_RULES = ("R-SATZ", "R-PR", "R-TRACK", "R-KCAL", "R-PROT", "R-WIEG", "R-TREND", "R-MEIL", "R-AUFTRAG")
EPSILON = 0.05


def lock_user(db: Session, user_id) -> None:
    """Serialise reconciliations of one user (two open tabs must not book the same difference twice)."""
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": zlib.crc32(f"feuerprobe:{user_id}".encode())})


def _new_line(user_id, item: Expected, *, kind: str, funken: float, corrects: FeuerprobeBooking | None = None,
              reason: str | None = None) -> FeuerprobeBooking:
    inputs = dict(item.inputs)
    llm = inputs.pop("llm", None)
    if item.provisional and item.confirm_on is not None:
        inputs["confirm_on"] = item.confirm_on.isoformat()
    return FeuerprobeBooking(
        user_id=user_id, key=item.key, rule=item.rule, version=rules.RULES.get(item.rule, 1), day=item.day,
        funken=round(funken, 1), kind=kind, source_type=item.source_type, source_id=item.source_id,
        title=item.title, inputs=inputs, calc=item.calc, reason=reason if reason is not None else item.reason,
        flags=list(item.flags), provisional=item.provisional, corrects_id=corrects.id if corrects else None,
        llm=llm if isinstance(llm, dict) else None,
    )


def reconcile(db: Session, user_id, expected: list[Expected], *, rules_scope: tuple[str, ...] = ENGINE_RULES,
              key_prefix: str | None = None) -> list[FeuerprobeBooking]:
    """Append the lines that make the Zunftbuch match ``expected``. Caller commits.

    Only lines of ``rules_scope`` (and, with ``key_prefix``, only keys starting with it) take part:
    what lies outside is neither compared nor cancelled. Duel-bound rules (lanes, courts) pass the
    duel's prefix so a later duel never cancels the lines of an earlier one.
    """
    lock_user(db, user_id)
    query = db.query(FeuerprobeBooking).filter(FeuerprobeBooking.user_id == user_id, FeuerprobeBooking.rule.in_(rules_scope))
    if key_prefix:
        query = query.filter(FeuerprobeBooking.key.startswith(key_prefix))
    existing = query.order_by(FeuerprobeBooking.id.asc()).all()
    sums: dict[str, float] = defaultdict(float)
    last: dict[str, FeuerprobeBooking] = {}
    for line in existing:
        sums[line.key] += line.funken
        last[line.key] = line
    new: list[FeuerprobeBooking] = []
    wanted = {item.key: item for item in expected
              if item.rule in rules_scope and (key_prefix is None or item.key.startswith(key_prefix))}
    for key, item in wanted.items():
        target = round(item.funken, 1)
        booked = round(sums.get(key, 0.0), 1)
        previous = last.get(key)
        if previous is None:
            new.append(_new_line(user_id, item, kind=item.kind, funken=target))
        elif abs(target - booked) >= EPSILON:
            if "ausgesetzt" in (previous.flags or []) and "ausgesetzt" not in item.flags:
                reason = f"freigegeben: {item.reason}"
            elif previous.provisional and not item.provisional:
                reason = f"Abstich: {item.reason}"
            elif previous.version != rules.RULES.get(item.rule, 1):
                reason = (f"Regeländerung {rules.rule_label(item.rule)}, Korrektur zu #{previous.id}: "
                          f"neu {de(target, 1)} statt {de(booked, 1)} · {item.reason}")
            else:
                reason = f"Korrektur zu #{previous.id}: neu {de(target, 1)} statt {de(booked, 1)} · {item.reason}"
            new.append(_new_line(user_id, item, kind="korrektur", funken=target - booked, corrects=previous, reason=reason))
        elif sorted(previous.flags or []) != sorted(item.flags):
            new.append(_new_line(user_id, item, kind="info", funken=0.0, corrects=previous))
    for key, previous in last.items():
        if key not in wanted and abs(sums[key]) >= EPSILON:
            new.append(FeuerprobeBooking(
                user_id=user_id, key=key, rule=previous.rule, version=previous.version, day=previous.day,
                funken=round(-sums[key], 1), kind="storno", source_type=previous.source_type, source_id=previous.source_id,
                title=previous.title, inputs=previous.inputs, calc=f"bisher {de(sums[key], 1)} → 0",
                reason=f"Gegenbuchung zu #{previous.id}: Quelle entfernt oder Regel greift nicht mehr",
                flags=[], provisional=False, corrects_id=previous.id,
            ))
    for line in new:
        db.add(line)
    db.flush()
    return new


# ── derived values ───────────────────────────────────────────────────────────────

def confirm_day(provisional: bool, day: date, inputs: dict | None) -> date | None:
    """The day whose Abstich confirms a provisional line (``None`` for a line that is final at once)."""
    if not provisional:
        return None
    raw = (inputs or {}).get("confirm_on")
    try:
        return date.fromisoformat(raw) if raw else day
    except (TypeError, ValueError):
        return day


def status(line: FeuerprobeBooking, settled_until: date, net_by_key: dict[str, float] | None = None) -> str:
    until = confirm_day(line.provisional, line.day, line.inputs)
    if until is not None and until > settled_until:
        return "glimmend"
    if "ausgesetzt" in (line.flags or []):
        return "ausgesetzt"
    if line.kind == "storno":
        return "storniert"
    if net_by_key is not None and line.kind == "regel" and abs(line.funken) >= EPSILON and abs(net_by_key.get(line.key, 0.0)) < EPSILON:
        return "storniert"
    return "glut"


@dataclass
class Standing:
    heat: float
    temperature: float
    glow: str | None
    glut: float               # settled Funken, all time (rank)
    glimmend: float           # still provisional
    today: float              # booked on today's day
    rank: dict

    def as_dict(self) -> dict:
        return {"heat": round(self.heat, 1), "temperature": round(self.temperature), "glow": self.glow,
                "glut": round(self.glut, 1), "glimmend": round(self.glimmend, 1), "today": round(self.today, 1),
                "rank": self.rank}


def day_sums(db: Session, user_id, settled: date | None = None) -> list[tuple[date, float, bool]]:
    """(day, funken, glimmend) aggregated, for heat and totals.

    ``glimmend`` marks Funken that are still provisional at ``settled`` (without ``settled``: every
    provisional line); they count for the temperature but not yet for the rank.
    """
    rows = (db.query(FeuerprobeBooking.day, FeuerprobeBooking.provisional, FeuerprobeBooking.funken, FeuerprobeBooking.inputs)
            .filter(FeuerprobeBooking.user_id == user_id).all())
    agg: dict[tuple[date, bool], float] = defaultdict(float)
    for day, provisional, funken, inputs in rows:
        until = confirm_day(bool(provisional), day, inputs)
        glimmend = until is not None and (settled is None or until > settled)
        agg[(day, glimmend)] += funken
    return [(day, value, glimmend) for (day, glimmend), value in agg.items()]


def heat_at(sums: list[tuple[date, float, bool]], day: date) -> float:
    return sum(value * rules.decay((day - d).days) for d, value, _ in sums if d <= day)


def window_at(sums: list[tuple[date, float, bool]], day: date) -> float:
    """The Funken of the ``FRONT_WINDOW_DAYS`` days up to ``day``, undecayed: what the Glutfront compares."""
    return sum(value for d, value, _ in sums if 0 <= (day - d).days < rules.FRONT_WINDOW_DAYS)


def standing(db: Session, user_id, today: date, settled: date) -> Standing:
    sums = day_sums(db, user_id, settled)
    heat = heat_at(sums, today)
    glimmend = sum(value for _, value, is_glimmend in sums if is_glimmend)
    total = sum(value for _, value, _ in sums)
    glut = total - glimmend
    temp = rules.temperature(heat)
    return Standing(heat=heat, temperature=temp, glow=rules.glow(temp), glut=glut, glimmend=glimmend,
                    today=sum(value for d, value, _ in sums if d == today), rank=rules.rank(glut))


def net_by_key(db: Session, user_id) -> dict[str, float]:
    out: dict[str, float] = defaultdict(float)
    for key, funken in db.query(FeuerprobeBooking.key, FeuerprobeBooking.funken).filter(FeuerprobeBooking.user_id == user_id).all():
        out[key] += funken
    return out
