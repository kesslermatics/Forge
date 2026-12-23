"""Text/photo tracking hands foods to the meal's list instead of tracking them, falls back to the model's own estimate
when no catalog food fits, and leaves out foods below the kcal floor.

    cd backend && venv/bin/python tests/test_smart_track.py
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.database import Base  # noqa: E402
from app.models import NutritionEntry, User  # noqa: E402
from app.services import food_smart_track as smart  # noqa: E402


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def row(source_id: str, name: str, kcal: float) -> dict:
    return {"source": "bls", "source_id": source_id, "name": name, "brand": None, "unit": "g",
            "kcal": kcal, "protein": 1.0, "carbs": 1.0, "fat": 1.0, "serving_g": None, "package_g": None}


ITEMS = [
    {"name": "Hähnchenbrust", "brand": None, "amount": 200.0, "unit": "g", "estimated": False, "portion": None, "count": None},
    {"name": "Salz", "brand": None, "amount": 2.0, "unit": "g", "estimated": False, "portion": None, "count": None},
    {"name": "Sahne", "brand": None, "amount": 30.0, "unit": "g", "estimated": False, "portion": None, "count": None},
    {"name": "Muskat", "brand": None, "amount": 1.0, "unit": "g", "estimated": True, "portion": None, "count": None},
    {"name": "Ras el Hanout", "brand": None, "amount": 3.0, "unit": "g", "estimated": False, "portion": None, "count": None},
    {"name": "Pfeffer", "brand": None, "amount": 1.0, "unit": "g", "estimated": False, "portion": None, "count": None},
]
CANDIDATES = {
    "Hähnchenbrust": [row("h1", "Hähnchenbrust roh", 110.0)],
    "Salz": [row("s1", "Speisesalz", 0.0)],
    "Sahne": [row("c1", "Schlagsahne 30 %", 290.0), row("c2", "Kochsahne 15 %", 160.0)],
    "Muskat": [row("m1", "Muskatnuss gemahlen", 525.0), row("m2", "Muskatblüte", 475.0)],
    "Ras el Hanout": [],
    # Unclear, and the candidates differ: one of them would be above the floor.
    "Pfeffer": [row("p1", "Pfeffer schwarz", 300.0), row("p2", "Paprika rot", 2000.0)],
}
PICKS = {"Hähnchenbrust": (0, True), "Salz": (0, True), "Sahne": (0, False), "Muskat": (None, False), "Pfeffer": (None, False)}


def run_events(min_kcal: float) -> list[dict]:
    async def parse_text(text, weigh_state="raw", meals=None):
        return [dict(item) for item in ITEMS]

    async def match(items, ctx, said, photo=False):
        return [{"candidates": CANDIDATES[item["name"]], "choice": PICKS.get(item["name"], (None, True))[0],
                 "sure": PICKS.get(item["name"], (None, True))[1]} for item in items]

    originals = smart.parse_text, smart.match
    smart.parse_text, smart.match = parse_text, match
    try:
        async def collect():
            return [event async for event in smart.smart_track_events("egal", None, smart.UserContext(min_kcal=min_kcal))]
        return asyncio.run(collect())
    finally:
        smart.parse_text, smart.match = originals


LASAGNE = {"name": "Lasagne", "brand": None, "amount": 350.0, "unit": "g", "estimated": False, "portion": None, "count": None, "kind": "gericht",
           "per_100": {"kcal": 160.0, "protein": 8.0, "carbs": 13.0, "fat": 8.0, "sugar": 3.0, "fiber": 1.2, "saturated": 3.9, "salt": 0.8}}
LASAGNE_SHEETS = row("dry", "Lasagneblätter", 355.0)
LASAGNE_COOKED = row("done", "Lasagne al forno", 197.0)


def run_match(items, find, pick=None, ctx=None, meanings=None, text="350 g Lasagne", image=None) -> list[dict]:
    """The events for ``items`` with a fake catalog and pick; the matching in between is the real one."""
    async def parse_text(text, weigh_state="raw", meals=None):
        return [dict(item) for item in items]

    async def parse_image(image, context=None, weigh_state="raw"):
        return [dict(item) for item in items]

    async def complete(system, user, max_tokens, model=None, effort=None):
        return pick(user)

    originals = (smart.parse_text, smart.parse_image, smart.food_catalog.search, smart.food_catalog.search_generic,
                 smart.food_catalog.similarities, smart.food_catalog._vocabulary, smart._complete)
    smart.parse_text, smart.parse_image, smart._complete = parse_text, parse_image, complete
    smart.food_catalog.similarities = lambda query, keys: {key: cos for key, cos in (meanings or {}).items() if key in keys}
    smart.food_catalog._vocabulary = lambda: frozenset()
    smart.food_catalog.search_generic = lambda query, limit=12: find(query)
    smart.food_catalog.search = lambda query, limit=20, history=None: find(query)
    try:
        async def collect():
            return [event async for event in smart.smart_track_events(text, image, ctx or smart.UserContext())]
        return [event for event in asyncio.run(collect()) if event["type"] == "item"]
    finally:
        (smart.parse_text, smart.parse_image, smart.food_catalog.search, smart.food_catalog.search_generic,
         smart.food_catalog.similarities, smart.food_catalog._vocabulary, smart._complete) = originals


def test_estimate_counts_when_no_food_fits():
    def no_pick(user):
        raise AssertionError("nothing plausible is left, so there is nothing to ask")
    item = run_match([LASAGNE], lambda query: [LASAGNE_SHEETS], no_pick)[0]
    check(item["status"] == "estimate" and item["kcal"] == 560.0 and item["amount"] == 350.0, item)
    option = item["alternatives"][0]
    check((option["source"], option["source_id"], option["fiber"]) == ("estimate", "lasagne", 1.2), option)
    check(len(item["alternatives"]) == 1, "dry pasta sheets are not even offered")

    # The model looks at a plausible food and says it is something else.
    item = run_match([LASAGNE], lambda query: [LASAGNE_COOKED], lambda user: {"picks": [[0, None, True]]})[0]
    check(item["status"] == "estimate" and [o["source"] for o in item["alternatives"]] == ["estimate", "bls"], item)


def test_fitting_food_wins_and_estimate_stays_available():
    item = run_match([LASAGNE], lambda query: [LASAGNE_SHEETS, LASAGNE_COOKED], lambda user: {"picks": [[0, 0, True]]})[0]
    check(item["status"] == "found" and item["alternatives"][0]["source_id"] == "done", item)
    check(item["alternatives"][1]["source"] == "estimate", "one tap back to the estimate")
    check(run_match([LASAGNE], lambda query: [LASAGNE_COOKED], lambda user: {"picks": [[0, 0, False]]})[0]["status"] == "unsure", "flagged")


def tracked(source_id: str, name: str, brand: str, macros: tuple[float, float, float, float], count: int) -> dict:
    return {"source": "off", "source_id": source_id, "name": name, "brand": brand, "unit": "g", **dict(zip(smart.MACROS, macros)),
            "serving_g": 30.0, "package_g": None, "tracked_count": count}


POWDER = {"name": "Proteinpulver", "brand": None, "amount": 30.0, "unit": "g", "estimated": False, "portion": None, "count": None, "kind": "produkt",
          "per_100": {"kcal": 380.0, "protein": 75.0, "carbs": 8.0, "fat": 6.0}}
APPLE = {"name": "Apfel", "brand": None, "amount": 150.0, "unit": "g", "estimated": True, "portion": None, "count": None, "kind": "zutat",
         "per_100": {"kcal": 54.0, "protein": 0.3, "carbs": 12.0, "fat": 0.2}}
WHEY = tracked("whey", "Designer Whey Choco", "ESN", (386.0, 76.0, 5.9, 5.8), 34)
HABITS = [WHEY, tracked("skyr", "Skyr", "Arla", (60.0, 10.0, 4.0, 0.0), 20), tracked("bread", "Eiweißbrot", "Alnatura", (248.0, 20.0, 14.0, 10.0), 11),
          tracked("pear", "Birne", "Rewe", (55.0, 0.4, 12.4, 0.3), 5)]


def habits() -> smart.UserContext:
    keys = {(row["source"], row["source_id"]): row["tracked_count"] for row in HABITS}
    return smart.UserContext(history=keys, recency={key: 1 for key in keys}, habits=HABITS)


def test_general_word_finds_the_usual_product():
    """"Proteinpulver" is the user's whey, though no word of its name says so."""
    asked = []

    def pick(user):
        asked.append(user)
        return {"picks": [[0, 0, True]]}
    # By meaning protein bread is closer to the word than the whey; the values tell them apart.
    meanings = {("off", "bread"): 0.61, ("off", "skyr"): 0.53, ("off", "whey"): 0.51}
    item = run_match([POWDER], lambda query: [], pick, habits(), meanings)[0]
    check("Designer Whey Choco" in asked[0] and "schon_getrackt" in asked[0], asked[0])
    check("Eiweißbrot" not in asked[0] and "Skyr" not in asked[0], "only what has the values of a protein powder")
    check((item["status"], item["alternatives"][0]["source_id"], item["kcal"]) == ("found", "whey", 115.8), item)
    check([option["source"] for option in item["alternatives"]] == ["off", "estimate"], "the estimate stays one tap away")


def test_kin_is_no_choice_for_the_user():
    """A pear has the values of an apple. The model may look at it, the list must not offer it."""
    asked = []

    def pick(user):
        asked.append(user)
        return {"picks": [[0, None, True]]}
    item = run_match([APPLE], lambda query: [], pick, habits())[0]
    check("Birne" in asked[0], "asked about it")
    check(item["status"] == "estimate" and [option["name"] for option in item["alternatives"]] == ["Apfel"], item)


def test_another_brand_is_not_the_usual_product():
    def no_pick(user):
        raise AssertionError("the ESN whey is no candidate for MyProtein")
    item = run_match([{**POWDER, "brand": "MyProtein"}], lambda query: [], no_pick, habits())[0]
    check(item["status"] == "estimate", item)
    item = run_match([{**POWDER, "brand": "ESN"}], lambda query: [], lambda user: {"picks": [[0, 0, True]]}, habits())[0]
    check(item["alternatives"][0]["source_id"] == "whey", item)


def test_usual_product_on_a_photo_only_when_the_user_names_it():
    def no_pick(user):
        raise AssertionError("the name comes from the model, not from the user")
    check(run_match([POWDER], lambda query: [], no_pick, habits(), text=None, image="data:")[0]["status"] == "estimate", "seen")
    item = run_match([POWDER], lambda query: [], lambda user: {"picks": [[0, 0, True]]}, habits(), text="mit 30 g Proteinpulver", image="data:")[0]
    check(item["alternatives"][0]["source_id"] == "whey", item)


def test_photo_trusts_what_it_sees():
    potatoes = {**LASAGNE, "name": "Bratkartoffeln", "per_100": {"kcal": 130.0, "protein": 2.5, "carbs": 18.0, "fat": 5.0}}
    fat, lean = row("fat", "Bratkartoffeln", 200.0), row("lean", "Kartoffeln gebraten", 115.0)
    check(smart._fits(fat, potatoes, branded=False) and not smart._fits(fat, potatoes, branded=False, photo=True), "a table value has to agree")
    check(smart._fits(lean, potatoes, branded=False, photo=True), "and may then be used")
    check(smart._fits(fat, potatoes, branded=True, photo=True), "a label or a habit of the user keeps its room")


def test_catalog_or_pick_down_still_gives_a_list():
    def broken(*args):
        raise RuntimeError("down")
    check(run_match([LASAGNE], broken, broken)[0]["status"] == "estimate", "no catalog")
    check(run_match([LASAGNE], lambda query: [LASAGNE_COOKED], broken)[0]["status"] == "estimate", "no pick")
    check(run_match([LASAGNE], lambda query: [LASAGNE_COOKED], lambda user: {"picks": [[0, 7, True], "x", [True, 0]]})[0]["status"] == "estimate", "nonsense")


def test_unreadable_answer_is_asked_again():
    from types import SimpleNamespace as Fake

    def run(answers):
        async def create(**kwargs):
            return Fake(choices=[Fake(message=Fake(content=answers.pop(0)))])
        original = smart._client
        smart._client = lambda: Fake(chat=Fake(completions=Fake(create=create)))
        try:
            return asyncio.run(smart._complete("s", "u", 10))
        finally:
            smart._client = original
    check(run(['{"items":[{"name":"Croissant"}', '{"items":[]}']) == {"items": []}, "the second answer counts")
    check(run(['{"items":[]}', "never asked"]) == {"items": []}, "a good answer needs no second call")
    try:
        run(["nope", "nope"])
    except ValueError:
        return
    raise AssertionError("two broken answers are an error")


def test_impossible_estimates_are_dropped():
    check(smart._clean_estimate([160, 8, 13, 8, 3, 1.2, 3.9, 0.8])["salt"] == 0.8, "all eight values")
    check(smart._clean_estimate([160, 8, 13, 8, "?", None])  == {"kcal": 160.0, "protein": 8.0, "carbs": 13.0, "fat": 8.0}, "extras are optional")
    for wrong in (None, [160, 8, 13], [1200, 8, 13, 8], [160, 60, 60, 8], [160, None, 13, 8], [True, 8, 13, 8]):
        check(smart._clean_estimate(wrong) is None, wrong)
    check(smart.estimate_id("Käsespätzle, süß!") == "kasespatzle-suss", smart.estimate_id("Käsespätzle, süß!"))
    check(len(smart.estimate_id("x" * 200)) == 64 and smart.estimate_id("寿司") == "eintrag", "fits the column")


def test_statuses_and_kcal_floor():
    events = run_events(min_kcal=10)
    check([event["type"] for event in events] == ["parsed"] + ["item"] * len(ITEMS) + ["done"], [event["type"] for event in events])
    check(events[0]["min_kcal"] == 10, events[0])
    items = {ITEMS[event["index"]]["name"]: event for event in events if event["type"] == "item"}
    check("entry" not in items["Hähnchenbrust"], "nothing is tracked any more")
    check(items["Hähnchenbrust"]["status"] == "found" and not items["Hähnchenbrust"]["skipped"], items["Hähnchenbrust"])
    check(items["Hähnchenbrust"]["kcal"] == 220.0 and items["Hähnchenbrust"]["amount"] == 200.0, items["Hähnchenbrust"])
    check(items["Salz"]["status"] == "found" and items["Salz"]["skipped"] and items["Salz"]["kcal"] == 0.0, items["Salz"])
    check(items["Sahne"]["status"] == "unsure" and not items["Sahne"]["skipped"], items["Sahne"])
    check([option["source_id"] for option in items["Sahne"]["alternatives"]] == ["c1", "c2"], "the pick comes first")
    # 1 g nutmeg is ~5 kcal with either candidate: left out although there is no pick.
    check(items["Muskat"]["status"] == "open" and items["Muskat"]["skipped"], items["Muskat"])
    check(items["Ras el Hanout"]["status"] == "not_found" and not items["Ras el Hanout"]["skipped"], items["Ras el Hanout"])
    check(items["Pfeffer"]["status"] == "open" and not items["Pfeffer"]["skipped"], "a candidate above the floor keeps it")


def test_floor_off_keeps_everything():
    events = run_events(min_kcal=0)
    check(not any(event.get("skipped") for event in events if event["type"] == "item"), "0 keeps everything")
    check(events[0]["min_kcal"] == 0, events[0])


def test_is_minor_edges():
    tiny = {"kcal": 400.0, "amount": 2.0}
    check(smart.is_minor("found", [tiny], 10), "8 kcal < 10")
    check(not smart.is_minor("found", [{"kcal": 500.0, "amount": 2.0}], 10), "exactly 10 kcal stays")
    check(not smart.is_minor("found", [{"kcal": None, "amount": 2.0}], 10), "unknown kcal stays")
    check(not smart.is_minor("not_found", [], 10) and not smart.is_minor("error", [tiny], 10), "nothing to leave out")
    check(smart.is_minor("unsure", [tiny, {"kcal": 900.0, "amount": 100.0}], 10), "a pick counts by itself")


def test_settings_and_stream_through_the_api():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies import get_current_user
    from app.routes import nutrition_tracking

    folder = tempfile.mkdtemp(prefix="smart-")
    engine = create_engine(f"sqlite:///{folder}/smart.db")
    Base.metadata.create_all(engine, tables=[t for name, t in Base.metadata.tables.items() if name != "api_keys"])
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    db = Session()
    user = User(username="a", hashed_password="x", first_name="Ada")
    db.add(user)
    db.commit()

    app = FastAPI()
    app.include_router(nutrition_tracking.router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: Session().get(User, user.id)
    client = TestClient(app)

    check(client.get("/api/nutrition/smart-track/settings").json() == {"weigh_state": "raw", "min_kcal": 0}, "defaults")
    saved = client.put("/api/nutrition/smart-track/settings", json={"weigh_state": "cooked", "min_kcal": 10}).json()
    check(saved == {"weigh_state": "cooked", "min_kcal": 10}, saved)
    check(client.put("/api/nutrition/smart-track/settings", json={"weigh_state": "raw", "min_kcal": 500}).status_code == 422, "capped")
    check(client.put("/api/nutrition/smart-track/settings", json={"weigh_state": "raw", "min_kcal": -1}).status_code == 422, "not negative")
    # An older app without the field keeps the stored floor.
    older = client.put("/api/nutrition/smart-track/settings", json={"weigh_state": "raw"}).json()
    check(older == {"weigh_state": "raw", "min_kcal": 10}, older)

    seen = {}

    async def fake_events(text, image, ctx):
        seen["min_kcal"] = ctx.min_kcal
        yield {"type": "parsed", "items": [], "min_kcal": ctx.min_kcal}
        yield {"type": "done"}

    original = smart.smart_track_events
    smart.smart_track_events = fake_events
    try:
        client.put("/api/nutrition/smart-track/settings", json={"weigh_state": "raw", "min_kcal": 15})
        response = client.post("/api/nutrition/smart-track", json={"text": "1 Prise Salz"})
    finally:
        smart.smart_track_events = original
    check(response.status_code == 200, response.text)
    events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
    check([event["type"] for event in events] == ["parsed", "done"], events)
    check(seen["min_kcal"] == 15.0, seen)
    check(Session().query(NutritionEntry).count() == 0, "the stream stores nothing")

    # An estimate brings its values along, as no catalog knows it ...
    url, today = "/api/nutrition/entries", "2026-12-23"
    values = {"name": "Lasagne", "brand": None, "unit": "g", "kcal": 160, "protein": 8, "carbs": 13, "fat": 8, "fiber": 1.2}
    entry = {"date": today, "source": "estimate", "source_id": "lasagne", "amount": 350}
    check(client.post(url, json=entry).status_code == 404, "unknown without values")
    created = client.post(url, json={**entry, "food": values})
    check(created.status_code == 201 and created.json()["kcal"] == 560.0 and created.json()["fiber"] == 4.2, created.text)
    check(client.post(url, json={**entry, "food": {**values, "kcal": 5000}}).status_code == 422, "impossible values")
    oil = {**entry, "source_id": "oel", "amount": 10, "food": {**values, "name": "Öl", "kcal": 920, "protein": 0, "carbs": 0, "fat": 100}}
    check(client.post(url, json=oil).status_code == 201, "whatever the pipeline accepts can be tracked")
    # ... and afterwards is a food like any other: open it, rename it, track it again from the recent list.
    detail = client.get("/api/nutrition/foods/estimate/lasagne").json()
    check((detail["kcal"], detail["default_amount"], detail["trackable"]) == (160.0, 350.0, True), detail)
    check(client.put("/api/nutrition/foods/estimate/lasagne", json={"name": "Omas Lasagne", "brand": None}).json()["name"] == "Omas Lasagne", "renamed")
    again = client.post(url, json={**entry, "amount": 100}).json()
    check((again["name"], again["kcal"]) == ("Omas Lasagne", 160.0), again)
    check(client.post(url, json={**entry, "food": values}).json()["name"] == "Omas Lasagne", "the user's name wins over a new estimate")
    db.close()


if __name__ == "__main__":
    failures = 0
    for name, fn in [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]:
        try:
            fn()
            print(f"ok    {name}")
        except Exception as error:  # noqa: BLE001
            import traceback
            traceback.print_exc()
            failures += 1
            print(f"FAIL  {name}: {error!r}")
    sys.exit(1 if failures else 0)
