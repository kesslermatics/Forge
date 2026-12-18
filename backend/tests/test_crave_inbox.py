"""Recipes from Crave: the shared secret, matching accounts by e-mail, the inbox and the Crave e-mail in the profile.

    cd backend && venv/bin/python tests/test_crave_inbox.py
"""
from __future__ import annotations

import os
import sys
import tempfile

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import User  # noqa: E402


def check(condition, message):
    if not condition:
        raise AssertionError(message)


RECIPE = {
    "title": "Spaghetti  Bolognese", "servings": 4, "portions": 1,
    "ingredients": [{"name": "Spaghetti", "amount": 400, "unit": "g"}, {"name": "Salz", "amount": None, "unit": "Prise"}],
}


def test_inbox_through_the_api():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies import get_current_user
    from app.routes import crave_inbox, user as user_routes

    folder = tempfile.mkdtemp(prefix="crave-")
    engine = create_engine(f"sqlite:///{folder}/crave.db")
    Base.metadata.create_all(engine, tables=[t for name, t in Base.metadata.tables.items() if name != "api_keys"])
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    db = Session()
    robert = User(username="Robert@Example.com", hashed_password="x", approved=True)
    matti = User(username="matti", hashed_password="x", approved=True)
    waiting = User(username="neu@example.com", hashed_password="x", approved=False)
    db.add_all([robert, matti, waiting])
    db.commit()
    current = {"user": robert}

    app = FastAPI()
    app.include_router(crave_inbox.router)
    app.include_router(user_routes.router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    # Like the real dependency: the user comes from the request's own session.
    from fastapi import Depends

    def override_user(session=Depends(get_db)):
        return session.get(User, current["user"].id)

    app.dependency_overrides[get_current_user] = override_user
    client = TestClient(app)
    secret = {"X-Crave-Secret": "geheim"}
    previous = settings.crave_shared_secret
    try:
        settings.crave_shared_secret = ""
        check(client.post("/api/integrations/crave/account", json={"email": "robert@example.com"}, headers=secret).status_code == 503, "off without a secret")
        settings.crave_shared_secret = "geheim"
        check(client.post("/api/integrations/crave/account", json={"email": "robert@example.com"}).status_code == 401, "no secret")
        check(client.post("/api/integrations/crave/account", json={"email": "robert@example.com"}, headers={"X-Crave-Secret": "falsch"}).status_code == 401, "wrong secret")

        exists = lambda email: client.post("/api/integrations/crave/account", json={"email": email}, headers=secret).json()["exists"]  # noqa: E731
        check(exists(" ROBERT@example.com "), "the username is the e-mail, any case")
        check(not exists("matti@example.com"), "matti has no e-mail yet")
        check(not exists("neu@example.com"), "a waiting account gets nothing")

        # Matti links his Crave e-mail in the profile.
        current["user"] = matti
        check(client.patch("/user/profile", json={"crave_email": "kein-mail"}).status_code == 422, "not an e-mail")
        check(client.patch("/user/profile", json={"crave_email": "robert@example.com"}).status_code == 409, "robert's username")
        linked = client.patch("/user/profile", json={"crave_email": " Matti@Example.com "})
        check(linked.status_code == 200 and linked.json()["crave_email"] == "matti@example.com", linked.text)
        check(client.get("/user/me").json()["crave_email"] == "matti@example.com", "shown in the profile")
        check(exists("matti@example.com"), "linked")

        created = client.post("/api/integrations/crave/inbox", json={**RECIPE, "email": "matti@example.com"}, headers=secret)
        check(created.status_code == 201, created.text)
        check(client.post("/api/integrations/crave/inbox", json={**RECIPE, "email": "fremd@example.com"}, headers=secret).status_code == 404, "unknown e-mail")
        check(client.post("/api/integrations/crave/inbox", json={**RECIPE, "email": "matti@example.com"}).status_code == 401, "inbox needs the secret")

        items = client.get("/api/nutrition/inbox").json()["items"]
        check(len(items) == 1 and items[0]["title"] == "Spaghetti Bolognese" and items[0]["servings"] == 4 and items[0]["portions"] == 1, items)
        check(items[0]["ingredients"][1] == {"name": "Salz", "amount": None, "unit": "Prise"}, items[0]["ingredients"])

        current["user"] = robert
        check(client.get("/api/nutrition/inbox").json()["items"] == [], "robert sees only his own")
        client.delete(f"/api/nutrition/inbox/{items[0]['id']}")
        current["user"] = matti
        check(len(client.get("/api/nutrition/inbox").json()["items"]) == 1, "nobody else can remove it")
        check(client.delete(f"/api/nutrition/inbox/{items[0]['id']}").status_code == 204, "removed")
        check(client.get("/api/nutrition/inbox").json()["items"] == [], "gone")

        for number in range(crave_inbox.MAX_WAITING + 3):
            client.post("/api/integrations/crave/inbox", json={**RECIPE, "title": f"Rezept {number}", "email": "matti@example.com"}, headers=secret)
        check(len(client.get("/api/nutrition/inbox").json()["items"]) == crave_inbox.MAX_WAITING, "only the newest wait")

        # What is still open today: without targets only what was eaten, then targets minus the tracked food.
        from datetime import date as date_type

        from app.models import NutritionEntry, NutritionGoal, NutritionMealSlot
        from app.services.nutrition_native import berlin_today

        remaining = lambda email: client.post("/api/integrations/crave/remaining", json={"email": email}, headers=secret)  # noqa: E731
        check(remaining("fremd@example.com").status_code == 404, "unknown e-mail")
        check(client.post("/api/integrations/crave/remaining", json={"email": "matti@example.com"}).status_code == 401, "needs the secret")
        empty = remaining("matti@example.com").json()
        check(empty["goals"] is None and empty["remaining"] is None and empty["eaten"]["kcal"] == 0, empty)
        breakfast = NutritionMealSlot(user_id=matti.id, name="Frühstück", position=0)
        dinner = NutritionMealSlot(user_id=matti.id, name="Abendessen", position=1)
        db.add_all([breakfast, dinner, NutritionGoal(user_id=matti.id, valid_from=date_type(2020, 1, 1), kcal=2500, protein=180, carbs=250, fat=80)])
        db.flush()
        db.add(NutritionEntry(user_id=matti.id, slot_id=breakfast.id, date=berlin_today(), source="bls", source_id="x", name="Haferflocken",
                              amount=100, per_100={}, kcal=370, protein=13.4, carbs=58.7, fat=7))
        db.commit()
        today = remaining("matti@example.com").json()
        check(today["remaining"] == {"kcal": 2130, "protein": 167, "carbs": 191, "fat": 73}, today)
        check(today["meals"] == [{"name": "Frühstück", "tracked": True}, {"name": "Abendessen", "tracked": False}], today["meals"])

        cleared = client.patch("/user/profile", json={"crave_email": ""}).json()
        check(cleared["crave_email"] is None and not exists("matti@example.com"), cleared)
    finally:
        settings.crave_shared_secret = previous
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
