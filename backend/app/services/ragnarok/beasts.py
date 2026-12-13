"""Phase 5: the creature of the week (concept section 15, decided 13.12.2026).

One creature per week for every player. The LLM chooses it from a real mythology on the first visit of the week, the
image pipeline draws it. Every player fights it alone:

- Life: 85 % of their own XP per week over the 28 days before the fight (computed from the real data, so it works
  from the first day of the game), scaled to the days of the fight. A weak phase makes the next creature weaker.
- Damage: the XP of the fight's days (the Spielprotokoll), plus a bonus for every set on a Herzstück that grows
  with the square root of its level.
- Target: a random district with an opened gym.
- Win (its life reaches zero): gold, two Eisen and a golden page in the Bestiarium.
- Loss (still standing after its last day): the gyms of the target district lie in ruins, no guests and no gold,
  until one of their Herzstücke is trained again. No max attempt: a normal training rebuilds.
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import random
import re
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.models import RagnarokBeast, RagnarokBooking, RagnarokFight, RagnarokGym, RagnarokHeart, RagnarokProfile
from app.services.ragnarok import city, engine, images, ledger
from app.services.ragnarok.engine import Snapshot, monday, session_flags, valid_sessions

log = logging.getLogger(__name__)

HP_SHARE = 0.85
LOOKBACK_DAYS = 28
MIN_FIGHT_DAYS = 3          # a creature that comes later than Friday stays until the Sunday after
HP_FLOOR_WEEK = 150.0       # a week without any history still gives a creature
HEART_SET = 3.0             # extra damage per set on a Herzstück …
HEART_LEVEL = 0.5           # … times (1 + 0.5 · √level)
WIN_IRON = 2
WIN_GOLD_SHARE = 0.3        # gold = 30 % of its life, at least 150
WIN_GOLD_MIN = 150
ONE_OFF_RULES = {"R-MEIL"}
ACCUSATIVE = {"markt": "den Markt", "hafen": "den Hafen", "gelehrte": "das Gelehrtenviertel", "altstadt": "die Altstadt",
              "krieger": "das Kriegerviertel", "bauern": "das Bauernland"}  # milestones happen once; they say nothing about a normal week

FALLBACK = (
    {"name": "Fenrir", "mythology": "nordisch", "epithet": "der gefesselte Wolf",
     "lore": "Die Götter banden ihn mit einer Fessel aus dem Atem der Fische. Jetzt hat er sie durchgekaut und riecht frisches Eisen.",
     "look": "a gigantic black wolf with glowing ember eyes, broken golden chains hanging from its neck, fur like smoke"},
    {"name": "Minotauros", "mythology": "griechisch", "epithet": "Herr des Labyrinths",
     "lore": "Er verlief sich jahrhundertelang im eigenen Labyrinth. Eure Gassen findet er übersichtlicher.",
     "look": "a towering bull-headed giant with bronze horns, a heavy double axe and a torn leather kilt, steam from its nostrils"},
    {"name": "Kappa", "mythology": "japanisch", "epithet": "der Flussgeist",
     "lore": "Er lebt im Wasser und liebt Gurken und Ringkämpfe. Euren Hafen hält er für einen sehr großen Fluss.",
     "look": "a huge turtle-like river demon with a beak, a water-filled bowl on its head, green scaly skin and webbed claws"},
    {"name": "Ammit", "mythology": "ägyptisch", "epithet": "die Verschlingerin",
     "lore": "Sie frisst die Herzen derer, die vor dem Gericht der Toten zu leicht befunden wurden. Sie hat gehört, ihr wiegt euch täglich.",
     "look": "a colossal beast with the head of a crocodile, the mane and forelegs of a lion and the hindquarters of a hippo"},
    {"name": "Leschi", "mythology": "slawisch", "epithet": "der Waldherr",
     "lore": "Er führt Wanderer im Kreis, bis sie umfallen. Eure Laufbänder findet er beleidigend.",
     "look": "a gigantic forest spirit made of bark and moss, antlers like dead trees, long arms and glowing green eyes"},
    {"name": "Jörmungandr", "mythology": "nordisch", "epithet": "die Midgardschlange",
     "lore": "Sie umschlingt die ganze Welt und beißt sich in den Schwanz. Heute hat sie Hunger auf etwas anderes.",
     "look": "an immense sea serpent with dark green scales, rising from mist, ridged spines and a huge fanged maw"},
)

CHOOSE_PROMPT = """Du wählst das Wesen der Woche für Ragnarök, ein Aufbauspiel in einer nordischen Schmiedestadt voller Gyms.
Wähle ein großes, bedrohliches Wesen aus einer echten Mythologie oder Sage der Welt (nordisch, griechisch, japanisch, ägyptisch,
slawisch, keltisch, mesoamerikanisch, mesopotamisch, indisch, chinesisch …). Es darf noch nicht vorgekommen sein, und die
Mythologie soll sich gegenüber den letzten abwechseln. Schon vorgekommen: {used}.
Antworte nur mit JSON:
{{"name": "Name", "mythology": "Mythologie als Adjektiv, z. B. griechisch", "epithet": "Beiname, 2 bis 4 Wörter",
"lore": "2 bis 3 Sätze auf Deutsch: wer es in der Sage ist und warum es jetzt vor der Stadt steht; düster mit einem Augenzwinkern, ohne Zahlen",
"look": "one English sentence (max 35 words) describing its appearance for an illustrator"}}"""


# ── the creature ─────────────────────────────────────────────────────────────────

def ensure_beast(db: Session, week: date, now: datetime) -> tuple[RagnarokBeast, bool]:
    """The creature of a week; created (and its picture requested) by the first visit of anyone that week."""
    beast = db.query(RagnarokBeast).filter(RagnarokBeast.week_start == week).first()
    if beast is not None:
        return beast, False
    try:
        with db.begin_nested():
            beast = RagnarokBeast(week_start=week)
            images.request(beast, now)
            db.add(beast)
            db.flush()
        return beast, True
    except IntegrityError:
        return db.query(RagnarokBeast).filter(RagnarokBeast.week_start == week).one(), False


def _parse(text: str) -> dict | None:
    match = re.search(r"\{.*\}", text or "", re.S)
    try:
        data = json.loads(match.group(0)) if match else None
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None
    fields = {key: " ".join(str(data.get(key) or "").split()) for key in ("name", "mythology", "epithet", "lore", "look")}
    if not (2 <= len(fields["name"]) <= 60 and 20 <= len(fields["lore"]) <= 600 and 10 <= len(fields["look"]) <= 400):
        return None
    fields["mythology"], fields["epithet"] = fields["mythology"][:60], fields["epithet"][:100]
    return fields


async def choose(used: list[str]) -> dict:
    """The LLM picks a creature it has not picked before; without an answer the first unused one of the fallback list."""
    from openai import AsyncOpenAI

    try:
        client = AsyncOpenAI(api_key=settings.openai_api_key, base_url=settings.openai_base_url)
        response = await asyncio.wait_for(client.chat.completions.create(
            model=settings.openai_model,
            messages=[{"role": "user", "content": CHOOSE_PROMPT.format(used=", ".join(used[-40:]) or "noch keines")}],
            extra_body={"reasoning": {"effort": "low"}},
        ), timeout=30)
        chosen = _parse(response.choices[0].message.content or "")
        if chosen and chosen["name"].casefold() not in {name.casefold() for name in used}:
            return chosen
    except Exception:  # noqa: BLE001 - the fallback list still gives a creature
        log.exception("Could not choose the creature of the week")
    taken = {name.casefold() for name in used}
    return dict(next((item for item in FALLBACK if item["name"].casefold() not in taken), FALLBACK[len(used) % len(FALLBACK)]))


async def fill(db: Session, beast: RagnarokBeast) -> None:
    used = [row[0] for row in db.query(RagnarokBeast.name).filter(RagnarokBeast.name.isnot(None)).order_by(RagnarokBeast.week_start)]
    chosen = await choose(used)
    beast.name, beast.mythology, beast.epithet = chosen["name"], chosen["mythology"], chosen["epithet"]
    beast.lore, beast.look = chosen["lore"], chosen["look"]
    db.commit()


def picture_prompt(beast: RagnarokBeast) -> str:
    return (f"A colossal mythological creature towering over a town: {beast.look} It is {beast.name} from {beast.mythology} myth. "
            "It rises up and looks down menacingly, seen from slightly below, the whole body or at least head, shoulders and arms "
            f"visible, dramatic rim light. {images.STYLE} {images.CUTOUT}")


# ── the fight ────────────────────────────────────────────────────────────────────

def fight_end(start: date) -> date:
    sunday = monday(start) + timedelta(days=6)
    return sunday if (sunday - start).days + 1 >= MIN_FIGHT_DAYS else sunday + timedelta(days=7)


def life(snapshot: Snapshot, starts_on: date, days: int) -> int:
    """85 % of the player's XP per week over the 28 days before the fight, from the real data (also before the game began)."""
    first = starts_on - timedelta(days=LOOKBACK_DAYS)
    past = replace(snapshot, start_on=first)
    xp = sum(item.xp for item in engine.expected_bookings(past) if first <= item.day < starts_on and item.rule not in ONE_OFF_RULES)
    weekly = max(HP_FLOOR_WEEK, xp / (LOOKBACK_DAYS / 7))
    return max(1, round(HP_SHARE * weekly * days / 7))


def latest_fight(db: Session, user_id) -> RagnarokFight | None:
    return db.query(RagnarokFight).filter(RagnarokFight.user_id == user_id).order_by(RagnarokFight.id.desc()).first()


def _aware(moment: datetime | None) -> datetime | None:
    return moment if moment is None or moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def damage(db: Session, fight: RagnarokFight, snapshot: Snapshot, hearts: list[RagnarokHeart],
           records: dict[str, list[date]]) -> tuple[float, list[dict]]:
    """XP of the fight's days (net of corrections) plus the Herzstück bonus, as hits in the order they happened."""
    until = min(fight.ends_on, snapshot.today)
    rows = (db.query(RagnarokBooking).filter(RagnarokBooking.user_id == fight.user_id, RagnarokBooking.day >= fight.starts_on,
                                             RagnarokBooking.day <= until).order_by(RagnarokBooking.id).all())
    by_key: dict[str, dict] = {}
    for row in rows:
        item = by_key.setdefault(row.key, {"label": row.title or row.rule, "damage": 0.0, "crit": row.rule == "R-PR",
                                           "day": row.day.isoformat(), "order": row.id,
                                           "session": row.source_id if row.source_type == "einheit" else None})
        item["damage"] += row.xp
    hits = [item for item in by_key.values() if item["damage"] > 0.05]
    levels = {heart.exercise_key: len(records.get(heart.exercise_key, [])) for heart in hearts}
    for session in valid_sessions(snapshot, session_flags(snapshot.sessions)):
        if not fight.starts_on <= session.day <= until:
            continue
        bonus = sum(len(exercise.sets) * HEART_SET * (1 + HEART_LEVEL * math.sqrt(levels[exercise.identity[0]]))
                    for exercise in session.exercises if exercise.identity[0] in levels)
        if bonus > 0:
            hits.append({"label": f"Herzstücke · {session.name}", "damage": bonus, "crit": False, "day": session.day.isoformat(),
                         "order": 10**9 + int(session.started_at.timestamp()), "session": session.id})
    hits.sort(key=lambda item: (item["day"], item["order"]))
    for item in hits:
        item["damage"] = round(item["damage"], 1)
        item.pop("order")
    return round(sum(item["damage"] for item in hits), 1), hits


def settle(profile: RagnarokProfile, fight: RagnarokFight, total: float, gyms: list[RagnarokGym], today: date, now: datetime) -> None:
    if fight.outcome != "offen":
        return
    if total >= fight.hp:
        fight.outcome, fight.decided_at = "gewonnen", now
        fight.loot_gold, fight.loot_iron = max(WIN_GOLD_MIN, round(fight.hp * WIN_GOLD_SHARE)), WIN_IRON
        profile.gold = (profile.gold or 0) + fight.loot_gold
    elif today > fight.ends_on:
        fight.outcome, fight.decided_at = "verloren", now
        for gym in gyms:
            if gym.district == fight.district and gym.opened_at and not gym.ruined_at:
                gym.ruined_at = gym.gold_collected_at = now        # uncollected gold is lost in the ruins


def rebuild(gyms: list[RagnarokGym], hearts: list[RagnarokHeart], snapshot: Snapshot, now: datetime) -> list[int]:
    """A ruined gym stands again once one of its Herzstücke was trained after the loss."""
    sessions = valid_sessions(snapshot, session_flags(snapshot.sessions))
    rebuilt = []
    for gym in gyms:
        since = _aware(gym.ruined_at)
        if since is None:
            continue
        keys = {heart.exercise_key for heart in hearts if heart.gym_id == gym.id}
        if any(session.started_at > since and any(e.identity[0] in keys and e.sets for e in session.exercises) for session in sessions):
            gym.ruined_at, gym.gold_collected_at = None, now
            rebuilt.append(gym.id)
    return rebuilt


def update(db: Session, profile: RagnarokProfile, snapshot: Snapshot, now: datetime, jobs: list) -> dict:
    """Decide the running fight, rebuild what was trained, start the fight of a new week. Returns what the view needs."""
    from app.services.ragnarok.gyms import gyms_of, hearts_of

    # sync() committed and so released the player's lock; two visits at once must not start the fight twice.
    ledger.lock_user(db, profile.user_id)
    gyms, hearts = gyms_of(db, profile.user_id), hearts_of(db, profile.user_id)
    records = city.record_days(snapshot, session_flags(snapshot.sessions))
    fight = latest_fight(db, profile.user_id)
    if fight is not None and fight.outcome == "offen":
        total, _ = damage(db, fight, snapshot, hearts, records)
        settle(profile, fight, total, gyms, snapshot.today, now)
    rebuild(gyms, hearts, snapshot, now)
    if fight is None or fight.ends_on < snapshot.today:
        week = monday(snapshot.today)
        beast, created = ensure_beast(db, week, now)
        if created:
            jobs.append(("beast", beast.id))
        ends = fight_end(snapshot.today)
        districts = sorted({gym.district for gym in gyms if gym.opened_at}) or city.open_districts(profile.stage)
        hp = life(snapshot, snapshot.today, (ends - snapshot.today).days + 1)
        try:
            with db.begin_nested():
                fight = RagnarokFight(user_id=profile.user_id, beast_id=beast.id, district=random.Random(f"{profile.user_id}:{week}").choice(districts),
                                      starts_on=snapshot.today, ends_on=ends, hp=hp, outcome="offen", seen_damage=0.0, loot_gold=0, loot_iron=0)
                db.add(fight)
                db.flush()
        except IntegrityError:                                  # a parallel visit (without the lock, e.g. SQLite) was faster
            fight = latest_fight(db, profile.user_id)
    total, hits = damage(db, fight, snapshot, hearts, records)
    settle(profile, fight, total, gyms, snapshot.today, now)
    return {"fight": fight, "total": total, "hits": hits, "records": records, "hearts": hearts}


def won_count(db: Session, user_id) -> int:
    return db.query(RagnarokFight).filter(RagnarokFight.user_id == user_id, RagnarokFight.outcome == "gewonnen").count()


def _beast_view(beast: RagnarokBeast) -> dict:
    ready = beast.image_status == "ready"
    return {"name": beast.name, "mythology": beast.mythology, "epithet": beast.epithet, "lore": beast.lore,
            "image": images.link(beast.image_key) if ready else None,
            "image_pending": not ready and beast.image_attempts < images.MAX_ATTEMPTS, "week": beast.week_start.isoformat()}


def view(db: Session, update_result: dict, today: date) -> dict:
    fight: RagnarokFight = update_result["fight"]
    beast = db.get(RagnarokBeast, fight.beast_id)
    past = (db.query(RagnarokFight, RagnarokBeast).join(RagnarokBeast, RagnarokFight.beast_id == RagnarokBeast.id)
            .filter(RagnarokFight.user_id == fight.user_id, RagnarokFight.outcome != "offen", RagnarokFight.id != fight.id)
            .order_by(RagnarokFight.id.desc()).all())
    return {
        "id": fight.id, **_beast_view(beast),
        "district": fight.district, "district_name": city.DISTRICTS[fight.district]["name"], "district_acc": ACCUSATIVE[fight.district],
        "hp": fight.hp, "damage": update_result["total"], "seen_damage": round(fight.seen_damage or 0, 1), "hits": update_result["hits"][-40:],
        "starts_on": fight.starts_on.isoformat(), "ends_on": fight.ends_on.isoformat(), "days_left": max(0, (fight.ends_on - today).days + 1),
        "outcome": fight.outcome, "loot_gold": fight.loot_gold, "loot_iron": fight.loot_iron,
        "bestiary": [{**_beast_view(b), "outcome": f.outcome, "hp": f.hp} for f, b in past if b.name],
        "previous": _previous(past, today),
    }


def _previous(past: list, today: date) -> dict | None:
    """The fight decided in the last three days, so the map can say how it ended."""
    if not past:
        return None
    fight, beast = past[0]
    decided = _aware(fight.decided_at)
    if decided is None or (today - decided.date()).days > 3:
        return None
    return {"name": beast.name, "outcome": fight.outcome, "district_name": city.DISTRICTS[fight.district]["name"],
            "district_acc": ACCUSATIVE[fight.district],
            "loot_gold": fight.loot_gold, "loot_iron": fight.loot_iron}


def mark_seen(db: Session, user_id, fight_id: int, shown: float) -> None:
    fight = db.get(RagnarokFight, fight_id)
    if fight is not None and fight.user_id == user_id:
        fight.seen_damage = max(fight.seen_damage or 0.0, min(float(shown), 1e7))
