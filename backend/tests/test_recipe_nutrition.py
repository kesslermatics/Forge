"""Nutrition of a Crave recipe: weights, implausible foods, estimates, sums and the endpoint.

    cd backend && venv/bin/python tests/test_recipe_nutrition.py
"""
from __future__ import annotations

import asyncio
import os
import sys

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.config import settings  # noqa: E402
from app.services import food_catalog, food_smart_track as smart, recipe_nutrition as recipe  # noqa: E402


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def food(source_id, name, kcal, protein, carbs, fat, unit="g", **extras):
    return {"source": "bls", "source_id": source_id, "name": name, "brand": None, "unit": unit, "kcal": kcal, "protein": protein,
            "carbs": carbs, "fat": fat, "sugar": 0.0, "fiber": 0.0, "saturated": 0.0, "salt": 0.0, **extras}


FOODS = {
    "Hähnchenbrust roh": [food("h", "Hähnchenbrust roh", 110, 23, 0, 1.5)],
    "Gemüsebrühe zubereitet": [food("bp", "Gemüsebrühe Pulver", 250, 10, 30, 8), food("bf", "Gemüsebrühe", 5, 0.2, 0.6, 0.2, salt=0.9)],
    "Rapsöl": [food("o", "Rapsöl", 828, 0, 0, 92, unit="ml", saturated=7)],
    "Geheimpaste": [],
}
INGREDIENTS = [
    {"name": "Hähnchenbrust", "amount": 0.4, "unit": "kg"},
    {"name": "Gemüsebrühe", "amount": 500, "unit": "ml"},
    {"name": "Öl zum Frittieren", "amount": 1, "unit": "l"},
    {"name": "Geheimpaste", "amount": 2, "unit": "EL"},
    {"name": "Salz", "amount": 0, "unit": "Prise"},
    {"name": "Wasser", "amount": 1, "unit": "l"},
]


def item(line, name, grams, ml, share, *guess):
    return {"line": line, "name": name, "grams": grams, "ml": ml, "share": share,
            **dict(zip(("kcal_100", "protein_100", "carbs_100", "fat_100"), guess))}


ANSWER = [
    item(1, "Hähnchenbrust roh", 999, None, 1, 110, 23, 0, 2),  # the stated 0.4 kg win over the model's number
    item(2, "Gemüsebrühe zubereitet", 500, 500, 1, 5, 0, 1, 0),
    item(3, "Rapsöl", 920, 1000, 0.1, 880, 0, 0, 100),
    item(4, "Geheimpaste", 30, None, 1, 200, 5, 10, 15),
    item(5, "Salz", 1, None, 1, 0, 0, 0, 0),
    item(6, "Wasser", 1000, 1000, 1, 0, 0, 0, 0),
]


class Patched:
    """The model and the catalog, replaced for one calculation. ``answers``: one list of items per parse call."""

    def __init__(self, answers):
        self.answers, self.picked_from = list(answers), {}

    def __enter__(self):
        self.saved = (recipe._ask, smart._collect_candidates, smart._pick, food_catalog.get_food)

        async def ask(question, lines):
            return self.answers.pop(0)

        async def pick(wanted, candidates, ctx):
            self.picked_from[wanted["name"]] = [row["source_id"] for row in candidates]
            return 0, True

        recipe._ask = ask
        smart._pick = pick
        smart._collect_candidates = lambda wanted, ctx: FOODS[wanted["name"]]
        food_catalog.get_food = lambda source, source_id: next(row for rows in FOODS.values() for row in rows if row["source_id"] == source_id)
        return self

    def __exit__(self, *_):
        recipe._ask, smart._collect_candidates, smart._pick, food_catalog.get_food = self.saved


def test_calculation():
    with Patched([ANSWER]) as patched:
        result = asyncio.run(recipe.calculate("Testgericht", INGREDIENTS, ["Frittieren."]))
    chicken, broth, oil, paste, salt, water = result["items"]
    check(chicken["kcal"] == 440 and chicken["amount"] == 400, "0.4 kg of 110 kcal")
    check(patched.picked_from["Gemüsebrühe zubereitet"] == ["bf"], "stock powder never reaches the pick")
    check(broth["kcal"] == 25 and broth["salt"] == 4.5, "500 ml stock")
    check(oil["unit"] == "ml" and oil["amount"] == 100 and oil["kcal"] == 828, "a tenth of the frying oil, per ml")
    check(paste["source"] == "estimate" and paste["kcal"] == 60, "no food in the catalog: the estimate counts")
    check(salt["kcal"] == 0 and salt["salt"] == 1, "salt counts as salt")
    check(water["source"] == "none" and water["kcal"] == 0, "water")
    sums = result["totals"]
    check(sums["kcal"] == 1353, f"sum {sums['kcal']}")
    check(sums["salt"] == 5.5, "the estimate is under 5 % of the energy, so salt is given")


def test_unknown_values_and_missing_lines():
    entries = [{**{field: 10.0 for field in (*recipe.MACROS, *recipe.EXTRAS)}}, {**{field: 10.0 for field in recipe.MACROS}, **{field: None for field in recipe.EXTRAS}}]
    check(recipe.totals(entries)["sugar"] is None, "half of the energy has no sugar value")

    with Patched([ANSWER[:-1], ANSWER]):
        check(len(asyncio.run(recipe.calculate("x", INGREDIENTS, []))["items"]) == 6, "second attempt is complete")
    with Patched([ANSWER[:-1], ANSWER[:-1]]):
        try:
            asyncio.run(recipe.calculate("x", INGREDIENTS, []))
        except recipe.RecipeNutritionError:
            pass
        else:
            raise AssertionError("a missing ingredient must not be ignored")


def test_endpoint():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.routes import crave_inbox

    app = FastAPI()
    app.include_router(crave_inbox.router)
    client = TestClient(app)
    body = {"title": "Testgericht", "ingredients": INGREDIENTS, "steps": ["Frittieren."]}
    previous = settings.crave_shared_secret
    try:
        settings.crave_shared_secret = "geheim"
        check(client.post("/api/integrations/crave/nutrition", json=body).status_code == 401, "no secret")
        with Patched([ANSWER]):
            response = client.post("/api/integrations/crave/nutrition", json=body, headers={"X-Crave-Secret": "geheim"})
        check(response.status_code == 200 and response.json()["totals"]["kcal"] == 1353, response.text)
        with Patched([[], []]):
            check(client.post("/api/integrations/crave/nutrition", json=body, headers={"X-Crave-Secret": "geheim"}).status_code == 502, "parse failed")
    finally:
        settings.crave_shared_secret = previous


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("ok", name)
