"""Ragnarök Phase 8 on SQLite: a pause freezes the creature, the care and the trial; afterwards the fight goes on with
the days it had left, so pausing never saves a lost fight.

    cd backend && venv/bin/python -m pytest tests/test_ragnarok_pause.py
"""
from __future__ import annotations

import os
import sys
from datetime import date, timedelta

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_ragnarok import TODAY, Gym, check, moment, setup_db  # noqa: E402
from tests.test_ragnarok_economy import _opened  # noqa: E402

from app.config import settings  # noqa: E402
from app.models import RagnarokFight, RagnarokProfile, RagnarokTrial, User  # noqa: E402
from app.services.ragnarok import beasts, city, pause, service  # noqa: E402


def _state(db, gym, day: date):
    return service.state(db, db.get(User, gym.user.id), moment=moment(day), jobs=[])


def test_pause_freezes_the_fight_and_it_goes_on_with_the_days_left():
    Session = setup_db()
    db = Session()
    settings.ragnarok_users = "robert"
    try:
        gym = Gym(db)
        gym.history()
        _opened(db, gym)
        user = db.get(User, gym.user.id)
        first = _state(db, gym, TODAY)["beast"]
        fight = db.get(RagnarokFight, first["id"])
        fight.hp = 10**6
        db.commit()
        wednesday = TODAY + timedelta(days=2)
        service.set_pause(db, user, True, moment=moment(wednesday))
        db.query(RagnarokTrial).delete()                                           # an open trial, half done when the pause began
        db.add(RagnarokTrial(user_id=user.id, stage=2, area="training", template="trainingstage", params={}, task="x",
                             starts_at=moment(TODAY, 8), due_on=TODAY + timedelta(days=7), status="offen", progress={"done": 1}))
        db.commit()
        service.set_pause(db, user, True, moment=moment(wednesday))                 # twice is still one pause
        check(len(pause.of(db, user.id)) == 1, "one running pause")
        week_later = wednesday + timedelta(days=7)
        during = _state(db, gym, week_later)
        check(during["pause"] == {"since": wednesday.isoformat()} and during["beast"]["paused"], during["pause"])
        check(db.get(RagnarokFight, first["id"]).outcome == "offen", "no defeat while paused, though its Sunday has passed")
        check(db.query(RagnarokFight).count() == 1, "no new creature while paused")
        trial = db.query(RagnarokTrial).filter(RagnarokTrial.status == "offen").one()
        check(trial.status == "offen" and trial.due_on == TODAY + timedelta(days=7), "the trial rests, not failed")
        check(service.summary(during)["pause"] == {"since": wednesday.isoformat()}, "Home knows")

        service.set_pause(db, user, False, moment=moment(week_later))
        fight = db.get(RagnarokFight, first["id"])
        check(fight.ends_on == week_later + timedelta(days=4) and fight.hp == 10**6, (fight.ends_on, fight.hp))   # Wed–Sun: five days left
        check(trial.due_on == week_later + timedelta(days=7) and trial.progress == {}, "the trial starts again")
        check(pause.of(db, user.id)[0].ends_on == week_later - timedelta(days=1), "the pause ended yesterday")
        db.delete(trial)
        db.commit()
        after = _state(db, gym, week_later + timedelta(days=5))
        check(db.get(RagnarokFight, first["id"]).outcome == "verloren" and after["pause"] is None, "a pause does not save a lost fight")
    finally:
        settings.ragnarok_users = ""


def test_a_pause_of_today_only_leaves_nothing_behind():
    Session = setup_db()
    db = Session()
    settings.ragnarok_users = "robert"
    try:
        gym = Gym(db)
        gym.history()
        _opened(db, gym)
        user = db.get(User, gym.user.id)
        first = _state(db, gym, TODAY)["beast"]
        service.set_pause(db, user, True, moment=moment(TODAY, 9))
        service.set_pause(db, user, False, moment=moment(TODAY, 20))
        check(pause.of(db, user.id) == [] and db.get(RagnarokFight, first["id"]).ends_on == date(2026, 12, 20), "nothing changed")
    finally:
        settings.ragnarok_users = ""


def test_ragnarok_waves_do_not_wait():
    fenrir = date(2027, 11, 15)
    fight = RagnarokFight(starts_on=fenrir, ends_on=fenrir + timedelta(days=6), hp=700, outcome="offen")
    pause.thaw(fight, fenrir + timedelta(days=3), fenrir + timedelta(days=5), moment(fenrir))
    check(fight.ends_on == fenrir + timedelta(days=6) and fight.hp == 500, (fight.ends_on, fight.hp))   # two of seven days missed
    whole = RagnarokFight(starts_on=fenrir, ends_on=fenrir + timedelta(days=6), hp=700, outcome="offen")
    pause.thaw(whole, fenrir, fenrir + timedelta(days=8), moment(fenrir))
    check(whole.outcome == "verschont", "paused through the whole wave: spared, not lost")
    before = RagnarokFight(starts_on=date(2027, 11, 8), ends_on=date(2027, 11, 14), hp=700, outcome="offen")
    pause.thaw(before, date(2027, 11, 12), date(2027, 11, 13), moment(fenrir))
    check(before.ends_on == date(2027, 11, 14) and before.hp == 600, "an ordinary creature does not run into Ragnarök")

    ended = RagnarokFight(starts_on=fenrir, ends_on=fenrir + timedelta(days=6), hp=500, outcome="offen")
    paused = frozenset(fenrir + timedelta(days=n) for n in range(3, 8))
    beasts.settle(None, RagnarokProfile(gold=0), ended, 0.0, [], fenrir + timedelta(days=7), moment(fenrir), paused)
    check(ended.outcome == "offen", "while paused it waits")
    beasts.settle(None, RagnarokProfile(gold=0), ended, 0.0, [], fenrir + timedelta(days=8), moment(fenrir), paused)
    check(ended.outcome == "verschont", "it had to end in the pause: no defeat")


def test_care_does_not_count_paused_days():
    start = date(2026, 12, 1)
    away = frozenset(start + timedelta(days=n) for n in range(1, 21))
    check(city._idle(start, start + timedelta(days=30), away) == 10, "thirty days, twenty of them paused")
    check(city._idle(start, start + timedelta(days=30), frozenset()) == 30, "without a pause")
