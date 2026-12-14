"""Text/photo tracking hands foods to the meal's list instead of tracking them, and leaves out foods below the kcal floor.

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
    async def parse_text(text, weigh_state="raw"):
        return [dict(item) for item in ITEMS]

    async def pick(item, candidates, ctx):
        return PICKS[item["name"]]

    originals = smart.parse_text, smart._collect_candidates, smart._pick
    smart.parse_text = parse_text
    smart._collect_candidates = lambda item, ctx: CANDIDATES[item["name"]]
    smart._pick = pick
    try:
        async def collect():
            return [event async for event in smart.smart_track_events("egal", None, smart.UserContext(min_kcal=min_kcal))]
        return asyncio.run(collect())
    finally:
        smart.parse_text, smart._collect_candidates, smart._pick = originals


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
