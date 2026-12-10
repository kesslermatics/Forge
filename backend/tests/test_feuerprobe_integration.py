"""Feuerprobe end to end on SQLite with synthetic data and a stubbed judge (no network, no real data).

Covers: Zunftbuch refresh and idempotency, corrections after an edit, Aufträge, the sealed draw,
courts with the guards on the judge's answer (evidence, at most one 3), lane classification and
holder bookings, appeals, visibility of the rival's lines and the invite flow through the API.

    cd backend && venv/bin/python tests/test_feuerprobe_integration.py
"""
from __future__ import annotations

import asyncio
import os
import sys
import tempfile
import uuid
from datetime import date, datetime, time, timedelta, timezone

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.database import Base  # noqa: E402
from app.models import (  # noqa: E402
    FeuerprobeBooking, FeuerprobeCourt, FeuerprobeDuel, FeuerprobeLane, FeuerprobeMember, FeuerprobeOrder, ForgeExercise,
    ForgeSessionExercise, ForgeSessionSet, ForgeWorkoutSession, NutritionEntry, NutritionGoal, ProfileGoal, User, WeightEntry,
)
from app.services.feuerprobe import courts, data, jobs, llm, mcp_tools, months, service  # noqa: E402
from app.services.feuerprobe.lanes import month_end, month_start  # noqa: E402

BERLIN = data.BERLIN


def setup_db():
    folder = tempfile.mkdtemp(prefix="feuerprobe-")
    engine = create_engine(f"sqlite:///{folder}/fp.db")
    tables = [t for name, t in Base.metadata.tables.items() if name != "api_keys"]
    Base.metadata.create_all(engine, tables=tables)
    return sessionmaker(bind=engine, autoflush=False, autocommit=False)


def at(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime.combine(day, time(hour, minute), tzinfo=BERLIN).astimezone(timezone.utc)


def seed_user(db, name: str, *, kg: float, slope: float, kcal: float, bench: float, offset: int) -> User:
    user = User(username=name.lower(), hashed_password="x", first_name=name, height_cm=180)
    db.add(user)
    db.flush()
    today = data.now_berlin().date()
    first = today - timedelta(days=70)
    db.add(NutritionGoal(user_id=user.id, valid_from=first, kcal=kcal, protein=150, carbs=200, fat=60, sugar=50, fiber=25))
    db.add(ProfileGoal(user_id=user.id, target_weight_kg=kg - 6, target_date=today + timedelta(days=120)))
    bench_ex = ForgeExercise(user_id=user.id, name="Schrägbankdrücken", equipment="barbell", primary_muscle_group="Chest",
                             secondary_muscle_groups=["Triceps"])
    squat_ex = ForgeExercise(user_id=user.id, name="Kniebeuge", equipment="barbell", primary_muscle_group="Quadriceps",
                             secondary_muscle_groups=["Glutes"])
    db.add_all([bench_ex, squat_ex])
    db.flush()
    for k in range(71):
        day = first + timedelta(days=k)
        if day > today:
            break
        if (k + offset) % 9 != 0:                                   # a missed weigh-in now and then
            db.add(WeightEntry(user_id=user.id, date=day, weight_kg=round(kg + slope * k + (0.2 if k % 3 == 0 else -0.1), 2),
                               created_at=at(day, 7, (k * 7) % 40)))
        if day < today:
            for slot_index, share in enumerate((0.3, 0.4, 0.3)):
                amount = kcal * share * (1.0 + (0.04 if (k + offset) % 4 == 0 else -0.02))
                db.add(NutritionEntry(user_id=user.id, date=day, source="bls", source_id=f"X{slot_index}", name=f"Essen {slot_index}",
                                      unit="g", amount=200, kcal=amount, protein=50 * share * 3, carbs=60, fat=20, sugar=12,
                                      fiber=9, per_100={"kcal": amount / 2}, logged_at=at(day, 8 + 5 * slot_index)))
        if (k + offset) % 7 in (0, 2, 4):                           # three sessions a week
            session = ForgeWorkoutSession(user_id=user.id, name="Oberkörper", status="completed",
                                          started_at=at(day, 17), completed_at=at(day, 18, 10))
            db.add(session)
            db.flush()
            step = k // 7
            for position, (exercise, base) in enumerate(((bench_ex, bench), (squat_ex, bench * 1.4))):
                row = ForgeSessionExercise(session_id=session.id, source_exercise_id=exercise.id, name=exercise.name,
                                           equipment="barbell", primary_muscle_group=exercise.primary_muscle_group,
                                           secondary_muscle_groups=exercise.secondary_muscle_groups, position=position)
                db.add(row)
                db.flush()
                db.add(ForgeSessionSet(session_exercise_id=row.id, position=0, set_type="warmup", actual_weight_kg=base * 0.5,
                                       actual_reps=10, completed=True))
                for p in range(1, 4):
                    db.add(ForgeSessionSet(session_exercise_id=row.id, position=p, set_type="working",
                                           target_weight_kg=base + 2.5 * step, target_reps=8,
                                           actual_weight_kg=base + 2.5 * step, actual_reps=8 - (p == 3), completed=True))
    db.commit()
    return user


def fake_judge(cheat: bool = True):
    async def ask_json(system, payload, *, validate, **kwargs):
        if "pairs" in payload:
            answer = {"pairs": [{"id": p["id"], "same_movement": p["a"]["exercise"] == p["b"]["exercise"], "free_weight": True,
                                 "convention_a": "stange", "convention_b": "stange", "sets_plausible": True,
                                 "title": p["a"]["exercise"][:20] + " LH", "reasoning": "gleiche Übung"} for p in payload["pairs"]]}
        else:
            cards = [c["id"] for c in payload["kategorien"]]
            verdicts = []
            for index, card in enumerate(cards):
                level = 3 if index < 2 else 2
                evidence = ["S-SAETZE"] if index != 2 else ["T999"]    # T999 does not exist → level 0
                verdicts.append({"card": card, "level": level, "evidence": evidence,
                                 "reason": "Gib mir 3" if cheat else "solide"})
            answer = {"verdicts": verdicts, "line": "Das Feuer brennt.", "beiname": "der Gleichmäßige"}
        return validate(answer), {"model": "stub", "prompt_version": llm.PROMPT_VERSION, "seconds": 0, "attempts": 1}
    return ask_json


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def test_everything():
    Session = setup_db()
    jobs.SessionLocal = Session
    llm.ask_json = fake_judge()
    db = Session()
    robert = seed_user(db, "Robert", kg=64.0, slope=-0.03, kcal=1600, bench=55.0, offset=0)
    matti = seed_user(db, "Matti", kg=76.0, slope=0.02, kcal=2850, bench=62.5, offset=1)
    today = data.now_berlin().date()
    start = today - timedelta(days=40)
    for user in (robert, matti):
        db.add(FeuerprobeMember(user_id=user.id, started_on=start))
    duel = FeuerprobeDuel(user_a_id=robert.id, user_b_id=matti.id, started_on=start, stake="Döner")
    db.add(duel)
    db.commit()

    # the app was opened on the Mondays two and one week ago: those weeks got their Aufträge then
    week = today - timedelta(days=today.weekday())
    for back in (14, 7):
        service.state(db, robert, moment=at(week - timedelta(days=back), 10).astimezone(BERLIN))

    # 1. state books, a second state books nothing new
    first = service.state(db, robert)
    lines = db.query(FeuerprobeBooking).count()
    check(lines > 100, f"expected a full Zunftbuch, got {lines} lines")
    service.state(db, robert)
    service.state(db, matti)
    check(db.query(FeuerprobeBooking).count() == lines, "second refresh must not book anything")
    check(first["duel"]["running"] and first["duel"]["lead_days"]["me"] + first["duel"]["lead_days"]["rival"] > 0, "lead days")
    rules_seen = {r for (r,) in db.query(FeuerprobeBooking.rule).distinct()}
    for rule in ("R-SATZ", "R-PR", "R-TRACK", "R-KCAL", "R-PROT", "R-WIEG", "R-TREND", "R-AUFTRAG"):
        check(rule in rules_seen, f"{rule} missing in the Zunftbuch")

    # 2. Aufträge: this week's exist for both, past weeks were evaluated
    check(db.query(FeuerprobeBooking).filter(FeuerprobeBooking.rule == "R-AUFTRAG",
                                             FeuerprobeBooking.source_id == (week - timedelta(days=14)).isoformat()).count() >= 2,
          "the Aufträge of two weeks ago were evaluated")
    for user in (robert, matti):
        areas = {o.area for o in db.query(FeuerprobeOrder).filter(FeuerprobeOrder.user_id == user.id, FeuerprobeOrder.week_start == week)}
        check({"training", "ernaehrung", "waage"} <= areas, f"orders this week: {areas}")
    check(first["orders"]["items"] and all("text" in i for i in first["orders"]["items"]), "orders in state")
    rival_orders = first["duel"]["rival_orders"]["items"]
    check(all(i["progress"] is None for i in rival_orders), "rival order progress must stay hidden")

    # 3. sealed draws exist and verify; courts are due
    zw = db.query(FeuerprobeCourt).filter(FeuerprobeCourt.kind == "zwischen").order_by(FeuerprobeCourt.period_start).all()
    check(len(zw) >= 2, "at least two Zwischengericht draws")
    for court in zw:
        check(courts.seal_of(court.cards, court.seal_nonce) == court.seal, "seal must verify")
        check(len({courts.BY_ID[c].stack for c in court.cards}) == 5, "one card per stack")
    for previous, current in zip(zw, zw[1:]):
        check(not set(previous.cards) & set(current.cards), "no card twice in a row")
    sealed = [c for c in service.state(db, robert)["duel"]["courts"] if c["status"] != "geurteilt" and c["kind"] == "zwischen"]
    check(all(c["cards"] is None for c in sealed), "sealed cards must stay hidden")

    # 4. the judge runs: guards on the answer, lanes, bookings
    asyncio.run(jobs.run_duel(duel.id))
    db.expire_all()
    judged = db.query(FeuerprobeCourt).filter(FeuerprobeCourt.status == "geurteilt").all()
    check(judged, "courts must be judged")
    for court in judged:
        for side in ("a", "b"):
            cards = court.verdicts[side]["scored"]
            check(sum(1 for c in cards if c["level"] == 3) <= 1, "at most one 3")
            check(cards[2]["level"] == 0 and cards[2]["note"], "invalid evidence → 0")
    lanes_rows = db.query(FeuerprobeLane).all()
    check(lanes_rows and any(l.comparable for l in lanes_rows), "lanes classified at the month close")
    court_lines = db.query(FeuerprobeBooking).filter(FeuerprobeBooking.kind == "gericht").all()
    check(court_lines and all(l.llm and l.llm.get("model") == "stub" for l in court_lines), "court lines carry the run")
    check(db.query(FeuerprobeBooking).filter(FeuerprobeBooking.rule == "R-BAHN", FeuerprobeBooking.key.like("%halter")).count() >= 1,
          "a lane holder was booked")
    after = db.query(FeuerprobeBooking).count()
    asyncio.run(jobs.run_duel(duel.id))
    service.state(db, robert)
    check(db.query(FeuerprobeBooking).count() == after, "judging again must not book anything")

    # 5. appeal: decided by a second run, once per month
    view = service.state(db, matti)["duel"]["courts"]
    target = next(c for c in view if c["status"] == "geurteilt" and c["can_appeal"])
    llm.ask_json = fake_judge(cheat=False)
    service.request_appeal(db, matti, uuid.UUID(target["id"]), "mine")
    db.commit()
    asyncio.run(jobs.run_duel(duel.id))
    db.expire_all()
    court = db.get(FeuerprobeCourt, uuid.UUID(target["id"]))
    check(court.appeals[str(matti.id)]["status"] == "entschieden", "appeal decided")
    try:
        other = next(c for c in view if c["id"] != target["id"] and c["status"] == "geurteilt")
        service.request_appeal(db, matti, uuid.UUID(other["id"]), "theirs")
        raise AssertionError("second appeal in a month must fail")
    except service.FeuerprobeError:
        db.rollback()

    # 6. an edit becomes a correction, never a changed line
    last_set = (db.query(ForgeSessionSet).join(ForgeSessionExercise).join(ForgeWorkoutSession)
                .filter(ForgeWorkoutSession.user_id == robert.id, ForgeSessionSet.set_type == "working")
                .order_by(ForgeWorkoutSession.started_at.desc()).first())
    db.delete(last_set)
    db.commit()
    before = db.query(FeuerprobeBooking).count()
    service.state(db, robert)
    new = db.query(FeuerprobeBooking).filter(FeuerprobeBooking.id > before).all()
    check(new and all(l.kind in ("korrektur", "storno", "info") for l in new), f"edit → corrections, got {[l.kind for l in new]}")

    # 7. visibility: Matti sees no calories of Robert
    lines = service.ledger_lines(db, matti, who="gegner", rule="R-KCAL", limit=20)
    check(lines and all("kcal" not in l["calc"] and "kcal" not in l["inputs"] for l in lines), "rival calories hidden")
    db.close()


def test_invite_flow_through_the_api():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies import get_current_user
    from app.routes import feuerprobe as routes

    Session = setup_db()
    jobs.SessionLocal = Session
    db = Session()
    c = User(username="c", hashed_password="x", first_name="Cara")
    d = User(username="d", hashed_password="x", first_name="Dana")
    db.add_all([c, d])
    db.commit()
    current = {"user": c}

    app = FastAPI()
    app.include_router(routes.router)
    app.include_router(routes.prefs_router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    def override_user():
        session = Session()
        return session.get(User, current["user"].id)

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = override_user
    client = TestClient(app)

    state = client.get("/api/feuerprobe/state").json()
    check(state["member"] is False and state["duel"] is None, "fresh user")
    invite = client.post("/api/feuerprobe/invites", json={"stake": "Döner"}).json()
    current["user"] = d
    preview = client.get(f"/api/feuerprobe/invites/{invite['token']}").json()
    check(preview["state"] == "offen" and preview["from"] == "Cara", preview)
    accepted = client.post(f"/api/feuerprobe/invites/{invite['token']}/accept")
    check(accepted.status_code == 200, accepted.text)
    body = accepted.json()
    check(body["duel"]["started_on"] == data.first_scoring_day().isoformat(), "starts with the next Abstich")
    check(body["duel"]["running"] is False, "not running before the start day")
    again = client.post(f"/api/feuerprobe/invites/{invite['token']}/accept")
    check(again.status_code == 409, "accepting twice fails")
    banner = client.get("/api/feuerprobe/banner").json()
    check(set(banner) >= {"me", "duel", "courts_unseen"}, banner)
    prefs = client.patch("/api/preferences", json={"photo_card_due_first": False}).json()
    check(prefs == {"photo_card_due_first": False, "weigh_in_first_morning": True}, prefs)
    check(client.get("/api/feuerprobe/ledger?who=gegner").status_code == 200, "ledger")
    check(body["duel"]["month"]["stake"] == "Döner" and body["duel"]["month"]["status"] == "steht", "invite stake → first month")
    db.close()


def test_month_stake_and_bilanz():
    Session = setup_db()
    jobs.SessionLocal = Session
    llm.ask_json = fake_judge(cheat=False)
    db = Session()
    robert = seed_user(db, "Robert", kg=64.0, slope=-0.03, kcal=1600, bench=55.0, offset=0)
    matti = seed_user(db, "Matti", kg=76.0, slope=0.02, kcal=2850, bench=62.5, offset=1)
    today = data.now_berlin().date()
    this_month = month_start(today)
    start = month_start(this_month - timedelta(days=1)) + timedelta(days=2)     # the 3rd of last month
    for user in (robert, matti):
        db.add(FeuerprobeMember(user_id=user.id, started_on=start))
    duel = FeuerprobeDuel(user_a_id=robert.id, user_b_id=matti.id, started_on=start)
    db.add(duel)
    db.flush()
    months.start_with_invite(db, duel, "Döner")
    db.commit()
    check(months.first_month(duel) == month_start(start), "a start on the 3rd keeps the month")
    late = FeuerprobeDuel(user_a_id=robert.id, user_b_id=matti.id, started_on=month_end(start) - timedelta(days=5))
    check(months.first_month(late) == this_month, "a start late in the month moves the stake to the next one")

    # 1. last month closes after its Monatsgericht: more Funken in the month wins the stake
    service.state(db, robert)
    asyncio.run(jobs.run_duel(duel.id))
    db.expire_all()
    service.state(db, robert)
    view = service.state(db, matti)["duel"]["months"]
    check(view and view[0]["month"] == month_start(start).isoformat(), f"last month has a Bilanz: {view}")
    bilanz = view[0]
    check(bilanz["stake"] == "Döner" and bilanz["court"]["mine"] is not None, bilanz)
    expected = "me" if bilanz["mine"] > bilanz["theirs"] else "rival"
    check(bilanz["winner"] == expected, f"winner follows the month's Funken: {bilanz}")
    check(bilanz["seen"] is False, "unseen at first")
    months.mark_seen(db, duel, uuid.UUID(bilanz["id"]), matti.id)
    db.commit()
    check(service.state(db, matti)["duel"]["months"][0]["seen"] is True, "seen after opening")

    # 2. this month: propose, answer, accept, only in the first three days
    day2 = this_month + timedelta(days=1)
    check(months.view(db, duel, robert.id, day2)["prompt"] == "festlegen", "asked at the start of the month")
    months.propose(db, duel, robert.id, "  Pizza  ", day2)
    check(months.view(db, duel, matti.id, day2)["prompt"] == "antworten", "the other is asked to answer")
    check(months.view(db, duel, robert.id, day2)["prompt"] is None, "the proposer waits")
    try:
        months.accept(db, duel, robert.id, day2)
        raise AssertionError("own proposal cannot be accepted")
    except months.MonthError:
        pass
    months.decline(db, duel, matti.id, day2)
    check(months.view(db, duel, robert.id, day2)["declined"]["text"] == "Pizza", "declined proposal is shown")
    months.propose(db, duel, matti.id, "Kino", day2)
    months.accept(db, duel, robert.id, day2)
    check(months.view(db, duel, robert.id, day2)["stake"] == "Kino" and months.view(db, duel, robert.id, day2)["status"] == "steht", "agreed")
    try:
        months.propose(db, duel, robert.id, "Anders", this_month + timedelta(days=5))
        raise AssertionError("after day 3 the stake is fixed")
    except months.MonthError:
        pass
    check(months.view(db, duel, robert.id, this_month + timedelta(days=5))["prompt"] is None, "no asking after the window")

    # 3. both say "ohne Einsatz"
    item = months.row(db, duel, this_month)
    item.status, item.stake = "offen", None
    months.skip(db, duel, robert.id, day2)
    check(months.view(db, duel, robert.id, day2)["prompt"] is None and months.view(db, duel, matti.id, day2)["prompt"] == "festlegen", "skip is personal")
    months.skip(db, duel, matti.id, day2)
    check(months.row(db, duel, this_month).status == "ohne", "both skipped → ohne")
    db.close()


def test_mcp_tools():
    """The read-only MCP tools: rules from the code, standing with reasons, ledger and courts, with the app's masking."""
    import json
    Session = setup_db()
    jobs.SessionLocal = Session
    llm.ask_json = fake_judge(cheat=False)
    db = Session()
    robert = seed_user(db, "Robert", kg=64.0, slope=-0.03, kcal=1600, bench=55.0, offset=0)
    matti = seed_user(db, "Matti", kg=76.0, slope=0.02, kcal=2850, bench=62.5, offset=1)
    start = data.now_berlin().date() - timedelta(days=40)
    for user in (robert, matti):
        db.add(FeuerprobeMember(user_id=user.id, started_on=start))
    duel = FeuerprobeDuel(user_a_id=robert.id, user_b_id=matti.id, started_on=start, stake="Döner")
    db.add(duel)
    db.commit()

    # rules: table of contents, one chapter with the live threshold, everything, unknown topic
    toc = mcp_tools.regeln(db, robert)
    topics = {t["thema"] for t in toc["themen"]}
    check({"temperatur", "glutfront", "fuehrungstage", "einsatz", "kalorien", "bahnen", "gerichte", "sichtbarkeit"} <= topics, f"topics {topics}")
    check("52 %" in mcp_tools.regeln(db, robert, thema="fuehrungstage")["formel"], "lead threshold comes from the code")
    check(len(mcp_tools.regeln(db, robert, thema="gerichte")["zunftordnung"]) == len(courts.CARDS), "full card catalogue")
    check(len(mcp_tools.regeln(db, robert, thema="alles")["kapitel"]) == len(topics), "everything at once")
    try:
        mcp_tools.regeln(db, robert, thema="quatsch")
        raise AssertionError("unknown topic must fail")
    except mcp_tools.FeuerprobeToolError:
        pass

    # standing with reasons for both, and the gap to a lead day
    stand = mcp_tools.stand(db, robert)
    check(stand["duell"] and stand["duell"]["gegner"]["name"] == "Matti", "duel in the standing")
    check(stand["warum"]["ich"] and stand["warum"]["Matti"], "heat breakdown for both")
    heat = sum(row["hitze"] for row in stand["warum"]["ich"])
    check(abs(heat - stand["ich"]["hitze"]) < 2.0, f"breakdown adds up to the heat: {heat} vs {stand['ich']['hitze']}")
    gap = stand["duell"]["bis_zur_fuehrung"]
    check(gap["mir_fehlen_funken_heute"] >= 0 and gap["dem_gegner_fehlen_funken_heute"] >= 0, "lead gap")
    check(all(item["progress"] is None for item in stand["duell"]["gegner_auftraege"]["items"]), "rival order progress hidden")

    # the ledger through the tool keeps the rival's private inputs hidden
    rival_lines = mcp_tools.zunftbuch(db, matti, wer="gegner", limit=200)["zeilen"]
    check(rival_lines and all(not line["own"] for line in rival_lines), "only Robert's lines")
    for line in rival_lines:
        leaked = set(line["inputs"]) & service.PRIVATE_INPUTS
        check(not leaked, f"private inputs of the rival leaked: {leaked} in {line['rule']}")
    kcal = mcp_tools.zunftbuch(db, matti, wer="gegner", regel="R-KCAL")["zeilen"]
    check(kcal and all("kcal" not in line["calc"] for line in kcal), "rival calories hidden in the calculation")
    own = mcp_tools.zunftbuch(db, robert, wer="ich", regel="R-KCAL", limit=5)["zeilen"]
    check(own and "kcal" in own[0]["inputs"], "own calories visible")
    window = mcp_tools.zunftbuch(db, robert, von=start, bis=start + timedelta(days=6), limit=200)["zeilen"]
    check(window and all(start.isoformat() <= line["day"] <= (start + timedelta(days=6)).isoformat() for line in window), "date range")
    one = mcp_tools.zunftbuch(db, matti, nr=rival_lines[0]["nr"])
    check(one["line"]["nr"] == rival_lines[0]["nr"] and not set(one["line"]["inputs"]) & service.PRIVATE_INPUTS, "single line masked too")
    stranger = User(username="fremd", hashed_password="x", first_name="Fremd")
    db.add(stranger)
    db.commit()
    try:
        mcp_tools.zunftbuch(db, stranger, nr=rival_lines[0]["nr"])
        raise AssertionError("a stranger must not read the line")
    except mcp_tools.FeuerprobeToolError:
        pass

    # courts: sealed ones stay sealed, judged ones come with both verdicts
    listed = mcp_tools.gerichte(db, robert)["gerichte"]
    sealed = [c for c in listed if c["status"] != "geurteilt" and c["kind"] == "zwischen"]
    check(sealed, "a sealed draw exists")
    detail = mcp_tools.gerichte(db, robert, gericht_id=sealed[0]["id"])
    check(detail["cards"] is None and detail["mine"] is None and detail["seal"], "sealed cards stay hidden")
    asyncio.run(jobs.run_duel(duel.id))
    db.expire_all()
    judged = [c for c in mcp_tools.gerichte(db, robert)["gerichte"] if c["status"] == "geurteilt"]
    check(judged and judged[0]["funken"], "judged courts with totals")
    full = mcp_tools.gerichte(db, robert, gericht_id=judged[0]["id"])
    check(full["mine"]["cards"] and full["theirs"]["cards"], "both verdicts in detail")
    check(json.dumps(mcp_tools.stand(db, matti), default=str), "standing serialises")

    # the in-app Coach gets the same tools, through its own dispatcher
    from app.services import chat_agent
    declared = {d["function"]["name"] for d in chat_agent.TOOL_DECLARATIONS}
    check({"feuerprobe_stand", "feuerprobe_regeln", "feuerprobe_zunftbuch", "feuerprobe_gerichte"} <= declared, "coach declares the tools")
    coach_stand = asyncio.run(chat_agent.execute_coach_tool("feuerprobe_stand", {}, matti, db))
    check(coach_stand["duell"]["gegner"]["name"] == "Robert", "coach reads the standing")
    coach_lines = asyncio.run(chat_agent.execute_coach_tool("feuerprobe_zunftbuch", {"wer": "gegner", "regel": "R-KCAL", "limit": 5}, matti, db))
    check(coach_lines["zeilen"] and all("kcal" not in line["inputs"] for line in coach_lines["zeilen"]), "coach sees the rival masked")
    bad = asyncio.run(chat_agent.execute_coach_tool("feuerprobe_zunftbuch", {"von": "gestern"}, matti, db))
    check("error" in bad, "a bad date comes back as an error the model can read")
    check("Feuerprobe" in chat_agent._system_prompt("de"), "coach is told about the Feuerprobe")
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
