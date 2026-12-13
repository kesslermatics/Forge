"""Ragnarök service: who may play, the city's founding, the sync on every visit, and the state for the app.

Every visit reconciles the Spielprotokoll with the player's data, judges the open trial and puts up the next one
(``sync``). The state then carries what the city shows: the Schmiede stage and XP bar, the XP that arrived since
the last visit, the Runenstein, Heid, the districts with their Grundsteine and the Chronik.
"""
from __future__ import annotations

from dataclasses import replace
from datetime import date, datetime
from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.models import RagnarokBooking, RagnarokProfile, RagnarokTrial, User
from app.services.ragnarok import bar, beasts, city, data, engine, gyms, heid, ledger, pause, rules, trials

CHRONICLE_LIMIT = 40
RECENT_RESULT_DAYS = 3
WEEKDAYS = ("Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag")
class RagnarokError(ValueError):
    """A user-facing error (shown as the message)."""


def allowed(user: User) -> bool:
    """While Ragnarök is being built only the accounts in RAGNAROK_USERS see it ("*" opens it for everyone)."""
    names = {name.strip().casefold() for name in (settings.ragnarok_users or "").split(",") if name.strip()}
    return "*" in names or (user.username or "").casefold() in names


def ensure_profile(db: Session, user_id, today: date) -> RagnarokProfile:
    """The player's city, founded on the first visit. Two first visits at once (two tabs) found it only once."""
    profile = db.get(RagnarokProfile, user_id)
    if profile is None:
        try:
            with db.begin_nested():
                profile = RagnarokProfile(user_id=user_id, started_on=today, stage=1, seen_booking_id=0, seen_stage=1, welcomed=False)
                db.add(profile)
                db.flush()
        except IntegrityError:
            profile = db.get(RagnarokProfile, user_id)
    return profile


def sync(db: Session, user: User, *, moment: datetime | None = None) -> tuple[RagnarokProfile, engine.Snapshot, trials.Ctx, trials.Advance, float]:
    moment = (moment or data.now_berlin()).astimezone(data.BERLIN)
    # One visit at a time per player: founding, booking and judging the trial must not run twice in parallel.
    ledger.lock_user(db, user.id)
    profile = ensure_profile(db, user.id, moment.date())
    snapshot = data.load_snapshot(db, user.id, profile.started_on, moment=moment)
    snapshot = replace(snapshot, paused=pause.days(pause.of(db, user.id), snapshot.today))
    ledger.reconcile(db, user.id, engine.expected_bookings(snapshot))
    total = ledger.total(db, user.id)
    ctx = trials.Ctx.of(snapshot)
    # Phase 8: during a pause the trial rests, neither judged nor put up.
    advance = trials.advance(db, profile, ctx, total) if snapshot.today not in snapshot.paused else trials.Advance()
    db.commit()
    return profile, snapshot, ctx, advance, total


# ── pieces of the state ──────────────────────────────────────────────────────────

def _stage(profile: RagnarokProfile, total: float, trial: RagnarokTrial | None) -> dict:
    stage = profile.stage
    following = stage + 1 if stage < rules.MAX_STAGE else None
    return {
        "stage": stage, "name": rules.stage_name(stage), "title": rules.stage_title(stage), "image": f"schmiede-{stage:02d}",
        "xp": round(total), "floor": rules.stage_xp(stage), "next": rules.stage_xp(following) if following else None,
        "next_name": rules.stage_name(following) if following else None,
        "next_title": rules.is_title_boundary(following) if following else False,
        "waiting": bool(following and total >= rules.stage_xp(following)),
        "max": stage >= rules.MAX_STAGE,
    }


def _line(line: RagnarokBooking) -> dict:
    return {
        "id": line.id, "day": line.day.isoformat(), "rule": line.rule, "rule_name": rules.RULE_NAMES.get(line.rule, line.rule),
        "title": line.title, "xp": round(line.xp, 1), "kind": line.kind, "calc": line.calc, "reason": line.reason,
        "flags": list(line.flags or []),
    }


def chronicle(db: Session, user_id, *, before_id: int | None = None, limit: int = CHRONICLE_LIMIT) -> list[dict]:
    """The newest lines first. Zero lines stay out unless they explain something (suspended, a base set)."""
    query = db.query(RagnarokBooking).filter(RagnarokBooking.user_id == user_id)
    if before_id:
        query = query.filter(RagnarokBooking.id < before_id)
    out = []
    for line in query.order_by(RagnarokBooking.id.desc()).limit(limit * 3):
        if abs(line.xp) < ledger.EPSILON and line.kind == "info":
            continue
        out.append(_line(line))
        if len(out) >= limit:
            break
    return out


def _arrived(db: Session, user_id, seen_id: int) -> dict:
    """XP since the last visit, per rule, for the flight into the bar."""
    lines = (db.query(RagnarokBooking).filter(RagnarokBooking.user_id == user_id, RagnarokBooking.id > seen_id)
             .order_by(RagnarokBooking.id.asc()).all())
    per_rule: dict[str, dict] = {}
    for line in lines:
        if abs(line.xp) < ledger.EPSILON:
            continue
        item = per_rule.setdefault(line.rule, {"rule": line.rule, "label": rules.RULE_NAMES.get(line.rule, line.rule), "xp": 0.0, "lines": 0})
        item["xp"] += line.xp
        item["lines"] += 1
    groups = [{**item, "xp": round(item["xp"], 1)} for item in per_rule.values() if abs(item["xp"]) >= ledger.EPSILON]
    groups.sort(key=lambda item: -item["xp"])
    return {"xp_before": ledger.total_until(db, user_id, seen_id), "groups": groups,
            "last_id": lines[-1].id if lines else seen_id, "xp": round(sum(item["xp"] for item in groups), 1)}


def _week_xp(db: Session, user_id, today: date) -> float:
    monday = engine.monday(today)
    rows = db.query(RagnarokBooking.xp).filter(RagnarokBooking.user_id == user_id, RagnarokBooking.day >= monday,
                                              RagnarokBooking.day <= today).all()
    return round(sum(row[0] for row in rows), 1)


def _trial(trial: RagnarokTrial, snapshot: engine.Snapshot) -> dict:
    starts = data.aware(trial.starts_at).astimezone(data.BERLIN)
    now = snapshot.now or data.now_berlin()
    return {
        "id": trial.id, "stage": trial.stage, "stage_name": rules.stage_name(trial.stage), "title_trial": trial.title_trial,
        "new_title": rules.stage_title(trial.stage) if trial.title_trial else None, "attempt": trial.attempt,
        "area": trial.area, "area_label": trials.AREA_LABEL.get(trial.area, trial.area), "template": trial.template,
        "task": trial.task, "hint": trials.task_hint(trial.template, trial.params or {}),
        "instant": trials.TEMPLATES[trial.template].instant if trial.template in trials.TEMPLATES else True,
        "starts_at": starts.isoformat(), "starts_on": starts.date().isoformat(),
        "starts_weekday": WEEKDAYS[starts.weekday()], "due_on": trial.due_on.isoformat(),
        "due_weekday": WEEKDAYS[trial.due_on.weekday()], "days_left": max(0, (trial.due_on - snapshot.today).days),
        "pending_start": starts > now, "status": trial.status, "progress": trial.progress or {},
        "decided_on": trial.decided_on.isoformat() if trial.decided_on else None,
    }


def _heid(profile: RagnarokProfile, trial: RagnarokTrial | None, stage: dict, snapshot: engine.Snapshot,
          recent: RagnarokTrial | None) -> dict:
    if not profile.welcomed:
        return {"pose": "gruesst", "text": heid.WELCOME, "pending": False, "trial_id": None}
    if trial is not None:
        starts = data.aware(trial.starts_at).astimezone(data.BERLIN)
        if starts > (snapshot.now or data.now_berlin()):
            return {"pose": "liest", "text": f"{heid.PENDING_RETRY} Ab {WEEKDAYS[starts.weekday()]} steht sie dort.",
                    "pending": False, "trial_id": None}
        written = (trial.heid or {}).get("text")
        return {"pose": (trial.heid or {}).get("pose") or heid.announce_pose(trial), "text": written or heid.fallback(trial),
                "pending": not written, "trial_id": trial.id}
    if stage["max"]:
        return {"pose": "verneigt", "text": "Du hast die Schmiede der Götter errichtet. Ich verneige mich, Schmied.",
                "pending": False, "trial_id": None}
    if recent is not None and recent.status == "bestanden":
        return {"pose": "jubelt", "text": heid.passed_line(f"{recent.id}"), "pending": False, "trial_id": None}
    return {"pose": "wartet", "text": heid.waiting_line(f"{profile.user_id}:{profile.stage}:{snapshot.today}"),
            "pending": False, "trial_id": None}


def _unlocks(before: int, after: int) -> list[str]:
    """What a stage-up opens in the city: gym places and neighbourhoods."""
    out = []
    places = city.gym_places(after) - city.gym_places(before)
    if places > 0:
        out.append("Ein neuer Gym-Platz" if places == 1 else f"{places} neue Gym-Plätze")
    for key in city.open_districts(after):
        if key not in city.open_districts(before):
            out.append(f"Ein neues Viertel: {city.DISTRICTS[key]['name']}")
    return out


def found_gym(db: Session, user: User, district: str, plot: int) -> dict:
    profile = db.get(RagnarokProfile, user.id)
    if profile is None:
        raise RagnarokError("Noch keine Stadt.")
    gym = gyms.found(db, profile, district, plot)
    db.commit()
    return {"id": gym.id}


def place_heart(db: Session, user: User, gym_id: int, exercise_key: str, *, moment: datetime | None = None) -> list[gyms.Job]:
    profile = db.get(RagnarokProfile, user.id)
    if profile is None:
        raise RagnarokError("Noch keine Stadt.")
    snapshot = data.load_snapshot(db, user.id, profile.started_on, moment=moment)
    jobs = gyms.place(db, user.id, gym_id, exercise_key, snapshot)
    db.commit()
    return jobs


def take_down_heart(db: Session, user: User, heart_id: int) -> None:
    gyms.take_down(db, user.id, heart_id)
    db.commit()


def _city(db: Session, user: User, moment: datetime | None = None) -> tuple[RagnarokProfile, dict, datetime, list]:
    profile = db.get(RagnarokProfile, user.id)
    if profile is None:
        raise RagnarokError("Noch keine Stadt.")
    moment = (moment or data.now_berlin()).astimezone(data.BERLIN)
    snapshot = data.load_snapshot(db, user.id, profile.started_on, moment=moment)
    staples = bar.staples(db, user.id, snapshot.today)
    return profile, gyms.view(db, profile, snapshot, staples, moment), moment, staples


def collect_gold(db: Session, user: User, gym_id: int, *, moment: datetime | None = None) -> dict:
    ledger.lock_user(db, user.id)
    profile, shown, moment, _ = _city(db, user, moment)
    amount = gyms.collect(db, profile, gym_id, shown, moment)
    db.commit()
    return {"gold": amount, "wallet": profile.gold}


def upgrade_gym(db: Session, user: User, gym_id: int, *, moment: datetime | None = None) -> list[gyms.Job]:
    ledger.lock_user(db, user.id)
    profile, shown, moment, _ = _city(db, user, moment)
    jobs = gyms.upgrade(db, profile, gym_id, shown, moment)
    db.commit()
    return jobs


def buy_item(db: Session, user: User, gym_id: int, item: str) -> None:
    ledger.lock_user(db, user.id)
    profile = db.get(RagnarokProfile, user.id)
    if profile is None:
        raise RagnarokError("Noch keine Stadt.")
    gyms.buy(db, profile, gym_id, item)
    db.commit()


def remove_item(db: Session, user: User, gym_id: int, item: str) -> None:
    gyms.remove_item(db, user.id, gym_id, item)
    db.commit()


def bar_place(db: Session, user: User, gym_id: int, staple_key: str, *, moment: datetime | None = None) -> list[gyms.Job]:
    moment = (moment or data.now_berlin()).astimezone(data.BERLIN)
    jobs = gyms.bar_place(db, user.id, gym_id, staple_key, bar.staples(db, user.id, moment.date()), moment)
    db.commit()
    return jobs


def bar_remove(db: Session, user: User, gym_id: int, staple_key: str) -> None:
    gyms.bar_remove(db, user.id, gym_id, staple_key)
    db.commit()


def build_walhall(db: Session, user: User) -> int:
    ledger.lock_user(db, user.id)
    profile = db.get(RagnarokProfile, user.id)
    if profile is None:
        raise RagnarokError("Noch keine Stadt.")
    stage = gyms.build_walhall(db, profile)
    db.commit()
    return stage


def beast_seen(db: Session, user: User, fight_id: int, damage: float) -> None:
    beasts.mark_seen(db, user.id, fight_id, damage)
    db.commit()


def reviews_seen(db: Session, user: User, gym_id: int) -> None:
    gyms.mark_reviews_seen(db, user.id, gym_id, datetime.now(data.BERLIN))
    db.commit()


def review_jobs(db: Session, user: User, shown: dict, *, moment: datetime | None = None) -> list[dict]:
    profile = db.get(RagnarokProfile, user.id)
    if profile is None:
        return []
    return gyms.due_reviews(db, profile, shown, (moment or data.now_berlin()).astimezone(data.BERLIN))




def state(db: Session, user: User, *, moment: datetime | None = None, jobs: list | None = None) -> dict[str, Any]:
    if not allowed(user):
        return {"access": False}
    profile, snapshot, ctx, advance, total = sync(db, user, moment=moment)
    fight = beasts.update(db, profile, snapshot, snapshot.now, jobs if jobs is not None else [])
    gyms.credit_deeds(db, profile, len({day for days in fight["records"].values() for day in days}))
    db.commit()
    trial = trials.open_trial(db, user.id)
    decided = (db.query(RagnarokTrial).filter(RagnarokTrial.user_id == user.id, RagnarokTrial.status != "offen")
               .order_by(RagnarokTrial.id.desc()).first())
    recent = decided if decided and decided.decided_on and (snapshot.today - decided.decided_on).days <= RECENT_RESULT_DAYS else None
    stage = _stage(profile, total, trial)
    ceremony = None
    if profile.stage > profile.seen_stage:
        ceremony = {"from": profile.seen_stage, "to": profile.stage, "name": rules.stage_name(profile.stage),
                    "title": rules.stage_title(profile.stage), "new_title": rules.is_title_boundary(profile.stage),
                    "from_image": f"schmiede-{profile.seen_stage:02d}", "to_image": f"schmiede-{profile.stage:02d}",
                    "task": decided.task if decided and decided.status == "bestanden" else None,
                    "unlocks": _unlocks(profile.seen_stage, profile.stage)}
    return {
        "access": True,
        "player": {"name": (user.first_name or user.username or "Schmied").strip()},
        "started_on": profile.started_on.isoformat(),
        "today": snapshot.today.isoformat(),
        "welcome": not profile.welcomed,
        "tutorials_seen": list(profile.tutorials or []),
        "stage": stage,
        "arrived": _arrived(db, user.id, profile.seen_booking_id),
        "week_xp": _week_xp(db, user.id, snapshot.today),
        "ceremony": ceremony,
        "trial": _trial(trial, snapshot) if trial else None,
        "last_trial": _trial(recent, snapshot) if recent else None,
        "heid": _heid(profile, trial, stage, snapshot, recent),
        "city": gyms.view(db, profile, snapshot, bar.staples(db, user.id, snapshot.today), snapshot.now),
        "beast": beasts.view(db, fight, snapshot.today),
        "pause": _pause(db, user.id),
        "chronicle": chronicle(db, user.id),
    }


def _pause(db: Session, user_id) -> dict | None:
    running = pause.current(pause.of(db, user_id))
    return {"since": running.starts_on.isoformat()} if running else None


def set_pause(db: Session, user: User, on: bool, *, moment: datetime | None = None) -> None:
    """Phase 8: pause the city or play on. Everything up to now is decided first."""
    if not allowed(user):
        raise RagnarokError("Ragnarök ist noch nicht offen.")
    state(db, user, moment=moment)
    now = (moment or data.now_berlin()).astimezone(data.BERLIN)
    ledger.lock_user(db, user.id)
    if on:
        pause.start(db, user.id, now.date())
    else:
        pause.resume(db, user.id, now.date(), now)
    db.commit()


def mark_seen(db: Session, user: User, *, booking_id: int | None, stage: int | None, welcomed: bool | None,
              tutorial: str | None = None) -> None:
    profile = db.get(RagnarokProfile, user.id)
    if profile is None:
        raise RagnarokError("Noch keine Stadt.")
    if booking_id is not None:
        profile.seen_booking_id = max(profile.seen_booking_id or 0, min(int(booking_id), ledger.last_id(db, user.id)))
    if stage is not None:
        profile.seen_stage = max(profile.seen_stage or 1, min(int(stage), profile.stage))
    if welcomed:
        profile.welcomed = True
    if tutorial and tutorial not in (profile.tutorials or []) and len(tutorial) <= 40:
        profile.tutorials = [*(profile.tutorials or []), tutorial]
    db.commit()


async def heid_for_trial(db: Session, user: User, trial_id: int) -> dict:
    """Heid's announcement of a trial, written once by the LLM and kept; her own line when it fails."""
    trial = db.get(RagnarokTrial, trial_id)
    if trial is None or trial.user_id != user.id:
        raise RagnarokError("Prüfung nicht gefunden.")
    if (trial.heid or {}).get("text"):
        return trial.heid
    text = await heid.write_announcement(trial, user.first_name, (trial.params or {}).get("missing_before"))
    pose = heid.announce_pose(trial)
    if text is None:
        return {"text": heid.fallback(trial), "pose": pose, "model": None}
    trial.heid = {"text": text, "pose": pose, "model": settings.openai_model}
    db.commit()
    return trial.heid


__all__ = ["allowed", "state", "mark_seen", "heid_for_trial", "chronicle", "RagnarokError"]


# ── Phase 7: outside the game ────────────────────────────────────────────────────

def summary(state_now: dict) -> dict:
    """What Home shows: the creature, and a line only when there is something to do."""
    city_now, beast = state_now["city"], state_now.get("beast")
    opened = [gym for gym in city_now["gyms"] if gym["opened"]]
    return {
        "access": True,
        "beast": {key: beast[key] for key in ("id", "name", "epithet", "image", "image_pending", "hp", "damage", "days_left",
                                              "district_acc", "outcome", "loot_gold", "loot_iron", "previous")} if beast else None,
        "gold_ready": sum(gym["economy"]["stored"] for gym in opened if gym.get("economy")),
        "ruined": [gym["name"] for gym in opened if gym.get("ruined")],
        "new_reviews": sum(gym.get("reviews_new", 0) for gym in opened),
        "trial_waiting": bool(state_now["stage"].get("waiting")),
        "pause": state_now.get("pause"),
    }


def strike(db: Session, user: User, session_id: str, *, moment: datetime | None = None, jobs: list | None = None) -> dict | None:
    """The page of the training story: what this session did to the creature of the week."""
    if not allowed(user):
        return None
    profile, snapshot, _ctx, _advance, _total = sync(db, user, moment=moment)
    result = beasts.update(db, profile, snapshot, snapshot.now, jobs if jobs is not None else [])
    db.commit()
    fight = result["fight"]
    if fight is None or result["paused"]:                         # Phase 8: a pause leaves the story alone
        return None
    hits = [hit for hit in result["hits"] if hit.get("session") == session_id]
    done = round(sum(hit["damage"] for hit in hits), 1)
    if done <= 0:
        return None
    view = beasts.view(db, result, snapshot.today)
    session = next((s for s in snapshot.sessions if s.id == session_id), None)
    keys = {e.identity[0] for e in session.exercises} if session else set()
    grown = [{"name": heart.name, "level": len(result["records"].get(heart.exercise_key, []))}
             for heart in result["hearts"] if heart.exercise_key in keys and session and session.day in result["records"].get(heart.exercise_key, [])]
    after = result["total"]
    return {
        "beast": {key: view[key] for key in ("name", "epithet", "mythology", "image", "district_acc", "days_left", "loot_gold", "loot_iron")},
        "hp": fight.hp, "before": round(after - done, 1), "after": after, "damage": done, "hits": hits,
        "fell": fight.outcome == "gewonnen" and after - done < fight.hp, "outcome": fight.outcome, "hearts": grown,
    }
