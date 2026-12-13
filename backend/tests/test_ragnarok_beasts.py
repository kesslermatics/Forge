"""Ragnarök Phase 5 on SQLite: the creature of the week appears on the first visit, its life comes from the player's
own past weeks, the damage from the Spielprotokoll and the Herzstücke; a win brings gold, a loss ruins the
target district until one of its Herzstücke is trained again.

    cd backend && venv/bin/python -m pytest tests/test_ragnarok_beasts.py
"""
from __future__ import annotations

import asyncio
import os
import sys
from datetime import date, timedelta

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_ragnarok import TODAY, Gym, check, moment, setup_db  # noqa: E402
from tests.test_ragnarok_economy import _opened  # noqa: E402

from app.config import settings  # noqa: E402
from app.models import RagnarokBeast, RagnarokFight, RagnarokGym, User  # noqa: E402
from app.services.ragnarok import beasts, images, service  # noqa: E402


def _state(db, gym, day: date, jobs=None):
    return service.state(db, db.get(User, gym.user.id), moment=moment(day), jobs=jobs if jobs is not None else [])


def test_fight_end_and_parse():
    friday, saturday = date(2026, 12, 18), date(2026, 12, 19)
    check(beasts.fight_end(TODAY) == date(2026, 12, 20) and beasts.fight_end(friday) == date(2026, 12, 20), "until Sunday")
    check(beasts.fight_end(saturday) == date(2026, 12, 27), "late in the week: until the Sunday after")
    good = beasts._parse('Hier: {"name": "Hydra", "mythology": "griechisch", "epithet": "die Vielköpfige", '
                         '"lore": "Schlägt man ihr einen Kopf ab, wachsen zwei nach. Wie bei euren Sätzen.", "look": "a huge many-headed serpent"}')
    check(good and good["name"] == "Hydra", good)
    check(beasts._parse("kein json") is None and beasts._parse('{"name": "X"}') is None, "invalid answers fall back")


def test_win_brings_gold():
    Session = setup_db()
    db = Session()
    settings.ragnarok_users = "robert"
    try:
        gym = Gym(db)
        gym.history()
        profile, house = _opened(db, gym)
        gold_before = profile.gold or 0
        jobs: list = []
        state = _state(db, gym, TODAY, jobs)
        beast = state["beast"]
        fight = db.get(RagnarokFight, beast["id"])
        check(jobs == [("beast", fight.beast_id)], jobs)                      # the first visit of the week calls the creature
        check(beast["district"] == "hafen" and beast["ends_on"] == "2026-12-20" and beast["days_left"] == 7, beast)
        check(beast["hp"] > round(0.85 * beasts.HP_FLOOR_WEEK), beast["hp"])  # eight weeks of history: more than the floor
        check(beast["name"] is None and beast["image_pending"], "a shadow until the LLM and the image model are done")
        again: list = []
        _state(db, gym, TODAY, again)
        check(again == [] and db.query(RagnarokBeast).count() == 1, "one creature per week, called once")
        gym.session(TODAY)                                                   # bench and squat: two of the three Herzstücke
        db.commit()
        hit = _state(db, gym, TODAY)["beast"]
        check(hit["damage"] > beast["damage"] and any(h["label"].startswith("Herzstücke") for h in hit["hits"]), hit["hits"])
        fight.hp = 1
        db.commit()
        won = _state(db, gym, TODAY)
        check(won["beast"]["outcome"] == "gewonnen" and won["beast"]["loot_gold"] >= 300, won["beast"]["outcome"])
        check(won["city"]["wallet"]["gold"] >= gold_before + won["beast"]["loot_gold"], won["city"]["wallet"])
        later = _state(db, gym, TODAY + timedelta(days=2))
        check(later["beast"]["id"] == fight.id and later["beast"]["outcome"] == "gewonnen", "it stays beaten until its week ends")
    finally:
        settings.ragnarok_users = ""


def test_loss_ruins_the_district_and_training_rebuilds():
    Session = setup_db()
    db = Session()
    settings.ragnarok_users = "robert"
    try:
        gym = Gym(db)
        gym.history()
        _, house = _opened(db, gym)
        first = _state(db, gym, TODAY)["beast"]
        fight = db.get(RagnarokFight, first["id"])
        fight.hp = 10**6
        db.commit()
        monday = TODAY + timedelta(days=7)
        jobs: list = []
        after = _state(db, gym, monday, jobs)
        check(db.get(RagnarokFight, first["id"]).outcome == "verloren", "still standing after Sunday")
        ruined = next(g for g in after["city"]["gyms"] if g["id"] == house.id)
        check(ruined["ruined"] and ruined["economy"]["guests_per_day"] == 0 and ruined["economy"]["gold_per_day"] == 0, ruined["economy"])
        check(after["beast"]["id"] != first["id"] and after["beast"]["previous"]["outcome"] == "verloren", after["beast"]["previous"])
        check(jobs and jobs[0][0] == "beast", "a new week, a new creature")
        gym.session(monday + timedelta(days=1), squat=None)                  # one normal training with a Herzstück
        db.commit()
        rebuilt = _state(db, gym, monday + timedelta(days=1))
        check(not db.get(RagnarokGym, house.id).ruined_at and not rebuilt["city"]["gyms"][0]["ruined"], "trained, standing again")
    finally:
        settings.ragnarok_users = ""


def test_creature_is_chosen_and_drawn():
    Session = setup_db()
    db = Session()
    beast = RagnarokBeast(week_start=TODAY)
    images.request(beast, moment(TODAY))
    db.add(beast)
    db.commit()
    seen = {}

    async def fake_choose(used):
        seen["used"] = used
        return dict(beasts.FALLBACK[0])

    async def fake_generate(prompt, reference=None):
        seen["prompt"] = prompt
        return b"raw"

    import app.database as database
    originals = {name: getattr(images, name) for name in ("generate", "cutout", "store")}
    original_choose, original_session = beasts.choose, database.SessionLocal
    stored = {}
    try:
        beasts.choose = fake_choose
        images.generate, images.cutout = fake_generate, (lambda raw, side: b"beast")
        images.store = lambda key, content: stored.__setitem__(key, content)
        database.SessionLocal = Session
        asyncio.run(images.run("beast", beast.id))
        db.expire_all()
        drawn = db.get(RagnarokBeast, beast.id)
        check(drawn.name == "Fenrir" and drawn.lore and "Fenrir" in seen["prompt"], seen.get("prompt"))
        check(drawn.image_status == "ready" and drawn.image_key.startswith("ragnarok/welt/beast-"), drawn.image_key)
        check(images.resolve(images.link(drawn.image_key).rsplit("/", 1)[1]) == drawn.image_key, "a signed link for the picture")
    finally:
        for name, value in originals.items():
            setattr(images, name, value)
        beasts.choose, database.SessionLocal = original_choose, original_session


def test_training_story_page_home_summary_and_heid():
    Session = setup_db()
    db = Session()
    settings.ragnarok_users = "robert"
    try:
        gym = Gym(db)
        gym.history()
        _opened(db, gym)
        user = db.get(User, gym.user.id)
        _state(db, gym, TODAY)
        session = gym.session(TODAY)
        db.commit()
        page = service.strike(db, user, str(session.id), moment=moment(TODAY))
        check(page and page["damage"] > 0 and page["after"] - page["before"] == page["damage"], page)
        check(all(hit["session"] == str(session.id) for hit in page["hits"]) and any(h["label"].startswith("Herzstücke") for h in page["hits"]), page["hits"])
        check(service.strike(db, user, "nope", moment=moment(TODAY)) is None, "a session without hits has no page")
        home = service.summary(_state(db, gym, TODAY))
        check(home["beast"]["hp"] > 0 and home["ruined"] == [] and "gold_ready" in home, home)
        service.mark_seen(db, user, booking_id=None, stage=None, welcomed=None, tutorial="wesen")
        service.mark_seen(db, user, booking_id=None, stage=None, welcomed=None, tutorial="wesen")
        check(_state(db, gym, TODAY)["tutorials_seen"] == ["wesen"], "each explanation once")
        settings.ragnarok_users = ""
        check(service.strike(db, user, str(session.id), moment=moment(TODAY)) is None, "no page without access")
    finally:
        settings.ragnarok_users = ""


def test_ragnarok_waves_and_julfrieden():
    from app.services.ragnarok import economy

    Session = setup_db()
    db = Session()
    settings.ragnarok_users = "robert"
    try:
        gym = Gym(db)
        gym.history()
        _opened(db, gym)
        check(beasts.fight_end(date(2027, 11, 13)) == date(2027, 11, 14), "the last normal creature leaves before Ragnarök")
        jobs: list = []
        first = service.state(db, db.get(User, gym.user.id), moment=moment(date(2027, 11, 16)), jobs=jobs)
        wave = first["beast"]
        check(wave["name"] == "Fenrir" and wave["wave"] == 1 and wave["ends_on"] == "2027-11-21", wave)
        check(first["city"]["year"]["season"] == "ragnarok" and len(first["city"]["year"]["waves"]) == 3, first["city"]["year"])
        check(jobs == [("beast", db.get(RagnarokFight, wave["id"]).beast_id)], "the wave is drawn, not chosen by the LLM")
        db.get(RagnarokFight, wave["id"]).hp = 0                                # no XP in this test year: beaten at once
        db.commit()
        won = service.state(db, db.get(User, gym.user.id), moment=moment(date(2027, 11, 17)))
        check(won["city"]["year"]["waves"][0]["outcome"] == "gewonnen", won["city"]["year"]["waves"])
        quiet = service.state(db, db.get(User, gym.user.id), moment=moment(date(2027, 12, 24)))
        check(quiet["city"]["year"]["season"] == "julfrieden" and quiet["beast"]["wave"] in (1, 3), "no new creature at Christmas")
        check(economy.season(date(2028, 1, 2)) == "vorbei", "the year ends")
    finally:
        settings.ragnarok_users = ""
