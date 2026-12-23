"""The quick add on Home: a whole day in one sentence, each food with its meal, written in one go.

    cd backend && venv/bin/python tests/test_quick_add.py
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
import uuid

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.database import Base, get_db  # noqa: E402
from app.dependencies import get_current_user  # noqa: E402
from app.models import NutritionEntry, NutritionMealSlot, User  # noqa: E402
from app.routes import nutrition_tracking  # noqa: E402
from app.services import food_catalog, food_smart_track as smart  # noqa: E402

DAY = "2026-12-23"
CATALOG = {"oats": ("Haferflocken", 370.0, 13.5), "quark": ("Magerquark", 67.0, 12.0)}


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def world():
    engine = create_engine(f"sqlite:///{tempfile.mkdtemp(prefix='quick-')}/quick.db")
    Base.metadata.create_all(engine, tables=[t for name, t in Base.metadata.tables.items() if name != "api_keys"])
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    db = Session()
    ada, ben = User(username="ada", hashed_password="x", first_name="Ada"), User(username="ben", hashed_password="x", first_name="Ben")
    db.add_all([ada, ben])
    db.commit()
    slots = {}
    for owner, name, position in ((ada, "Frühstück", 0), (ada, "Mittagessen", 1), (ada, 'Nach dem "Pump"', 2), (ben, "Lunch", 0)):
        slot = NutritionMealSlot(user_id=owner.id, name=name, position=position)
        db.add(slot)
        db.commit()
        slots[name] = str(slot.id)

    app = FastAPI()
    app.include_router(nutrition_tracking.router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    who = {"id": ada.id}
    app.dependency_overrides[get_current_user] = lambda: Session().get(User, who["id"])

    def get_food(source, source_id):
        if source_id not in CATALOG:
            return None
        name, kcal, protein = CATALOG[source_id]
        return {"source": source, "source_id": source_id, "name": name, "brand": None, "unit": "g", "kcal": kcal, "protein": protein, "carbs": 4.0, "fat": 0.3}

    food_catalog.get_food = get_food
    return TestClient(app), Session, slots, who, ben.id


def item(slot_id, source_id="oats", amount=50.0, day=DAY, entry_id=None, **extra):
    return {"id": entry_id or str(uuid.uuid4()), "date": day, "slot_id": slot_id, "source": "bls", "source_id": source_id, "amount": amount, **extra}


def entries(Session):
    with Session() as db:
        return [(row.name, row.amount, round(row.kcal), str(row.slot_id) if row.slot_id else None, row.date.isoformat())
                for row in db.query(NutritionEntry).order_by(NutritionEntry.logged_at).all()]


def test_written_in_one_go_and_only_once():
    client, Session, slots, _, _ = world()
    doner = {"name": "Döner Kebab", "brand": None, "unit": "g", "kcal": 215, "protein": 11, "carbs": 20, "fat": 10, "sugar": None, "fiber": None, "saturated": None, "salt": None}
    batch = {"items": [item(slots["Frühstück"]), item(slots["Mittagessen"], "doner-kebab", 350, source="estimate", food=doner), item(None, "quark", 250, day="2026-12-22")]}
    expected = [("Haferflocken", 50.0, 185, slots["Frühstück"], DAY), ("Döner Kebab", 350.0, 752, slots["Mittagessen"], DAY), ("Magerquark", 250.0, 168, None, "2026-12-22")]
    answer = client.post("/api/nutrition/entries/batch", json=batch)
    check(answer.status_code == 200 and [row["name"] for row in answer.json()["items"]] == [row[0] for row in expected], answer.text)
    check([row["id"] for row in answer.json()["items"]] == [row["id"] for row in batch["items"]], "the app's own ids")
    check(entries(Session) == expected, entries(Session))
    # The answer got lost and the app sends it again.
    check(client.post("/api/nutrition/entries/batch", json=batch).status_code == 200 and entries(Session) == expected, "not twice")


def test_corrections_and_undo():
    client, Session, slots, _, _ = world()
    oats, quark = item(slots["Frühstück"]), item(slots["Frühstück"], "quark", 250)
    client.post("/api/nutrition/entries/batch", json={"items": [oats, quark]})
    # The catalog changes its values meanwhile: another amount or meal keeps the ones it was tracked with.
    before, CATALOG["oats"] = CATALOG["oats"], ("Haferflocken", 999.0, 13.5)
    try:
        client.post("/api/nutrition/entries/batch", json={"items": [{**oats, "amount": 100, "slot_id": slots["Mittagessen"]}]})
    finally:
        CATALOG["oats"] = before
    check(entries(Session)[0] == ("Haferflocken", 100.0, 370, slots["Mittagessen"], DAY), entries(Session))
    client.post("/api/nutrition/entries/batch", json={"items": [{**oats, "source_id": "quark"}], "remove": [quark["id"]]})
    check(entries(Session) == [("Magerquark", 50.0, 34, slots["Frühstück"], DAY)], entries(Session))
    for _ in range(2):  # undoing twice is no error
        check(client.post("/api/nutrition/entries/batch", json={"remove": [oats["id"], quark["id"]]}).status_code == 200, "undo")
    check(entries(Session) == [], "all gone")


def test_all_or_nothing_and_only_the_own_diary():
    client, Session, slots, who, ben = world()
    good = item(slots["Frühstück"])
    for wrong in (item(slots["Frühstück"], "unknown"), item(slots["Lunch"]), item(str(uuid.uuid4()))):
        check(client.post("/api/nutrition/entries/batch", json={"items": [good, wrong]}).status_code == 404, wrong)
        check(entries(Session) == [], "nothing half done")
    client.post("/api/nutrition/entries/batch", json={"items": [good]})
    who["id"] = ben
    check(client.post("/api/nutrition/entries/batch", json={"items": [{**good, "slot_id": None, "amount": 1}]}).status_code == 404, "somebody else's entry")
    check(client.post("/api/nutrition/entries/batch", json={"remove": [good["id"]]}).status_code == 404, "not to be deleted either")
    check(entries(Session) == [("Haferflocken", 50.0, 185, slots["Frühstück"], DAY)], entries(Session))


def test_the_text_decides_the_meal():
    client, _, slots, _, _ = world()
    prompts = []
    said = [{"name": "Haferflocken", "amount": 50, "unit": "g", "meal": 1, "yesterday": False}, {"name": "Shake", "amount": 300, "unit": "ml", "meal": 3, "yesterday": True},
            {"name": "Banane", "amount": 120, "unit": "g", "meal": None}, {"name": "Apfel", "amount": 150, "unit": "g", "meal": 9, "yesterday": "nein"}, {"name": "Keks", "amount": 20, "unit": "g", "meal": True}]

    async def complete(system, user, max_tokens, model=None, effort=None):
        prompts.append(system)
        return {"items": [dict(row) for row in said]}

    async def match(items, ctx, text, photo=False):
        return [{"candidates": [], "choice": None, "sure": True} for _ in items]

    originals = smart._complete, smart.match, food_catalog.get_summaries
    smart._complete, smart.match, food_catalog.get_summaries = complete, match, lambda keys, history: []
    try:
        def parsed(body):
            text = client.post("/api/nutrition/smart-track", json={"text": "egal", **body}).text
            return json.loads(text.split("\n\n")[0].removeprefix("data: "))["items"]

        items = parsed({"meals": True})
        check([row["slot_id"] for row in items] == [slots["Frühstück"], slots['Nach dem "Pump"'], None, None, None], items)
        check([row["yesterday"] for row in items] == [False, True, False, False, False], items)
        check('3 = "Nach dem \\"Pump\\""' in prompts[0] and "Lunch" not in prompts[0] and '"meal":number|null' in prompts[0], prompts[0])
        # On a meal page nobody asks.
        check("slot_id" not in parsed({})[0] and prompts[1] == smart._fill(smart.PARSE_PROMPT, "raw"), prompts[1])
    finally:
        smart._complete, smart.match, food_catalog.get_summaries = originals
    check(asyncio.run(_no_meals()) == [{"slot_id": None, "yesterday": True}], "somebody without meals")


async def _no_meals():
    original = smart._complete

    async def complete(system, user, max_tokens, model=None, effort=None):
        check('"meal"' not in system and '"yesterday":boolean' in system, system)
        return {"items": [{"name": "Keks", "amount": 20, "unit": "g", "meal": 1, "yesterday": True}]}

    smart._complete = complete
    try:
        return [{key: row[key] for key in ("slot_id", "yesterday")} for row in await smart.parse_text("egal", "raw", [])]
    finally:
        smart._complete = original


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_") and callable(test):
            test()
            print(f"ok {name}")
