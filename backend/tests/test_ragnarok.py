"""Ragnarök Phase 1 on SQLite with synthetic data and a stubbed Heid (no network, no real data).

Covers the formulas and stages, the shared record rules (every rep counts, one key, step size), the
Spielprotokoll (start at 0, idempotent, corrections), trials (created when the XP reach a stage, passed,
missed, the Nachprüfung three days later, never harder), Heid's texts and the access gate through the API.

    cd backend && venv/bin/python -m pytest tests/test_ragnarok.py
"""
from __future__ import annotations

import asyncio
import os
import sys
import tempfile
from datetime import date, datetime, time, timedelta, timezone

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import (  # noqa: E402
    ForgeExercise, ForgeMachineProfile, ForgeSessionExercise, ForgeSessionSet, ForgeWorkoutSession, NutritionEntry, NutritionGoal,
    ProfileGoal, RagnarokBooking, RagnarokProfile, RagnarokTrial, User, WeightEntry,
)
from app.services import records  # noqa: E402
from app.services.ragnarok import data, heid, rules, service, trials  # noqa: E402

BERLIN = data.BERLIN
TODAY = date(2026, 12, 14)          # a Monday
HISTORY_DAYS = 56


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def at(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime.combine(day, time(hour, minute), tzinfo=BERLIN).astimezone(timezone.utc)


def moment(day: date, hour: int = 21) -> datetime:
    return datetime.combine(day, time(hour, 0), tzinfo=BERLIN)


def setup_db():
    folder = tempfile.mkdtemp(prefix="ragnarok-")
    engine = create_engine(f"sqlite:///{folder}/rg.db")
    Base.metadata.create_all(engine, tables=[t for name, t in Base.metadata.tables.items() if name != "api_keys"])
    return sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Gym:
    """A synthetic player: bench on a plate machine, squats, pull-ups without weight, food and the scale."""

    def __init__(self, db, name: str = "robert"):
        self.db = db
        self.user = User(username=name, hashed_password="x", first_name=name.title())
        db.add(self.user)
        db.flush()
        self.profile = ForgeMachineProfile(user_id=self.user.id, name="Brustpresse", available_weights_kg=[40, 42.5, 45, 47.5, 50, 52.5, 55])
        db.add(self.profile)
        self.bench = ForgeExercise(user_id=self.user.id, name="Brustpresse", equipment="machine", primary_muscle_group="Chest",
                                   secondary_muscle_groups=["Triceps Lateral Head", "Front Delts"])
        self.squat = ForgeExercise(user_id=self.user.id, name="Kniebeuge", equipment="barbell", primary_muscle_group="Quadriceps",
                                   secondary_muscle_groups=["Gluteus Maximus"])
        self.pullup = ForgeExercise(user_id=self.user.id, name="Klimmzüge", equipment="none", primary_muscle_group="Lats",
                                    secondary_muscle_groups=["Biceps Short Head"])
        db.add_all([self.bench, self.squat, self.pullup])
        db.flush()
        db.add(NutritionGoal(user_id=self.user.id, valid_from=TODAY - timedelta(days=HISTORY_DAYS), kcal=1800, protein=130, carbs=180, fat=55))
        db.add(ProfileGoal(user_id=self.user.id, target_weight_kg=60.0, target_date=TODAY + timedelta(days=60),
                           updated_at=at(TODAY - timedelta(days=HISTORY_DAYS), 9)))
        db.commit()

    def session(self, day: date, *, bench: tuple[float, int] | None = (45.0, 8), squat: tuple[float, int] | None = (60.0, 8),
                pullups: int | None = 6, sets: int = 3, hour: int = 17) -> ForgeWorkoutSession:
        row = ForgeWorkoutSession(user_id=self.user.id, name="Ganzkörper", status="completed", started_at=at(day, hour),
                                  completed_at=at(day, hour + 1))
        self.db.add(row)
        self.db.flush()
        plan = [(self.bench, bench, self.profile.id), (self.squat, squat, None), (self.pullup, (None, pullups) if pullups else None, None)]
        for position, (exercise, load, profile_id) in enumerate(item for item in plan if item[1] is not None):
            weight, reps = load
            entry = ForgeSessionExercise(session_id=row.id, source_exercise_id=exercise.id, source_machine_profile_id=profile_id,
                                         machine_profile_name="Brustpresse" if profile_id else None, name=exercise.name,
                                         equipment=exercise.equipment, primary_muscle_group=exercise.primary_muscle_group,
                                         secondary_muscle_groups=exercise.secondary_muscle_groups, position=position)
            self.db.add(entry)
            self.db.flush()
            for p in range(sets):
                self.db.add(ForgeSessionSet(session_exercise_id=entry.id, position=p, set_type="working", actual_weight_kg=weight,
                                            actual_reps=reps - (p == sets - 1 and reps > 1), completed=True))
        self.db.commit()
        return row

    def food(self, day: date, kcal: float = 1800, protein: float = 140):
        for index, share in enumerate((0.3, 0.4, 0.3)):
            self.db.add(NutritionEntry(user_id=self.user.id, date=day, source="bls", source_id=f"X{index}", name=f"Essen {index}", unit="g",
                                       amount=200, kcal=kcal * share, protein=protein * share, carbs=50, fat=15, per_100={"kcal": 100},
                                       logged_at=at(day, 8 + 5 * index)))
        self.db.commit()

    def weigh(self, day: date, kg: float):
        self.db.add(WeightEntry(user_id=self.user.id, date=day, weight_kg=kg, created_at=at(day, 7)))
        self.db.commit()

    def history(self):
        """Eight weeks before TODAY: three sessions a week with slow progress, food and weigh-ins on most days."""
        start = TODAY - timedelta(days=HISTORY_DAYS)
        for k in range(HISTORY_DAYS):
            day = start + timedelta(days=k)
            if k % 7 in (0, 2, 4):
                week = k // 7
                self.session(day, bench=(42.5 + 2.5 * (week // 3), 8 + week % 3), squat=(60.0 + 2.5 * week, 8), pullups=5 + week // 2)
            if k % 5:
                self.food(day, kcal=1800 if k % 3 else 2300, protein=140 if k % 4 else 90)
            if k % 6:
                self.weigh(day, round(64.0 - 0.04 * k, 2))


def state(db, user, day: date, hour: int = 21) -> dict:
    return service.state(db, user, moment=moment(day, hour))


# ── pure rules ───────────────────────────────────────────────────────────────────

def test_rules_and_stages():
    check(abs(sum(rules.set_xp(float(n), 1.0) for n in range(12)) - rules.set_curve(12)) < 1e-9, "set XP add up to the curve")
    check(abs(rules.pr_m(0.025) - 1.0) < 1e-9 and abs(rules.pr_m(0.05) - 2.0) < 1e-9 and abs(rules.pr_m(0.08) - 2.0) < 1e-9, "M linear up to the cap")
    check(abs(rules.pr_m(0.16) - 2 * (0.5 + 0.5 * 2.718281828 ** -1)) < 1e-3, "bell beyond +8 %")
    check(rules.pr_m(0.5) >= 1.0, "never below half of the cap")
    check(rules.pr_xp(110, 100, lifetime_index=2, gap_days=3).reason == "einbrennen", "the first three days only set the base")
    check(rules.pr_xp(110, 100, lifetime_index=5, gap_days=40).reason == "wiedereinstieg", "re-entry after 28 days")
    check(rules.pr_xp(140, 100, lifetime_index=5, gap_days=3).reason == "ausgesetzt", "a 40 % jump is suspended")
    check(rules.pr_xp(14, 10, lifetime_index=5, gap_days=3, kind="reps").reason == "rekord", "four reps more on pull-ups count")
    check(abs(rules.pr_xp(102.5, 100, lifetime_index=5, gap_days=3).xp - 20.0) < 1e-9, "+2.5 % = 20 XP")
    check(rules.kcal_xp(1750, 1800, "defizit").xp == 30.0, "in the diet band")
    check(rules.kcal_xp(1300, 1800, "defizit").xp == 0.0, "under 80 % of the goal is nothing")
    check(rules.protein_xp(100, 80, 64.0)[1] == 1.6 * 64.0, "protein goal held at 1.6 g/kg at least")
    check(abs(rules.weigh_xp(0) - 5.0) < 1e-9 and rules.weigh_xp(14) > 7, "weigh-in streak")
    check(rules.stage_xp(1) == 0 and rules.stage_xp(2) == 189, rules.stage_xp(2))
    check(abs(rules.stage_xp(4) - 2119) <= 2, rules.stage_xp(4))
    check(23000 < rules.stage_xp(10) < 24500 and 180000 < rules.stage_xp(24) < 195000, (rules.stage_xp(10), rules.stage_xp(24)))
    check(rules.stage_name(1) == "Knecht I" and rules.stage_name(24) == "Ase III" and rules.stage_name(10) == "Hersir I", "names")
    check(rules.is_title_boundary(4) and rules.is_title_boundary(22) and not rules.is_title_boundary(5), "title boundaries")
    check(rules.xp_stage(0) == 1 and rules.xp_stage(189) == 2 and rules.xp_stage(10**7) == 24, "stage from XP")


def test_records_shared_rules():
    check(records.e1rm(100, 20) == 166.7, "20 reps count")
    check(records.e1rm(0, 10) is None and records.e1rm(50, 0) is None and records.e1rm(True, 5) is None, "invalid sets")
    with_id = {"exercise_id": "E1", "title": "Bank", "machine_profile_id": "M1", "machine_profile": "Presse"}
    check(records.identity(with_id) == ("E1", "M1"), "id + machine")
    check(records.identity({"title": " Bank ", "machine_profile": "Presse"}) == ("name:bank", "name:presse"), "name fallback")
    check(records.best([{"weight_kg": None, "reps": 9}, {"weight_kg": None, "reps": 12}])["reps"] == 12, "bodyweight by reps")
    book = records.Book()
    first = {"weight_kg": 50, "reps": 8, "e1rm_kg": records.e1rm(50, 8)}
    check(book.check(("E1", "M1"), first) is None, "the first value is no record")
    check(book.check(("E1", "M1"), {"weight_kg": 50, "reps": 9, "e1rm_kg": records.e1rm(50, 9)}) == first["e1rm_kg"], "a record")
    check(book.check(("E1", "M2"), {"weight_kg": 50, "reps": 12, "e1rm_kg": records.e1rm(50, 12)}) is None, "another machine is another lift")
    check(records.step_kg("machine", near=45, available=[40, 42.5, 45, 47.5]) == 2.5, "step from the profile")
    check(records.step_kg("dumbbell", used=[10, 12, 14, 16]) == 2.0, "step from history")
    check(records.step_kg("dumbbell") == 2.0 and records.step_kg("none") is None, "defaults")


# ── the game end to end ──────────────────────────────────────────────────────────

def test_game_end_to_end():
    Session = setup_db()
    db = Session()
    settings.ragnarok_users = "robert"
    gym = Gym(db)
    gym.history()
    user = gym.user
    outsider = Gym(db, "matti").user

    check(state(db, outsider, TODAY) == {"access": False}, "others see nothing")

    # founding day: everyone starts at 0; the history only serves as a baseline
    gym.weigh(TODAY, 61.8)
    first = state(db, user, TODAY, 7)
    check(first["access"] and first["welcome"], "welcome on the first visit")
    check(first["started_on"] == TODAY.isoformat(), first["started_on"])
    lines = db.query(RagnarokBooking).filter(RagnarokBooking.user_id == user.id).all()
    check(all(line.day >= TODAY for line in lines), "nothing before the start is booked")
    check(first["stage"]["stage"] == 1 and first["stage"]["name"] == "Knecht I", first["stage"])
    check(first["stage"]["xp"] < 189 and first["trial"] is None, "no trial before the XP reach Knecht II")
    stones = {s["area"]: s["name"] for s in first["city"]["ready"]}
    check(stones == {"brust": "Brustpresse", "beine": "Kniebeuge", "ruecken": "Klimmzüge"}, stones)
    check(next(s for s in first["city"]["ready"] if s["name"] == "Klimmzüge")["best"].endswith("Wiederholungen"), "pull-ups by reps")

    service.mark_seen(db, user, booking_id=None, stage=None, welcomed=True)

    # the same visit again books nothing new
    count = len(lines)
    state(db, user, TODAY, 7)
    check(db.query(RagnarokBooking).filter(RagnarokBooking.user_id == user.id).count() == count, "idempotent")

    # training today: sets and a record (bench 50 × 10 beats everything before), pull-ups +2 reps
    session = gym.session(TODAY, bench=(50.0, 10), pullups=9)
    gym.food(TODAY)
    after = state(db, user, TODAY, 21)
    rules_booked = {line["rule"] for line in after["chronicle"]}
    check({"R-SATZ", "R-PR", "R-WIEG"} <= rules_booked, rules_booked)
    check("R-PROT" not in rules_booked, "today's food is judged only after 04:00")
    pr_lines = [line for line in after["chronicle"] if line["rule"] == "R-PR"]
    check(any("Klimmzüge" in line["title"] for line in pr_lines), "bodyweight record in reps")
    check(after["arrived"]["xp"] > 0 and after["arrived"]["xp_before"] == 0.0, after["arrived"])

    # next morning the founding day's food is judged, the XP reach Knecht II: a trial appears on the Runenstein
    check(after["stage"]["xp"] < 189 and after["trial"] is None, after["stage"])
    day1 = TODAY + timedelta(days=1)
    after = state(db, user, day1, 7)
    check({"R-TRACK", "R-KCAL", "R-PROT"} <= {line["rule"] for line in after["chronicle"]}, "food judged after 04:00")
    check(after["stage"]["xp"] >= 189 and after["stage"]["waiting"], after["stage"])
    trial = after["trial"]
    check(trial is not None and trial["stage"] == 2 and trial["task"], trial)
    check(not trial["title_trial"] and trial["template"] in trials.TEMPLATES, trial["template"])
    check(trial["due_on"] == (day1 + timedelta(days=7)).isoformat(), trial["due_on"])
    check(after["heid"]["pending"] and after["heid"]["trial_id"] == trial["id"], after["heid"])

    # pass it: turn it into "one training day" and train tomorrow
    row = db.get(RagnarokTrial, trial["id"])
    row.template, row.params, row.task = "trainingstage", {"need": 1}, trials.task_text("trainingstage", {"need": 1})
    db.commit()
    gym.session(day1)
    passed = state(db, user, day1)
    check(passed["stage"]["stage"] == 2 and passed["ceremony"]["to"] == 2, passed["stage"])
    check(passed["ceremony"]["to_image"] == "schmiede-02", passed["ceremony"])
    service.mark_seen(db, user, booking_id=passed["arrived"]["last_id"], stage=2, welcomed=True)
    seen = state(db, user, day1)
    check(seen["ceremony"] is None and not seen["welcome"] and seen["arrived"]["xp"] == 0, "seen")

    # a correction: the session of the founding day is deleted again → Storno lines
    total_before = seen["stage"]["xp"]
    db.delete(session)
    db.commit()
    corrected = state(db, user, day1)
    check(corrected["stage"]["xp"] < total_before, (corrected["stage"]["xp"], total_before))
    check(db.query(RagnarokBooking).filter(RagnarokBooking.user_id == user.id, RagnarokBooking.kind == "storno").count() > 0, "storno")
    gym.session(TODAY, bench=(50.0, 10), pullups=9, hour=18)

    # keep playing until the next trial appears, then miss it: weigh-ins on all eight days, but the scale stays away
    day = day1
    current = corrected
    for _ in range(30):
        if current["trial"] and not current["trial"]["pending_start"]:
            break
        day += timedelta(days=1)
        gym.session(day)
        gym.food(day)
        gym.weigh(day, 61.5)
        current = state(db, user, day)
    check(current["trial"] is not None, "a second trial")
    row = db.get(RagnarokTrial, current["trial"]["id"])
    row.template, row.area, row.params = "wiegen_tage", "waage", {"need": 8}
    row.task = trials.task_text("wiegen_tage", {"need": 8})
    db.commit()
    for k in range(1, 10):
        current = state(db, user, day + timedelta(days=k), 10)
    missed = db.get(RagnarokTrial, row.id)
    check(missed.status == "verfehlt" and missed.progress["missing"], (missed.status, missed.progress))
    retry = current["trial"]
    check(retry is not None and retry["attempt"] == 2 and retry["pending_start"], retry)
    check(current["heid"]["pose"] == "liest", current["heid"])
    retry_row = db.get(RagnarokTrial, retry["id"])
    check(retry_row.params["need"] <= 8 and retry_row.params.get("missing_before"), retry_row.params)
    check(retry_row.template == "wiegen_tage", "the Nachprüfung is the same task")
    later = state(db, user, missed.decided_on + timedelta(days=3), 12)
    check(later["trial"]["id"] == retry["id"] and not later["trial"]["pending_start"], later["trial"])

    # Heid: a text with a digit is thrown away, a good one is kept
    async def digits(*_args, **_kwargs):
        return heid.valid("Drei Tage, also 3, Schmied.")

    async def good(*_args, **_kwargs):
        return heid.valid("Die Waage ruft dich, Schmied. Diesmal hältst du durch.")

    original = heid.write_announcement
    try:
        heid.write_announcement = digits
        fallback = asyncio.run(service.heid_for_trial(db, user, retry["id"]))
        check(fallback["model"] is None and not any(ch.isdigit() for ch in fallback["text"]), fallback)
        check("Nichts ist verloren" in fallback["text"], fallback["text"])
        heid.write_announcement = good
        written = asyncio.run(service.heid_for_trial(db, user, retry["id"]))
        check(written["text"].startswith("Die Waage ruft"), written)
        check(db.get(RagnarokTrial, retry["id"]).heid["text"] == written["text"], "kept")
    finally:
        heid.write_announcement = original

    profile = db.get(RagnarokProfile, user.id)
    check(profile.stage == 2, profile.stage)


def test_trial_drafts_from_own_history():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    gym.history()
    snapshot = data.load_snapshot(db, gym.user.id, TODAY, moment=moment(TODAY, 9))
    ctx = trials.Ctx.of(snapshot)
    start = moment(TODAY, 9)
    normal = trials.drafts(ctx, start, title=False)
    templates = {d.template for d in normal}
    check("trainingstage" in templates and "saetze_gruppe" in templates, templates)
    check(all(d.rate is None or d.rate <= trials.INCIDENTAL_MAX for d in normal), [(d.template, d.rate) for d in normal])
    days = next(d for d in normal if d.template == "trainingstage")
    check(days.params["need"] >= 4, days.params)       # three sessions a week: four days in eight is effort, not routine
    groups = [d.params["group"] for d in normal if d.template == "saetze_gruppe"]
    check("Calves" in groups or "Abs" in groups, groups)  # never trained: a weak spot
    title = trials.drafts(ctx, start, title=True)
    check(all(d.template in {"trainingstage_hart", "alle_gruppen", "bestwerte_mehrere", "protein_serie", "band_serie", "waage_serie"}
              for d in title), [d.template for d in title])
    chosen = trials.choose(ctx, start, title=False, recent_templates=["trainingstage", "trainingstage"], seed="x")
    check(chosen.template != "trainingstage", "no repetition")


def test_api_gate_and_state():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies import get_current_user
    from app.routes import ragnarok

    Session = setup_db()
    db = Session()
    settings.ragnarok_users = "robert"
    robert = Gym(db).user
    matti = Gym(db, "matti").user
    current = {"user": robert}
    app = FastAPI()
    app.include_router(ragnarok.router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: Session().get(User, current["user"].id)
    from app.services.ragnarok import images

    async def no_picture(kind, row_id):          # the creature of the week is drawn elsewhere (test_ragnarok_beasts)
        return None

    original_run, images.run = images.run, no_picture
    client = TestClient(app)
    body = client.get("/api/ragnarok").json()
    check(body["access"] is True and body["stage"]["name"] == "Knecht I", body.get("stage"))
    check(client.post("/api/ragnarok/seen", json={"welcomed": True}).status_code == 200, "seen")
    check(client.get("/api/ragnarok").json()["welcome"] is False, "welcomed")
    check(client.get("/api/ragnarok/chronicle").status_code == 200, "chronicle")
    current["user"] = matti
    check(client.get("/api/ragnarok").json() == {"access": False}, "gate")
    check(client.post("/api/ragnarok/seen", json={"welcomed": True}).status_code == 403, "no writes for others")
    check(client.get("/api/ragnarok/chronicle").status_code == 403, "no chronicle for others")
    settings.ragnarok_users = "*"
    check(client.get("/api/ragnarok").json()["access"] is True, "open for everyone with *")
    settings.ragnarok_users = ""
    images.run = original_run


if __name__ == "__main__":
    for name, function in list(globals().items()):
        if name.startswith("test_"):
            function()
            print(name, "ok")


def test_grundstein_counts_the_exercise_on_every_machine():
    Session = setup_db()
    db = Session()
    gym = Gym(db)
    other = ForgeMachineProfile(user_id=gym.user.id, name="Brustpresse Studio 2", available_weights_kg=[40, 45, 50])
    db.add(other)
    db.commit()
    for offset in (10, 7):
        gym.session(TODAY - timedelta(days=offset), bench=(45.0, 8), squat=None, pullups=None)
    third = gym.session(TODAY - timedelta(days=3), bench=(40.0, 12), squat=None, pullups=None)
    row = db.query(ForgeSessionExercise).filter(ForgeSessionExercise.session_id == third.id).one()
    row.source_machine_profile_id, row.machine_profile_name = other.id, other.name
    db.commit()
    snapshot = data.load_snapshot(db, gym.user.id, TODAY, moment=moment(TODAY))
    from app.services.ragnarok import city
    ready = city.ready(city.exercises(snapshot.sessions))
    check(len(ready) == 1, [r.name for r in ready])
    info = ready[0]
    check(len(info.days) == 3 and len(info.machines) == 2, info)
    main = info.main_machine()
    check(info.machine_names[main] == "Brustpresse" and info.best[main][2] == "45,0 kg × 8", info.best)   # the best of the most used machine
