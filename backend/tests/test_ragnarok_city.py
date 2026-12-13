"""Ragnarök Phase 2 on SQLite: places and neighbourhoods by title, founding, Herzstücke (Grundstein, capacity, moving,
opening with the third), the profile, the level (days with a new best since the founding), care (aktiv, ruhend,
staubig, held again), the picture jobs with a stubbed model and storage, signed links and the API.

    cd backend && venv/bin/python -m pytest tests/test_ragnarok_city.py
"""
from __future__ import annotations

import asyncio
import os
import sys
from datetime import datetime, timedelta, timezone

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_ragnarok import TODAY, Gym, check, moment, setup_db  # noqa: E402

from app.config import settings  # noqa: E402
from app.models import ForgeExercise, RagnarokGym, RagnarokHeart, RagnarokProfile, User  # noqa: E402
from app.services.ragnarok import city, data, gyms, images, service  # noqa: E402


def founded(db, gym: Gym, stage: int = 1) -> RagnarokProfile:
    profile = RagnarokProfile(user_id=gym.user.id, started_on=TODAY, stage=stage, seen_booking_id=0, seen_stage=stage, welcomed=True)
    db.add(profile)
    db.commit()
    return profile


def snap(db, gym: Gym, day=TODAY, hour=21):
    return data.load_snapshot(db, gym.user.id, TODAY, moment=moment(day, hour))


def key_of(exercise: ForgeExercise) -> str:
    return str(exercise.id)


def test_places_and_neighbourhoods_follow_the_titles():
    check(city.gym_places(1) == 1 and city.gym_places(4) == 2 and city.gym_places(7) == 3 and city.gym_places(10) == 3, "places")
    check(city.gym_places(13) == 4 and city.gym_places(24) == 7, "later places")
    check(city.open_districts(1) == ["markt", "hafen"] and len(city.open_districts(4)) == 3 and len(city.open_districts(13)) == 6, "open")
    check(city.next_place_title(1) == "Bonde" and city.next_place_title(7) == "Jarl" and city.next_place_title(22) is None, "next place")
    check(city.opens_with("markt") is None and city.opens_with("gelehrte") == "Bonde", "opens with")
    check(service._unlocks(3, 4) == ["Ein neuer Gym-Platz", "Ein neues Viertel: Gelehrtenviertel"], service._unlocks(3, 4))
    check(service._unlocks(1, 2) == [], "no unlocks inside a title")


def test_founding_and_herzstuecke():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    gym.history()
    profile = founded(db, gym)
    try:
        gyms.found(db, profile, "gelehrte", 0)
        raise AssertionError("closed neighbourhood")
    except gyms.GymError as error:
        check("Bonde" in str(error), error)
    first = gyms.found(db, profile, "hafen", 1)
    try:
        gyms.found(db, profile, "markt", 0)
        raise AssertionError("only one place at Knecht")
    except gyms.GymError as error:
        check("Bonde" in str(error), error)
    profile.stage = 4
    try:
        gyms.found(db, profile, "markt", 0)
        raise AssertionError("the second gym costs gold")
    except gyms.GymError as error:
        check("Gold" in str(error), error)
    profile.gold = 1000
    second = gyms.found(db, profile, "markt", 0)
    check(profile.gold == 0, "paid for the second gym")
    try:
        gyms.found(db, profile, "hafen", 1)
        raise AssertionError("plot taken")
    except gyms.GymError:
        pass
    db.commit()

    snapshot = snap(db, gym)
    lone = ForgeExercise(user_id=gym.user.id, name="Wadenheben", equipment="machine", primary_muscle_group="Calves", secondary_muscle_groups=[])
    db.add(lone)
    db.commit()
    try:
        gyms.place(db, gym.user.id, first.id, key_of(lone), snapshot)
        raise AssertionError("no Grundstein yet")
    except gyms.GymError as error:
        check("Grundstein" in str(error), error)

    jobs = gyms.place(db, gym.user.id, first.id, key_of(gym.bench), snapshot)
    check(jobs == [("heart", jobs[0][1])], jobs)
    jobs += gyms.place(db, gym.user.id, first.id, key_of(gym.squat), snapshot)
    check(db.get(RagnarokGym, first.id).opened_at is None, "two Herzstücke: still a shell")
    third = gyms.place(db, gym.user.id, first.id, key_of(gym.pullup), snapshot)
    opened = db.get(RagnarokGym, first.id)
    check(opened.opened_at is not None and ("gym", first.id) in third, third)
    check(opened.profile == "allround", opened.profile)        # machine, barbell, bodyweight: no two of a kind
    check(opened.image_status == "pending", opened.image_status)
    try:
        gyms.place(db, gym.user.id, first.id, key_of(lone), snapshot)
        raise AssertionError("full")
    except gyms.GymError:
        pass

    # moving keeps the Herzstück and its picture; the opened gym keeps its house
    moved = gyms.place(db, gym.user.id, second.id, key_of(gym.bench), snapshot)
    check(moved == [], moved)
    hearts = db.query(RagnarokHeart).filter(RagnarokHeart.user_id == gym.user.id).all()
    check(len(hearts) == 3 and sum(1 for h in hearts if h.gym_id == second.id) == 1, [(h.name, h.gym_id) for h in hearts])
    view = gyms.view(db, profile, snapshot)
    names = {g["id"]: g["name"] for g in view["gyms"]}
    check(names[first.id] == "Allround-Halle am Hafen" and names[second.id] == "Rohbau am Markt", names)
    check(view["places"] == {"total": 2, "used": 2, "next_title": "Drengr"}, view["places"])
    check([d["open"] for d in view["districts"]] == [True, True, True, False, False, False], view["districts"])
    placed = {r["name"]: r["placed_in"] for r in view["ready"]}
    check(placed["Brustpresse"] == second.id and placed["Kniebeuge"] == first.id, placed)

    heart = next(h for h in hearts if h.gym_id == second.id)
    gyms.take_down(db, gym.user.id, heart.id)
    check(db.get(RagnarokHeart, heart.id) is None, "taken down")


def test_profiles():
    def info(load_equipment: str, primary: str, secondaries: tuple[str, ...] = ()):
        return city.ExerciseInfo("k", "x", primary, secondaries, load_equipment, set(), {}, {}, TODAY, {})

    squat = info("barbell", "Vasti", ("Gluteus Maximus",))
    bench = info("barbell", "Mid Chest", ("Triceps Lateral Head",))
    deadlift = info("barbell", "Hamstrings Hip", ("Lower Back",))
    curl = info("dumbbell", "Biceps Long Head")
    raise_ = info("cable", "Side Delts")
    fly = info("machine", "Mid Chest")
    pullup = info("none", "Lats", ("Biceps Short Head",))
    dips = info("none", "Mid Chest", ("Triceps Lateral Head",))
    check(city.profile([squat, bench, deadlift]) == "eisenkeller", "iron cellar")
    check(city.profile([curl, raise_, fly]) == "formen", "hall of forms")
    check(city.profile([raise_, fly, info("machine", "Rectus Femoris")]) == "formen", "machine isolation is still forms")
    press = info("machine", "Mid Chest", ("Triceps Lateral Head",))
    leg_press = info("machine", "Vasti", ("Gluteus Maximus",))
    pulldown = info("cable", "Lats", ("Biceps Short Head",))
    check(city.profile([press, leg_press, pulldown]) == "zirkel", "circuit")
    check(city.profile([pullup, dips, curl]) == "freiluft", "open-air yard")
    check(city.profile([squat, curl, pullup]) == "allround", "all-round")
    check(city.profile([]) is None, "empty")


def test_level_counts_days_with_a_new_best_since_the_founding():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    gym.history()
    day1, day2, day3 = TODAY + timedelta(days=1), TODAY + timedelta(days=3), TODAY + timedelta(days=5)
    gym.session(day1, bench=(55.0, 10), squat=(60.0, 6), pullups=12)           # bench and pull-ups: new bests
    gym.session(day1, bench=(57.5, 10), squat=None, pullups=None, hour=19)    # the same day again: still one level
    gym.session(day2, bench=(50.0, 8), squat=None, pullups=None)              # no best
    gym.session(day3, bench=(60.0, 10), squat=None, pullups=None)             # best
    snapshot = snap(db, gym, day3)
    from app.services.ragnarok.engine import session_flags

    days = city.record_days(snapshot, session_flags(snapshot.sessions))
    check(days.get(key_of(gym.bench)) == [day1, day3], days.get(key_of(gym.bench)))
    check(days.get(key_of(gym.pullup)) == [day1], days.get(key_of(gym.pullup)))
    check(key_of(gym.squat) not in days, "a lighter squat is no best")


def test_care_states():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    for k in range(3):
        gym.session(TODAY - timedelta(days=60 - k * 2), bench=(50.0, 10), squat=None, pullups=None)
    sessions = snap(db, gym).sessions
    key = key_of(gym.bench)
    check(city.care(key, sessions, TODAY - timedelta(days=50), {})["state"] == "aktiv", "trained 6 days ago")
    check(city.care(key, sessions, TODAY - timedelta(days=40), {})["state"] == "ruhend", "16 days ago")
    check(city.care(key, sessions, TODAY, {})["state"] == "staubig", "56 days ago")
    gym.session(TODAY - timedelta(days=5), bench=(40.0, 10), squat=None, pullups=None)       # far below the best
    check(city.care(key, snap(db, gym).sessions, TODAY, {})["state"] == "staubig", "a weak set does not clean the dust")
    gym.session(TODAY - timedelta(days=2), bench=(47.5, 10), squat=None, pullups=None)       # one step (2.5) below: held
    check(city.care(key, snap(db, gym).sessions, TODAY, {str(gym.profile.id): [40, 42.5, 45, 47.5, 50]})["state"] == "aktiv", "held")


def test_picture_jobs_and_signed_links():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    gym.history()
    profile = founded(db, gym)
    first = gyms.found(db, profile, "hafen", 0)
    snapshot = snap(db, gym)
    jobs = []
    for exercise in (gym.bench, gym.squat, gym.pullup):
        jobs += gyms.place(db, gym.user.id, first.id, key_of(exercise), snapshot)
    db.commit()

    stored: dict[str, bytes] = {}
    prompts: list[str] = []
    calls = {"fail": False}

    async def fake_generate(prompt, reference=None):
        if calls["fail"]:
            raise RuntimeError("model down")
        prompts.append(prompt)
        return b"raw"

    async def fake_describe(name, equipment):
        return None

    patches = {"describe": fake_describe, "generate": fake_generate, "cutout": lambda raw, side: b"webp" + raw, "store": lambda key, content: stored.__setitem__(key, content),
               "load": lambda key: stored[key]}
    originals = {name: getattr(images, name) for name in patches}
    import app.database as database
    original_session = database.SessionLocal
    try:
        for name, value in patches.items():
            setattr(images, name, value)
        database.SessionLocal = Session
        for kind, row_id in jobs:
            asyncio.run(images.run(kind, row_id))
        db.expire_all()
        house = db.get(RagnarokGym, first.id)
        check(house.image_status == "ready" and stored[house.image_key] == b"webpraw", house.image_status)
        check(any("harbour warehouse" in p and "Kniebeuge" in p for p in prompts), prompts[:1])
        check(any("Klimmzüge" in p and "bodyweight station" in p for p in prompts), prompts)
        link = images.link(house.image_key)
        token = link.rsplit("/", 1)[1]
        check(images.resolve(token) == house.image_key, link)
        check(images.resolve(token[:-1] + ("0" if token[-1] != "0" else "1")) is None, "forged")
        check(images.resolve(token, now=10**11) is None, "expired")
        check(images.link(house.image_key) == link, "the same link all day")

        # a failure is retried later, at most three times
        heart = db.query(RagnarokHeart).filter(RagnarokHeart.gym_id == first.id).first()
        heart.image_status, heart.image_key = "pending", None
        db.commit()
        calls["fail"] = True
        asyncio.run(images.run("heart", heart.id))
        db.expire_all()
        check(db.get(RagnarokHeart, heart.id).image_status == "failed", "failed")
        check(("heart", heart.id) in gyms.stale_jobs(db, gym.user.id), "retried later")
        for _ in range(3):
            asyncio.run(images.run("heart", heart.id))
        db.expire_all()
        check(db.get(RagnarokHeart, heart.id).image_attempts == 3 and ("heart", heart.id) not in gyms.stale_jobs(db, gym.user.id), "gives up")
        pending = db.get(RagnarokGym, first.id)
        pending.image_status, pending.image_attempts = "pending", 1
        pending.image_requested_at = datetime.now(timezone.utc) - timedelta(minutes=30)
        db.commit()
        check(("gym", first.id) in gyms.stale_jobs(db, gym.user.id), "a lost run is picked up again")
    finally:
        for name, value in originals.items():
            setattr(images, name, value)
        database.SessionLocal = original_session


def test_api():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    import app.database as database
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

    stored: dict[str, bytes] = {}

    async def fake_generate(prompt, reference=None):
        return b"raw"

    async def fake_describe(name, equipment):
        return None

    originals = {name: getattr(images, name) for name in ("describe", "generate", "cutout", "store", "load")}
    original_session = database.SessionLocal
    try:
        images.describe, images.generate, images.cutout = fake_describe, fake_generate, (lambda raw, side: b"webp")
        from app.services.ragnarok import beasts

        async def fake_choose(used):
            return dict(beasts.FALLBACK[0])

        beasts.choose = fake_choose
        images.store, images.load = (lambda key, content: stored.__setitem__(key, content)), (lambda key: stored[key])
        database.SessionLocal = Session
        app.dependency_overrides[get_db] = override_db
        app.dependency_overrides[get_current_user] = lambda: Session().get(User, gym.user.id)
        client = TestClient(app)
        state = client.get("/api/ragnarok").json()
        check(state["city"]["places"]["total"] == 1 and len(state["city"]["ready"]) == 3, state["city"]["places"])
        check(client.post("/api/ragnarok/gyms", json={"district": "gelehrte", "plot": 0}).status_code == 400, "closed")
        gym_id = client.post("/api/ragnarok/gyms", json={"district": "markt", "plot": 0}).json()["id"]
        for exercise in (gym.bench, gym.squat, gym.pullup):
            response = client.post(f"/api/ragnarok/gyms/{gym_id}/hearts", json={"exercise_key": key_of(exercise)})
            check(response.status_code == 200, response.text)
        state = client.get("/api/ragnarok").json()
        built = state["city"]["gyms"][0]
        check(built["opened"] and built["image"] and all(h["image"] for h in built["hearts"]), built)
        picture = client.get(built["image"])
        check(picture.status_code == 200 and picture.content == b"webp" and "max-age" in picture.headers["cache-control"], picture.status_code)
        check(client.get("/api/ragnarok/media/abc.1.2").status_code == 404, "forged link")
        heart_id = built["hearts"][0]["id"]
        check(client.delete(f"/api/ragnarok/hearts/{heart_id}").status_code == 200, "take down")
        check(client.delete(f"/api/ragnarok/hearts/{heart_id}").status_code == 404, "gone")
    finally:
        for name, value in originals.items():
            setattr(images, name, value)
        database.SessionLocal = original_session
        settings.ragnarok_users = ""


def test_a_second_first_visit_does_not_found_the_city_twice():
    Session = setup_db()
    first, second = Session(), Session()
    gym = Gym(first)
    a = service.ensure_profile(first, gym.user.id, TODAY)
    b = service.ensure_profile(second, gym.user.id, TODAY)     # the other tab has not seen the first one's commit yet
    first.commit()
    try:
        second.commit()
    except Exception:  # noqa: BLE001 - SQLite may only notice at commit; Postgres serialises with the advisory lock
        second.rollback()
    check(a is not None and b is not None, "both visits get a city")
    check(first.query(RagnarokProfile).count() == 1, "founded once")
