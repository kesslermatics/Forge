"""Ragnarök Phase 3 and 4 on SQLite: guests and gold (piling up, capped, collected), gold for bests and trials,
equipment, extensions (gold, more places, a new picture from the old one), Walhall and the year, reviews (guest, stars, the
LLM's text or Python's own line, reputation, unseen) and the bar from the player's real staples.

    cd backend && venv/bin/python -m pytest tests/test_ragnarok_economy.py
"""
from __future__ import annotations

import asyncio
import os
import sys
from datetime import timedelta

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_ragnarok import TODAY, Gym, check, moment, setup_db  # noqa: E402
from tests.test_ragnarok_city import founded, key_of, snap  # noqa: E402

from app.models import NutritionEntry, RagnarokGym, RagnarokReview, RagnarokTrial, User  # noqa: E402
from app.services.ragnarok import bar, economy, gyms, images, reviews, service  # noqa: E402
from app.services.ragnarok.economy import Staple  # noqa: E402


def staple(name: str, kcal: float, protein: float, sugar: float = 2, fiber: float = 1, category: str | None = None, last=None) -> Staple:
    return Staple(f"bls:{name}", name, None, 5, (last or TODAY).isoformat(), 100, kcal, protein, sugar, fiber, category or economy.category(name))


def test_pure_economy():
    mix = {"arbeiter": 0.6, "haendler": 0.2, "krieger": 0.2}
    check(economy.appeal("arbeiter", "eisenkeller", []) == 1.0 and economy.appeal("arbeiter", None, []) == 0.0, "appeal")
    check(economy.appeal("aeltere", "zirkel", ["zirkel", "laufband", "sauna"]) == economy.APPEAL_CAP, "capped")
    base = dict(mix=mix, profile="eisenkeller", items=[], levels=[0, 0, 0], states=["aktiv"] * 3, stars=None, extension=1, shared=False)
    plain = economy.guests_per_day(**base)
    check(15 < plain < 20, plain)                                        # about 18 guests (35 gold) in a fresh harbour gym
    check(economy.guests_per_day(**{**base, "levels": [5, 5, 5]}) > plain * 1.8, "levels draw guests")
    check(economy.guests_per_day(**{**base, "states": ["staubig"] * 3}) == 0.0, "dusty gyms are empty")
    check(economy.guests_per_day(**{**base, "profile": "zirkel"}) < plain * 0.6, "a circuit house in the harbour is quiet")
    check(economy.guests_per_day(**{**base, "shared": True}) == plain * economy.SAME_PROFILE_SHARE, "competition")
    check(abs(economy.guests_per_day(**{**base, "extension": 3}) - plain * 1.96) < 1e-9, "room: +40 % a stage")
    check(economy.quality([25]) == 2.1 and economy.quality([100]) > economy.quality([50]) > economy.quality([25]), "levels count all year")
    per_day = economy.gold_per_day(plain)
    check(economy.stored_gold(per_day, 12) == int(per_day / 2) and economy.stored_gold(per_day, 500) == economy.store_capacity(per_day), "store")
    check(economy.stars_for(1.2, 1.0) == 5 and economy.stars_for(0.3, 0.0) == 1, "stars")
    check(economy.wishes("aeltere", []) == ["Zirkelring", "Laufbänder"], economy.wishes("aeltere", []))
    from datetime import date as day_
    spring = day_(2027, 3, 1)
    shop = economy.offers(mix=mix, profile="eisenkeller", items=[], levels=[4, 4, 4], extension=1, shared=False, today=spring)
    basis = economy.basis_gold(mix=mix, profile="eisenkeller", items=[], levels=[4, 4, 4], extension=1, shared=False)
    check(shop["extension"]["stage"] == 2 and abs(shop["extension"]["gain"] - 0.4 * basis) <= 0.5, shop["extension"])
    check(abs(shop["extension"]["gold"] - 42 * 0.4 * basis) <= 10, "an extension costs six weeks of what it brings")
    check("kreide" in shop["items"] and "zirkel" not in shop["items"] and "dehnen" not in shop["items"], sorted(shop["items"]))
    check(all(abs(o["price"] - 42 * o["gain"]) <= 21 + 5 for o in shop["items"].values()), shop["items"])
    check(economy.offers(mix=mix, profile="eisenkeller", items=[], levels=[], extension=5, shared=False, today=spring)["extension"] is None, "full")
    check(economy.offers(mix=mix, profile=None, items=[], levels=[], extension=1, shared=False, today=spring) == {"extension": None, "items": {}}, "closed")
    check(economy.payback_days(spring) == 42 and economy.payback_days(day_(2027, 11, 1)) == 30 and economy.payback_days(day_(2027, 12, 28)) == 7,
          "towards New Year's Eve everything gets cheaper, so it still pays")
    check(economy.item_value("kreide", mix) > economy.item_value("sauna", mix) > economy.item_value("zirkel", mix) == 0, "value in the district")
    check(economy.found_cost(0) == 0 and economy.found_cost(1) == 1000 and economy.found_cost(2) == 4000, "founding")
    check(economy.hearts_capacity(3) == 5 and economy.equipment_capacity(1) == 2 and economy.bar_capacity(2) == 3, "capacities")
    check(economy.wehrkraft([1], 0) == 1.0 and economy.wehrkraft([4, 4, 3], 8) == 1.9, "Wehrkraft")
    check(economy.forecast(1.0) == 0 and economy.forecast(1.95) == 2 and economy.forecast(2.4) == 3, "forecast")
    from datetime import date
    check(economy.season(date(2026, 12, 20)) == "prolog" and economy.season(date(2027, 6, 1)) == "jahr", "seasons")
    check(economy.season(date(2027, 11, 20)) == "ragnarok" and economy.season(date(2027, 12, 24)) == "julfrieden", "no creatures at Christmas")
    check(economy.growth(economy.YEAR_START) == 1.0 and economy.growth(date(2027, 11, 15)) == 1.8, "creatures grow")
    check(economy.wave_on(date(2027, 11, 23))["name"] == "Jörmungandr" and economy.wave_on(date(2027, 12, 6)) is None, "waves")
    check(sum(economy.WALHALL_COSTS) == 747000 and economy.walhall_next(8) is None, "Walhall")
    check(economy.category("ESN Designer Whey Vanille") == "shake" and economy.category("Skyr natur") == "quark", "categories")
    check(economy.category("Haferflocken zart") == "hafer" and economy.category("Hähnchenbrustfilet") == "fleisch", "categories 2")
    check(economy.category("Gemüsepfanne") == "teller", "fallback")
    whey = staple("Whey", 120, 24, sugar=2)
    oats = staple("Haferflocken", 280, 10, sugar=1, fiber=8)
    bar_ = staple("Protein Riegel", 200, 20, sugar=3)
    check(economy.product_fit("krieger", whey) == 1.0 and economy.product_fit("aeltere", oats) > 0.8, "fits")
    check(economy.bar_fit(mix, []) == 0.0 and economy.bar_fit(mix, [whey, oats, bar_]) > economy.bar_fit(mix, [oats]), "bar fit")
    old = staple("Whey", 120, 24, last=TODAY - timedelta(days=30))
    check(economy.bar_fit({"krieger": 1.0}, [staple("Skyr", 130, 9)], TODAY.isoformat()) > economy.bar_fit({"krieger": 1.0}, [old], TODAY.isoformat()) * 0.5, "fresh")


def _opened(db, gym, stage: int = 4):
    profile = founded(db, gym, stage)
    first = gyms.found(db, profile, "hafen", 0)
    snapshot = snap(db, gym)
    for exercise in (gym.bench, gym.squat, gym.pullup):
        gyms.place(db, gym.user.id, first.id, key_of(exercise), snapshot, now=moment(TODAY))
    db.commit()
    return profile, first


def _view(db, gym, profile, hours: float = 0.0, staples=None):
    at = moment(TODAY) + timedelta(hours=hours)
    snapshot = data_snapshot(db, gym, at)
    return gyms.view(db, profile, snapshot, staples or [], at), at


def data_snapshot(db, gym, at):
    from app.services.ragnarok import data

    return data.load_snapshot(db, gym.user.id, TODAY, moment=at)


def test_gold_deeds_equipment_extension_and_walhall():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    gym.history()
    gym.session(TODAY, bench=(55.0, 10), pullups=10)             # two bests today: a record day
    profile, first = _opened(db, gym)
    row = db.get(RagnarokGym, first.id)
    row.gold_collected_at = moment(TODAY)
    db.commit()

    shown, at = _view(db, gym, profile, hours=12)
    house = shown["gyms"][0]
    check(house["economy"]["guests_per_day"] > 0 and 0 < house["economy"]["stored"] < house["economy"]["capacity"], house["economy"])
    check(house["capacity"] == 3 and house["equipment_capacity"] == 2 and house["bar_capacity"] == 2, "capacities")
    check(shown["wallet"]["record_days"] == 1 and shown["year"]["walhall"] == 0 and shown["year"]["wehrkraft"] == 1.0, shown["year"])
    amount = gyms.collect(db, profile, first.id, shown, at)
    check(amount == house["economy"]["stored"] and profile.gold == amount, (amount, profile.gold))
    again, _ = _view(db, gym, profile, hours=12)
    check(again["gyms"][0]["economy"]["stored"] == 0, "collected")
    full, _ = _view(db, gym, profile, hours=12 + 200)
    check(full["gyms"][0]["economy"]["stored"] == full["gyms"][0]["economy"]["capacity"], "the store is full after two days")

    # equipment and extensions cost what they bring this gym in six weeks (prices by use)
    payback = economy.payback_days(TODAY)
    offers = again["gyms"][0]["offers"]
    chalk = offers.get("kreide")
    check(chalk and "zirkel" not in offers, sorted(offers))             # the harbour's workers like chalk, nobody waits for the circle
    check(abs(chalk["price"] - chalk["gain"] * payback) <= chalk["gain"] / 2 * payback / 10 + 10, chalk)
    profile.gold = chalk["price"] - 1
    for key, words in (("kreide", "Gold"), ("zirkel", "bringt")):
        try:
            gyms.buy(db, profile, first.id, key, again)
            raise AssertionError(key)
        except gyms.GymError as error:
            check(words in str(error), error)
    profile.gold = 100000
    before = again["gyms"][0]["economy"]["likes"]["arbeiter"]
    gyms.buy(db, profile, first.id, "kreide", again)
    check(profile.gold == 100000 - chalk["price"], profile.gold)
    after, _ = _view(db, gym, profile, hours=12)
    check(after["gyms"][0]["economy"]["likes"]["arbeiter"] > before and "kreide" not in after["gyms"][0]["offers"], "chalk draws workers")
    try:
        gyms.buy(db, profile, first.id, "kreide", after)
        raise AssertionError("twice")
    except gyms.GymError:
        pass
    second, third = list(after["gyms"][0]["offers"])[:2]
    gyms.buy(db, profile, first.id, second, after)
    try:
        gyms.buy(db, profile, first.id, third, after)
        raise AssertionError("no place left")
    except gyms.GymError as error:
        check("Ausbau" in str(error), error)

    # an extension costs gold only; deeds pay gold: the first time old Eisen is changed, then every new record day and trial
    after, _ = _view(db, gym, profile, hours=12)
    step = after["gyms"][0]["next_extension"]
    check(step["stage"] == 2 and step["gain"] > 0 and abs(step["gold"] - step["gain"] * payback) <= payback, step)
    profile.gold = step["gold"] - 1
    try:
        gyms.upgrade(db, profile, first.id, after, at)
        raise AssertionError("not enough gold")
    except gyms.GymError as error:
        check("Gold" in str(error), error)
    gold = profile.gold
    check(gyms.credit_deeds(db, profile, 1) == 100 and profile.gold == gold + 100, profile.gold)    # one old Eisen
    for stage in (2, 3):
        db.add(RagnarokTrial(user_id=gym.user.id, stage=stage, area="training", template="trainingstage", params={}, task="x",
                             starts_at=at, due_on=TODAY, status="bestanden"))
    db.commit()
    check(gyms.credit_deeds(db, profile, 2) == 60 + 2 * 400 and gyms.credit_deeds(db, profile, 2) == 0, "paid once")
    profile.gold = step["gold"]
    jobs = gyms.upgrade(db, profile, first.id, after, at)
    house = db.get(RagnarokGym, first.id)
    check(jobs == [("gym", first.id)] and house.extension == 2 and house.image_status == "pending" and profile.gold == 0, jobs)
    bigger, _ = _view(db, gym, profile, hours=12)
    check(bigger["gyms"][0]["capacity"] == 4 and bigger["gyms"][0]["equipment_capacity"] == 3 and bigger["year"]["wehrkraft"] == 1.04, bigger["year"])
    check(bigger["gyms"][0]["next_extension"]["gain"] > step["gain"], "every stage brings more than the one before")
    profile.gold = 20000
    check(gyms.build_walhall(db, profile) == 1 and profile.gold == 0, "the first stage of Walhall")
    try:
        gyms.build_walhall(db, profile)
        raise AssertionError("Walhall needs gold")
    except gyms.GymError as error:
        check("Gold" in str(error), error)

def test_extension_picture_grows_from_the_old_one():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    gym.history()
    profile, first = _opened(db, gym)
    house = db.get(RagnarokGym, first.id)
    house.image_key, house.image_status, house.extension = "ragnarok/x/gym-1-e1-1.webp", "pending", 2
    db.commit()
    seen = {}

    async def fake_generate(prompt, reference=None):
        seen["prompt"], seen["reference"] = prompt, reference
        return b"raw"

    import app.database as database
    originals = {name: getattr(images, name) for name in ("generate", "cutout", "store", "load")}
    original_session = database.SessionLocal
    stored = {"ragnarok/x/gym-1-e1-1.webp": b"old house"}
    try:
        images.generate, images.cutout = fake_generate, (lambda raw, side: b"new house")
        images.store, images.load = (lambda key, content: stored.__setitem__(key, content)), (lambda key: stored[key])
        database.SessionLocal = Session
        asyncio.run(images.run("gym", first.id))
        db.expire_all()
        house = db.get(RagnarokGym, first.id)
        check(seen["reference"] == b"old house" and "second wing" in seen["prompt"], seen)
        check(house.image_status == "ready" and "-e2-" in house.image_key and stored[house.image_key] == b"new house", house.image_key)
    finally:
        for name, value in originals.items():
            setattr(images, name, value)
        database.SessionLocal = original_session


def test_reviews():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    gym.history()
    profile, first = _opened(db, gym)
    shown, at = _view(db, gym, profile)
    house = db.get(RagnarokGym, first.id)
    check(not gyms.due_reviews(db, profile, shown, at), "not yet: opened just now")
    house.opened_at = at - timedelta(hours=11)
    db.commit()
    planned = gyms.due_reviews(db, profile, shown, at)
    check(len(planned) == 1 and 1 <= planned[0]["stars"] <= 5 and planned[0]["kind"] in economy.RESIDENT_LABEL, planned)
    check(planned[0]["facts"]["devices"] and "guest" in planned[0]["facts"], planned[0]["facts"])

    import app.database as database
    original_write, original_session = reviews.write, database.SessionLocal
    try:
        database.SessionLocal = Session

        async def silent(fact, guest, stars):
            return None

        reviews.write = silent
        asyncio.run(reviews.run(gym.user.id, planned[0]))
        db.expire_all()
        written = db.query(RagnarokReview).all()
        check(len(written) == 1 and written[0].model is None and written[0].text, "Python's own line")

        async def funny(fact, guest, stars):
            return "Die Kreide fehlt, aber der Latzug ist ein Gedicht."

        reviews.write = funny
        asyncio.run(reviews.run(gym.user.id, planned[0]))
        check(db.query(RagnarokReview).count() == 1, "not twice within ten hours")
        row = db.query(RagnarokReview).first()
        row.created_at = at - timedelta(hours=11)
        db.commit()
        asyncio.run(reviews.run(gym.user.id, planned[0]))
        check(db.query(RagnarokReview).count() == 2, "a second one later")
    finally:
        reviews.write, database.SessionLocal = original_write, original_session
    shown, at = _view(db, gym, profile)
    house = shown["gyms"][0]
    check(house["reviews_new"] == 2 and house["economy"]["stars"] is not None, house["economy"])
    gyms.mark_reviews_seen(db, gym.user.id, first.id, at + timedelta(minutes=1))
    db.commit()
    shown, _ = _view(db, gym, profile, hours=0.1)
    check(shown["gyms"][0]["reviews_new"] == 0, "seen")
    check(reviews.fallback("aeltere", 2, {"wishes": ["Zirkelring"], "devices": [{"name": "Latzug", "care": "aktiv"}]}).startswith("Nicht meins"), "fallback")


def test_bar_from_real_staples():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    gym.history()                                               # food on most days: Essen 0, 1, 2
    once = NutritionEntry(user_id=gym.user.id, date=TODAY, source="bls", source_id="ONCE", name="Sachertorte", unit="g", amount=120,
                          kcal=480, protein=6, carbs=60, fat=24, per_100={"kcal": 400})
    db.add(once)
    db.commit()
    found = bar.staples(db, gym.user.id, TODAY)
    names = {s.name for s in found}
    check(names == {"Essen 0", "Essen 1", "Essen 2"}, names)      # eaten once is no staple
    first = found[0]
    check(first.days >= 3 and first.portion == 200 and first.kcal > 0 and first.protein > 0, first)
    profile, house = _opened(db, gym)
    try:
        gyms.bar_place(db, gym.user.id, house.id, "bls:ONCE", found)
        raise AssertionError("not a staple")
    except gyms.GymError as error:
        check("3 Tage" in str(error), error)
    plain, _ = _view(db, gym, profile, staples=found)
    jobs = gyms.bar_place(db, gym.user.id, house.id, first.key, found)
    check(len(jobs) == 1 and jobs[0][0] == "product", jobs)     # the first time on a bar: a picture is drawn
    gyms.bar_place(db, gym.user.id, house.id, found[1].key, found)
    try:
        gyms.bar_place(db, gym.user.id, house.id, found[2].key, found)
        raise AssertionError("bar full")
    except gyms.GymError:
        pass
    served, _ = _view(db, gym, profile, staples=found)
    gym_view = served["gyms"][0]
    check(len(gym_view["bar"]) == 2 and gym_view["bar_fit"] > 0, gym_view["bar_fit"])
    check(gym_view["economy"]["gold_per_day"] > plain["gyms"][0]["economy"]["gold_per_day"], "a bar earns")
    check(served["recipes"][0]["on_bars"] == [house.id] and served["recipes"][0]["line"], served["recipes"][0])
    check(gym_view["bar"][0]["image"] is None and gym_view["bar"][0]["image_pending"], gym_view["bar"][0])
    check(served["recipes"][2]["image"] is None and not served["recipes"][2]["image_pending"], "not drawn before it is placed")
    gyms.bar_remove(db, gym.user.id, house.id, first.key)
    check(len(_view(db, gym, profile, staples=found)[0]["gyms"][0]["bar"]) == 1, "removed")
    check(gyms.bar_place(db, gym.user.id, house.id, first.key, found) == [], "the picture is kept, no second one")
    check(economy.category("Eiweißpulver Vanille") == "shake" and economy.category("Hühnereiweiß") == "ei", "ß is casefolded")


def test_api():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    import app.database as database
    from app.config import settings
    from app.database import get_db
    from app.dependencies import get_current_user
    from app.routes import ragnarok

    Session = setup_db()
    db = Session()
    settings.ragnarok_users = "robert"
    gym = Gym(db)
    gym.history()
    app = FastAPI()
    app.include_router(ragnarok.router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    prompts: list[str] = []

    async def fake_generate(prompt, reference=None):
        prompts.append(prompt)
        return b"raw"

    async def fake_describe(name, equipment):
        return None

    async def fake_food(name, brand):
        return f"a bowl of {name}"

    async def silent(fact, guest, stars):
        return None

    originals = {name: getattr(images, name) for name in ("describe", "describe_food", "generate", "cutout", "store", "load")}
    original_write, original_session = reviews.write, database.SessionLocal
    stored: dict[str, bytes] = {}
    try:
        images.describe, images.generate, images.cutout = fake_describe, fake_generate, (lambda raw, side: b"webp")
        from app.services.ragnarok import beasts

        async def fake_choose(used):
            return dict(beasts.FALLBACK[0])

        beasts.choose = fake_choose
        images.describe_food = fake_food
        images.store, images.load = (lambda key, content: stored.__setitem__(key, content)), (lambda key: stored[key])
        reviews.write = silent
        database.SessionLocal = Session
        app.dependency_overrides[get_db] = override_db
        app.dependency_overrides[get_current_user] = lambda: Session().get(User, gym.user.id)
        client = TestClient(app)
        client.get("/api/ragnarok")
        gym_id = client.post("/api/ragnarok/gyms", json={"district": "hafen", "plot": 0}).json()["id"]
        for exercise in (gym.bench, gym.squat, gym.pullup):
            client.post(f"/api/ragnarok/gyms/{gym_id}/hearts", json={"exercise_key": key_of(exercise)})
        state = client.get("/api/ragnarok").json()
        check(state["city"]["wallet"]["gold"] == 0 and len(state["city"]["catalogue"]) == 12, state["city"]["wallet"])
        check(len(state["city"]["recipes"]) == 3, [r["name"] for r in state["city"]["recipes"]])
        collected = client.post(f"/api/ragnarok/gyms/{gym_id}/collect")
        check(collected.status_code == 200 and "gold" in collected.json(), collected.text)
        check(client.post(f"/api/ragnarok/gyms/{gym_id}/equipment", json={"item": "sauna"}).status_code == 400, "too expensive")
        check(client.post(f"/api/ragnarok/gyms/{gym_id}/upgrade").status_code == 400, "not enough gold yet")
        check(client.post("/api/ragnarok/walhall").status_code == 400, "Walhall needs gold")
        key = state["city"]["recipes"][0]["key"]
        check(client.post(f"/api/ragnarok/gyms/{gym_id}/bar", json={"staple_key": key}).status_code == 200, "bar")
        check(any("gym bar" in p and "a bowl of" in p for p in prompts), prompts[-1:])
        product = next(r for r in client.get("/api/ragnarok").json()["city"]["recipes"] if r["key"] == key)
        check(product["image"] and not product["image_pending"], product)
        check(client.get(product["image"]).content == b"webp", "the picture is served")
        check(client.delete(f"/api/ragnarok/gyms/{gym_id}/bar", params={"staple_key": key}).status_code == 200, "bar remove")
        drawn = len(prompts)
        client.post(f"/api/ragnarok/gyms/{gym_id}/bar", json={"staple_key": key})
        check(len(prompts) == drawn, "placed again: no new picture")
        check(client.post(f"/api/ragnarok/gyms/{gym_id}/reviews-seen").status_code == 200, "seen")
    finally:
        for name, value in originals.items():
            setattr(images, name, value)
        reviews.write, database.SessionLocal = original_write, original_session
        settings.ragnarok_users = ""
    _ = service
