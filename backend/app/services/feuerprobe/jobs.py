"""Feuerprobe jobs: everything that needs the LLM (courts, lane classification, appeals).

They run in two ways, both safe to repeat:
* in the background after ``GET /api/feuerprobe/state`` when something is due, and
* nightly from the command line (Dokploy schedule, e.g. 04:20 Europe/Berlin):

      python -m app.services.feuerprobe.jobs

  The command also refreshes every open duel, so Zunftbuch and lead days stay current when nobody
  opens the app. A court is claimed atomically before judging, so parallel runs never judge twice.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import FeuerprobeBooking, FeuerprobeCourt, FeuerprobeDuel, FeuerprobeLane
from app.services.feuerprobe import courts, data, evidence, lanes, ledger, llm, service
from app.services.feuerprobe.engine import Body, Snapshot, mean_d

log = logging.getLogger(__name__)
RUNNING: set[str] = set()                  # duels with a job in this process


def _snapshots(db: Session, duel: FeuerprobeDuel, moment: datetime | None) -> tuple[Snapshot, Snapshot]:
    out = []
    for user_id in (duel.user_a_id, duel.user_b_id):
        member = service.member(db, user_id)
        out.append(data.load_snapshot(db, user_id, member.started_on if member else duel.started_on, moment=moment))
    return out[0], out[1]


def _lane_facts(db: Session, duel: FeuerprobeDuel, user_id, start: date, end: date) -> dict:
    lines = (db.query(FeuerprobeBooking).filter(FeuerprobeBooking.user_id == user_id, FeuerprobeBooking.rule == "R-BAHN",
                                               FeuerprobeBooking.key.startswith(lanes.lane_prefix(duel.id)),
                                               FeuerprobeBooking.day >= start, FeuerprobeBooking.day <= end).all())
    net = ledger.net_by_key(db, user_id)
    takes = [line for line in lines if ":take:" in line.key and line.kind == "regel" and abs(net.get(line.key, 0)) > 0.05]
    known = db.query(FeuerprobeLane).filter(FeuerprobeLane.duel_id == duel.id, FeuerprobeLane.comparable.is_(True)).all()
    return {"bahnen_bekannt": [lane.title for lane in known], "eroberungen": len(takes),
            "eroberte_bahnen": sorted({line.inputs.get("lane") for line in takes if line.inputs})}


async def judge_court(db: Session, duel: FeuerprobeDuel, court: FeuerprobeCourt, moment: datetime | None = None) -> None:
    snap_a, snap_b = _snapshots(db, duel, moment)
    if court.kind == "monat":
        known = {(lane.identity_a, lane.identity_b) for lane in
                 db.query(FeuerprobeLane).filter(FeuerprobeLane.duel_id == duel.id).all()}
        pairs = lanes.candidates(snap_a, snap_b, court.period_start, court.period_end, known)
        if pairs:
            results, run = await lanes.classify(pairs, snap_a, snap_b, court.period_start, court.period_end)
            lanes.store_classification(db, duel, results, run, lanes.month_start(court.period_end))
            db.commit()
            service.sync_duel(db, duel, moment=moment)        # the new lanes' holders are booked before the verdict
            db.commit()
    verdicts = {}
    for side, user_id, snap in (("a", duel.user_a_id, snap_a), ("b", duel.user_b_id, snap_b)):
        facts, ids = evidence.build(db, user_id, snap, court.period_start, court.period_end, foods=court.kind == "zwischen")
        if court.kind == "monat":
            facts["zusammenfassung"]["S-BAHNEN"] = _lane_facts(db, duel, user_id, court.period_start, court.period_end)
            ids.add("S-BAHNEN")
        verdict = await courts.judge_person(court, facts, ids, label=f"Schmied {side.upper()}")
        d = mean_d(snap, Body(snap.weights), court.period_start, court.period_end)
        verdict["d"] = round(d, 3)
        verdict["scored"] = courts.score(court, verdict, d)
        verdicts[side] = verdict
    court.verdicts = verdicts
    court.status = "geurteilt"
    court.judged_at = datetime.now(timezone.utc)
    court.model = llm.model_name()
    court.prompt_version = llm.PROMPT_VERSION
    db.commit()
    service.sync_duel(db, duel, moment=moment)
    db.commit()


async def decide_appeal(db: Session, duel: FeuerprobeDuel, court: FeuerprobeCourt, appellant: str, moment: datetime | None = None) -> None:
    appeals = dict(court.appeals or {})
    item = dict(appeals[appellant])
    side = item["target"]
    snap_a, snap_b = _snapshots(db, duel, moment)
    snap, user_id = (snap_a, duel.user_a_id) if side == "a" else (snap_b, duel.user_b_id)
    facts, ids = evidence.build(db, user_id, snap, court.period_start, court.period_end, foods=court.kind == "zwischen")
    if court.kind == "monat":
        facts["zusammenfassung"]["S-BAHNEN"] = _lane_facts(db, duel, user_id, court.period_start, court.period_end)
        ids.add("S-BAHNEN")
    try:
        verdict = await courts.judge_person(court, facts, ids, label=f"Schmied {side.upper()}", appeal=True)
    except llm.JudgeUnavailable as error:
        item.update(status="fehlgeschlagen", tried_at=datetime.now(timezone.utc).isoformat(), error=str(error)[:200])
        appeals[appellant] = item
        court.appeals = appeals
        db.commit()
        return
    d = mean_d(snap, Body(snap.weights), court.period_start, court.period_end)
    verdict["d"] = round(d, 3)
    verdict["scored"] = courts.score(court, verdict, d)
    verdict["appealed"] = True
    before = (court.verdicts or {}).get(side) or {}
    item.update(status="entschieden", decided_at=datetime.now(timezone.utc).isoformat(),
                before=round(sum(c["funken"] for c in before.get("scored", [])), 1),
                after=round(sum(c["funken"] for c in verdict["scored"]), 1))
    verdicts = dict(court.verdicts or {})
    verdicts[side] = verdict
    court.verdicts = verdicts
    appeals[appellant] = item
    court.appeals = appeals
    db.commit()
    service.sync_duel(db, duel, moment=moment)
    db.commit()


async def run_duel(duel_id, *, moment: datetime | None = None) -> None:
    """Judge what is due for one duel and decide open appeals. Opens its own database session."""
    key = str(duel_id)
    if key in RUNNING:
        return
    RUNNING.add(key)
    db = SessionLocal()
    try:
        duel = db.get(FeuerprobeDuel, duel_id)
        if duel is None:
            return
        settled = data.settled_until(moment)
        today = (moment or data.now_berlin()).astimezone(data.BERLIN).date()
        courts.ensure_courts(db, duel, today, settled)
        db.commit()
        for court in courts.due(db, duel, settled):
            if not courts.claim(db, court):
                continue
            db.refresh(court)
            try:
                await judge_court(db, duel, court, moment)
            except llm.JudgeUnavailable as error:
                db.rollback()
                court = db.get(FeuerprobeCourt, court.id)
                attempts = int((court.verdicts or {}).get("attempts", 0)) + 1
                court.status = "fehlgeschlagen"
                court.judged_at = datetime.now(timezone.utc)
                court.verdicts = {"attempts": attempts, "error": str(error)[:300]}
                db.commit()
                log.warning("Feuerprobe court %s failed (%s): %s", court.id, attempts, error)
        now = datetime.now(timezone.utc)
        for court in db.query(FeuerprobeCourt).filter(FeuerprobeCourt.duel_id == duel.id, FeuerprobeCourt.status == "geurteilt").all():
            for appellant, item in (court.appeals or {}).items():
                if item.get("status") == "offen" or (
                        item.get("status") == "fehlgeschlagen"
                        and now - datetime.fromisoformat(item.get("tried_at", now.isoformat())) > timedelta(minutes=courts.RETRY_MINUTES)):
                    await decide_appeal(db, duel, court, appellant, moment)
    except Exception:  # noqa: BLE001 - a background job must never take the app down
        log.exception("Feuerprobe job for duel %s failed", duel_id)
        db.rollback()
    finally:
        db.close()
        RUNNING.discard(key)


def needs_run(db: Session, duel: FeuerprobeDuel, settled: date) -> bool:
    if courts.due(db, duel, settled):
        return True
    return any(item.get("status") in ("offen", "fehlgeschlagen")
               for court in db.query(FeuerprobeCourt).filter(FeuerprobeCourt.duel_id == duel.id).all()
               for item in (court.appeals or {}).values())


async def nightly() -> None:
    db = SessionLocal()
    try:
        duels = db.query(FeuerprobeDuel).filter(FeuerprobeDuel.ended_at.is_(None)).all()
        ids = [duel.id for duel in duels]
        for duel in duels:
            service.sync_duel(db, duel)
            db.commit()
    finally:
        db.close()
    for duel_id in ids:
        await run_duel(duel_id)
    log.info("Feuerprobe nightly: %s duels", len(ids))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(nightly())
