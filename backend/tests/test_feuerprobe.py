"""Feuerprobe: every formula against the intent and the examples of docs/feuerprobe-konzept.md (v5.1).

Runs with pytest or directly (``python tests/test_feuerprobe.py``). Needs no database for the rule and
engine tests; the ledger test uses an in-memory SQLite database.

    cd backend && DATABASE_URL=sqlite:// JWT_SECRET_KEY=x ENCRYPTION_KEY=x OPENROUTER_API_KEY=x \\
        venv/bin/python tests/test_feuerprobe.py
"""
from __future__ import annotations

import os
import sys
from datetime import date, datetime, timedelta, timezone

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.services.feuerprobe import engine, rules  # noqa: E402
from app.services.feuerprobe.engine import (  # noqa: E402
    ExerciseRow, GoalRow, NutritionDayRow, SessionRow, SetRow, Snapshot, WeightGoalRow,
)


def close(a: float, b: float, tol: float = 0.05) -> bool:
    return abs(a - b) <= tol


def week(n: float, weight: float = 1.0) -> float:
    counter, total = 0.0, 0.0
    while counter + weight <= n + 1e-9:
        total += rules.set_funken(counter, weight)
        counter += weight
    return total


# ── R-SATZ v2: the curve per muscle group ────────────────────────────────────────

def test_sets_curve_values():
    assert close(week(8), 37.9) and close(week(10), 42.8) and close(week(16), 51.9) and close(week(20), 55.1)
    assert week(100) < rules.SET_MAX


def test_sets_more_never_less_and_each_set_worth_less():
    gains = [rules.set_funken(n, 1) for n in range(30)]
    assert all(g > 0 for g in gains) and all(b < a for a, b in zip(gains, gains[1:]))


def test_sets_balance_beats_piling():
    assert 2 * week(10) > week(20) + week(0) + 30


def test_sets_half_sets_sum_to_whole_sets():
    assert close(week(6, 0.5), week(6), 0.01)


def test_set_bookings_count_groups_not_parts():
    """Pulldowns name Lats (Back) with Upper Back and Biceps: Back gets 1 per set, never 1.5; Biceps ½."""
    s = session("s1", date(2026, 12, 2), [("Latzug", "Lats", [(60, 10)] * 4)], secondaries=("Upper Back", "Biceps Short Head"))
    item = by_rule(engine.set_bookings(snapshot(sessions=[s]), {}), "R-SATZ")[0]
    sets = {m["muscle"]: m["sets"] for m in item.inputs["muscles"]}
    assert sets == {"Rücken": 4.0, "Bizeps": 2.0}
    assert close(item.funken, week(4) + week(2), 0.1)


# ── R-PR ─────────────────────────────────────────────────────────────────────────

def test_e1rm():
    assert close(rules.e1rm(60, 5), 70.0)
    assert rules.e1rm(60, 1) == 60
    assert rules.e1rm(50, 13) is None
    assert rules.e1rm(0, 5) is None


def test_pr_examples():
    assert close(rules.pr_funken(70.0, 68.0, lifetime_index=9, gap_days=3, n_month=0).funken, 11.8)
    assert close(rules.pr_funken(70.0, 68.0, lifetime_index=9, gap_days=3, n_month=3).funken, 23.5)
    assert close(rules.pr_funken(28.3, 26.2, lifetime_index=9, gap_days=2, n_month=1).funken, 26.7)
    assert close(rules.pr_funken(44.3, 43.15, lifetime_index=3, gap_days=2, n_month=2).funken, 17.7, 0.4)


def test_pr_burn_in_reentry_cap():
    assert rules.pr_funken(117, 111, lifetime_index=1, gap_days=4, n_month=1).reason == "einbrennen"
    assert rules.pr_funken(113.5, 110.2, lifetime_index=5, gap_days=96, n_month=0).reason == "wiedereinstieg"
    assert rules.pr_funken(106, 100, lifetime_index=9, gap_days=1, n_month=9).funken == 40
    assert rules.pr_funken(200, 100, lifetime_index=9, gap_days=1, n_month=9).funken == 20   # far beyond: half


def test_pr_bell_beyond_eight_percent():
    def funken(delta: float) -> float:
        return rules.pr_funken(100 * (1 + delta), 100, lifetime_index=9, gap_days=3, n_month=3).funken
    assert close(funken(0.025), 20.0) and funken(0.05) == funken(0.08) == 40
    assert close(funken(0.167), 26.1) and close(funken(0.19), 23.0, 0.1)
    values = [funken(d / 100) for d in range(8, 31)]
    assert all(a >= b for a, b in zip(values, values[1:])) and min(values) >= 20


def test_pr_splitting_below_cap_is_neutral():
    split = (rules.pr_funken(102, 100, lifetime_index=9, gap_days=3, n_month=3).funken
             + rules.pr_funken(104.04, 102, lifetime_index=9, gap_days=3, n_month=3).funken)
    whole = rules.pr_funken(104.04, 100, lifetime_index=9, gap_days=3, n_month=3).funken
    assert abs(split - whole) / whole < 0.03


# ── D ────────────────────────────────────────────────────────────────────────────

def test_difficulty_table():
    values = [round(rules.difficulty(2000, 2000 + gap, 90, phase), 2) for gap, phase in
              ((200, "ueberschuss"), (400, "ueberschuss"), (-200, "defizit"), (-500, "defizit"))]
    assert values == [1.18, 1.29, 1.35, 1.66]
    assert round(rules.difficulty(1999, 1500, 63.4, "defizit"), 2) == 1.66


def test_difficulty_guards():
    assert rules.difficulty(2000, 2200, 70, "defizit") == 1.0          # goal contradicts phase
    assert rules.difficulty(None, 1500, 63, "defizit") == 1.0          # no estimate yet
    assert rules.difficulty(2000, 2000, 70, "halten") == 1.0
    capped = rules.difficulty(2000, 800, 63.4, "defizit")
    assert capped == rules.difficulty(2000, 2000 - 63.4 * 11, 63.4, "defizit")


def test_pr_phase_factor():
    assert rules.pr_phase_factor(2000, 1500, 63.4, "defizit") == rules.difficulty(2000, 1500, 63.4, "defizit")
    assert rules.pr_phase_factor(2000, 2000, 70, "halten") == 1.0
    assert rules.pr_phase_factor(None, 2300, 70, "ueberschuss") == 1.0
    assert rules.pr_phase_factor(3000, 2900, 70, "ueberschuss") == 1.0              # goal against the phase
    small, big, dirty = (rules.pr_phase_factor(3000, 3000 + gap, 80, "ueberschuss") for gap in (200, 500, 1000))
    assert round(small, 2) == 0.80 and round(big, 2) == 0.66 and dirty < big < small < 1   # no healthy-pace cap
    # without an estimate the weight goal's pace stands in: 75.7 → 82 kg in 112 days at 2850 kcal ≈ +433 kcal
    implied = rules.implied_tdee(2850, 75.7, 82.0, 112)
    assert close(implied, 2850 - 433.1, 0.5) and round(rules.pr_phase_factor(implied, 2850, 75.7, "ueberschuss"), 2) == 0.65
    assert rules.implied_tdee(2850, 75.7, 82.0, 0) is None and rules.implied_tdee(None, 75.7, 82.0, 30) is None
    assert rules.pr_funken(102, 100, lifetime_index=9, gap_days=3, n_month=3, p=0.5).funken == \
        0.5 * rules.pr_funken(102, 100, lifetime_index=9, gap_days=3, n_month=3).funken


# ── R-KCAL / R-PROT ──────────────────────────────────────────────────────────────

def test_kcal_example_and_band():
    assert close(rules.kcal_funken(1668, 1600, "defizit", 1.57).funken, 47.1)
    assert rules.kcal_funken(1500, 1500, "defizit", 1).funken == 30


def test_kcal_under_falls_faster_and_starving_is_zero():
    assert rules.kcal_funken(1250, 1500, "defizit", 1.66).funken < 2
    assert rules.kcal_funken(1190, 1500, "defizit", 1).funken == 0
    under = rules.kcal_funken(1500 * 0.833, 1500, "defizit", 1).funken
    over = rules.kcal_funken(1500 * 1.117, 1500, "defizit", 1).funken
    assert under < over


def test_kcal_edge_jump_is_the_yes_part():
    inside = rules.kcal_funken(1500 * 1.05, 1500, "defizit", 1).funken
    outside = rules.kcal_funken(1500 * 1.0501, 1500, "defizit", 1).funken
    assert close(inside - outside, 10, 0.1)


def test_protein():
    funken, target, _ = rules.protein_funken(138, 140, 63.4)
    assert close(target, 139.5) and close(funken, 19.8)
    assert rules.protein_funken(141, 140, 63.4)[0] == 30
    assert rules.protein_funken(2.2 * 75, 300, 75)[0] == 30          # absurd goal counts as 2.2 g/kg
    assert rules.protein_funken(0.7 * 165, 165, 75.7)[0] < 0.5


# ── R-WIEG / R-TREND / R-MEIL ────────────────────────────────────────────────────

def test_weigh_and_joker():
    assert [round(rules.weigh_funken(s), 1) for s in (0, 7, 30, 255)] == [5.0, 6.7, 9.2, 14.1]
    monday = date(2026, 12, 7)
    s = rules.streaks([monday + timedelta(days=k) for k in (0, 1, 2, 4, 5, 6)])
    assert s[monday + timedelta(days=6)] == 5
    s = rules.streaks([monday + timedelta(days=k) for k in (0, 2, 4)])
    assert s[monday + timedelta(days=4)] == 0


def test_trend_example_and_smoothness():
    result = rules.trend_funken(-0.39, -0.24, 0.0, 63.4, None)
    assert close(result.t, 0.55, 0.02)
    values = [rules.trend_funken(0.39, a / 100, 0, 75.7, None).funken for a in range(20, 80)]
    assert max(abs(x - y) for x, y in zip(values, values[1:])) < 8
    assert rules.trend_funken(-0.372, -0.70, 0, 63.4, None).funken < 1
    assert rules.trend_funken(-0.39, 0.1, 0, 63.4, None).funken == 0
    assert close(rules.trend_funken(-0.39, -0.39, 0.39, 63.4, None).c, 0.5)


# ── temperature, front, lane ─────────────────────────────────────────────────────

def heat_of_weekly(per_week: float, days: int = 400) -> float:
    return sum(per_week / 7 * rules.decay(days - 1 - d) for d in range(days))


def test_temperature_scale():
    assert 720 <= rules.temperature(heat_of_weekly(600)) <= 780
    assert rules.temperature(heat_of_weekly(1120)) < 1538
    assert rules.temperature(heat_of_weekly(1400)) == 1538


def test_sick_week_recovers():
    # The front compares the last 7 days: a week off empties it, a week back fills it again.
    def window(skip: bool, day: int) -> float:
        return sum(600 / 7 for d in range(day - 6, day + 1) if not (skip and 0 <= d < 7))
    shares = [round(100 * rules.front_share(window(True, t), window(False, t))) for t in (3, 6, 10, 13)]
    assert shares == [30, 0, 36, 50]
    assert rules.leader(0.519) is None and rules.leader(0.52) == "a" and rules.leader(0.48) == "b" and rules.leader(0.49) is None


def test_front_ignores_the_training_rhythm():
    """Same Funken per week, different days and frequency: the 7-day window always stands at 50 %."""
    from app.services.feuerprobe import ledger

    def sums(weekdays: set[int], funken: float) -> list[tuple[date, float, bool]]:
        start = date(2026, 1, 5)   # a Monday
        return [(start + timedelta(days=i), funken, False) for i in range(70) if i % 7 in weekdays]

    pairs = [(sums({0, 2, 4}, 100), sums({1, 3, 5}, 100)), (sums({0, 2, 4}, 100), sums({2, 4, 6}, 100)),
             (sums({0}, 300), sums({0, 2, 4}, 100)), (sums({0}, 300), sums({3}, 300))]
    for a, b in pairs:
        for i in range(14, 70):
            day = date(2026, 1, 5) + timedelta(days=i)
            assert rules.leader(rules.front_share(ledger.window_at(a, day), ledger.window_at(b, day))) is None
    more = sums({0, 2, 4}, 110)
    day = date(2026, 2, 20)
    assert rules.leader(rules.front_share(ledger.window_at(more, day), ledger.window_at(sums({1, 3, 5}, 100), day))) == "a"


def test_lane_examples():
    robert, matti = rules.relative_strength(70.0, 63.4), rules.relative_strength(79.3, 75.7)
    assert round(robert, 2) == 4.34 and round(matti, 2) == 4.37
    assert close(rules.e1rm_needed(matti, 63.4), 71.1, 0.1)
    assert rules.takes_lane(rules.relative_strength(rules.e1rm(60, 6), 63.4), matti)
    assert not rules.takes_lane(rules.relative_strength(rules.e1rm(62.5, 4), 63.4), matti)


def test_rank():
    assert rules.rank(0)["name"] == "Lehrling"
    assert rules.rank(5000)["name"] == "Geselle"
    assert rules.rank(4999)["to_next"] == 1


# ── engine on synthetic data ─────────────────────────────────────────────────────

UTC = timezone.utc


def session(sid: str, day: date, exercises: list[tuple[str, str, list[tuple[float, int]]]], minutes: int = 60,
            secondaries: tuple[str, ...] = ()) -> SessionRow:
    start = datetime(day.year, day.month, day.day, 16, 0, tzinfo=UTC)
    return SessionRow(sid, f"Einheit {sid}", start, start + timedelta(minutes=minutes), day, tuple(
        ExerciseRow(f"{sid}-{i}", f"{name}|-", name, "barbell", muscle, secondaries,
                    tuple(SetRow("working", w, r) for w, r in sets))
        for i, (name, muscle, sets) in enumerate(exercises)))


def snapshot(**kw) -> Snapshot:
    base = dict(user_id="u", start_on=date(2026, 12, 1), today=date(2026, 12, 10), settled_until=date(2026, 12, 9),
                sessions=[], nutrition={}, weights={}, goals=[], weight_goal=None, tdee_points=[])
    base.update(kw)
    return Snapshot(**base)


def by_rule(items, rule):
    return [i for i in items if i.rule == rule]


def test_engine_sets_and_prs_with_burn_in():
    sessions = [session(f"s{i}", date(2026, 11, 24) + timedelta(days=3 * i), [("Bank", "Chest", [(60, 5 + i)])]) for i in range(6)]
    items = engine.expected_bookings(snapshot(sessions=sessions))
    sets = by_rule(items, "R-SATZ")
    assert [s.day for s in sets] == [s.day for s in sessions if s.day >= date(2026, 12, 1)]
    prs = [p for p in by_rule(items, "R-PR") if p.funken > 0]
    assert prs, "PRs after the burn-in must earn Funken"
    assert all(p.day >= date(2026, 12, 1) for p in prs)


def test_engine_duplicate_session_suspended_and_retro_marked():
    d = date(2026, 12, 3)
    a = session("a", d, [("Bank", "Chest", [(60, 5)] * 3)])
    b = SessionRow("b", "Kopie", a.started_at + timedelta(minutes=5), a.completed_at + timedelta(minutes=5), d, a.exercises)
    retro = session("r", date(2026, 12, 4), [("Beinpresse", "Quadriceps", [(100, 10)] * 16)], minutes=5)
    items = {i.key: i for i in engine.expected_bookings(snapshot(sessions=[a, b, retro]))}
    assert items["satz:b"].funken == 0 and "ausgesetzt" in items["satz:b"].flags
    assert items["satz:a"].funken > 0
    assert "nachgetragen" in items["satz:r"].flags and items["satz:r"].funken > 0


def test_engine_nutrition_settlement_and_tracking():
    nutrition = {date(2026, 12, 9): NutritionDayRow(date(2026, 12, 9), 1668, 138, 10),
                 date(2026, 12, 8): NutritionDayRow(date(2026, 12, 8), 600, 40, 2),
                 date(2026, 12, 10): NutritionDayRow(date(2026, 12, 10), 900, 60, 3)}
    goals = [GoalRow(date(2026, 11, 1), 1600, 140)]
    weights = {date(2026, 11, 10) + timedelta(days=k): [64.0 - 0.03 * k] for k in range(30)}
    wg = WeightGoalRow(60.0, date(2027, 2, 7), date(2026, 11, 22))
    items = {i.key: i for i in engine.expected_bookings(snapshot(nutrition=nutrition, goals=goals, weights=weights, weight_goal=wg,
                                                                 tdee_points=[(date(2026, 11, 1), 2000.0)]))}
    assert items["track:2026-12-10"].provisional and items["track:2026-12-10"].funken == 5
    assert items["track:2026-12-08"].funken == 0 and "verfallen" in items["track:2026-12-08"].reason
    assert items["kcal:2026-12-09"].funken > 30           # in the band, times D > 1
    assert "kcal:2026-12-10" not in items                  # not settled yet
    assert "kcal:2026-12-08" not in items                  # incomplete day is not judged


def test_engine_weight_outlier_keeps_weigh_funken():
    weights = {date(2026, 11, 1) + timedelta(days=k): [63.5] for k in range(38)}
    weights[date(2026, 12, 5)] = [66.0]
    items = {i.key: i for i in engine.expected_bookings(snapshot(weights=weights))}
    line = items["wieg:2026-12-05"]
    assert line.funken > 5 and "nicht im Trend" in line.flags


def test_engine_milestones_start_from_trend_not_profile():
    weights = {date(2026, 11, 1) + timedelta(days=k): [75.7] for k in range(39)}
    wg = WeightGoalRow(82.0, date(2027, 3, 31), date(2026, 12, 7))
    items = engine.expected_bookings(snapshot(weights=weights, weight_goal=wg))
    assert by_rule(items, "R-MEIL") == []


# ── ledger on SQLite ─────────────────────────────────────────────────────────────

def test_ledger_reconcile_is_append_only_and_idempotent():
    import uuid

    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from app.database import Base
    from app.models import FeuerprobeBooking
    from app.services.feuerprobe import ledger

    eng = create_engine("sqlite://")
    Base.metadata.create_all(eng, tables=[Base.metadata.tables["feuerprobe_bookings"]])
    db = sessionmaker(bind=eng)()
    user = uuid.uuid4()
    day = date(2026, 12, 9)

    def item(key, funken, **kw):
        return engine.Expected(key=key, rule="R-SATZ", day=day, funken=funken, source_type="einheit", **kw)

    first = ledger.reconcile(db, user, [item("satz:a", 20.0), item("satz:b", 0.0)])
    assert [(l.kind, l.funken) for l in first] == [("regel", 20.0), ("regel", 0.0)]
    assert ledger.reconcile(db, user, [item("satz:a", 20.0), item("satz:b", 0.0)]) == []
    changed = ledger.reconcile(db, user, [item("satz:a", 15.0), item("satz:b", 0.0, flags=["ausgesetzt"])])
    assert [(l.kind, l.funken) for l in changed] == [("korrektur", -5.0), ("info", 0.0)]
    gone = ledger.reconcile(db, user, [item("satz:b", 0.0, flags=["ausgesetzt"])])
    assert [(l.kind, l.funken) for l in gone] == [("storno", -15.0)]
    total = sum(l.funken for l in db.query(FeuerprobeBooking).all())
    assert total == 0
    nets = ledger.net_by_key(db, user)
    first_line = db.query(FeuerprobeBooking).order_by(FeuerprobeBooking.id).first()
    assert ledger.status(first_line, day, nets) == "storniert"


# ── courts, lanes, orders (pure parts) ───────────────────────────────────────────

def test_court_periods_match_the_concept():
    from app.services.feuerprobe import courts
    periods = courts.zwischen_periods(date(2026, 12, 8), date(2027, 1, 10))
    assert periods[0] == (date(2026, 12, 8), date(2026, 12, 20))          # the first period starts with the duel
    assert periods[1] == (date(2026, 12, 21), date(2027, 1, 3))
    assert courts.first_verdict_monday(date(2026, 12, 7)) == date(2026, 12, 21)   # a Monday start: "after" is strict


def test_draw_one_card_per_stack_and_pause():
    from app.services.feuerprobe import courts
    previous = []
    for _ in range(30):
        cards, nonce, seal = courts.draw(previous)
        assert len(cards) == 5 and len({courts.BY_ID[c].stack for c in cards}) == 5
        assert not set(cards) & set(previous)
        assert courts.seal_of(cards, nonce) == seal and courts.seal_of(list(reversed(cards)), nonce) != seal
        previous = cards
    assert len(courts.CARDS) == 25 and all(sum(c.stack == s for c in courts.CARDS) == 5 for s in courts.STACKS)


def test_verdict_guards():
    from app.services.feuerprobe import courts
    cards = ["durchzug", "takt", "reines_erz", "biss", "sorgfalt"]
    answer = {"verdicts": [
        {"card": "durchzug", "level": 3, "evidence": ["T1"], "reason": "a"},
        {"card": "takt", "level": 3, "evidence": ["T1", "T2"], "reason": "b"},
        {"card": "reines_erz", "level": 2, "evidence": ["N9999"], "reason": "c"},
        {"card": "biss", "level": 7, "evidence": ["T2"], "reason": "d"},
        {"card": "sorgfalt", "level": -2, "evidence": [], "reason": "e"},
    ], "line": "x"}
    result = courts.validate_verdict(answer, cards, {"T1", "T2"}, "zwischen")
    levels = {c["card"]: c["level"] for c in result["cards"]}
    assert sum(1 for v in levels.values() if v == 3) == 1
    assert levels["reines_erz"] == 0 and levels["sorgfalt"] == 0
    try:
        courts.validate_verdict({"verdicts": answer["verdicts"][:4]}, cards, {"T1"}, "zwischen")
        raise AssertionError("a missing card must be rejected")
    except ValueError:
        pass


def test_court_funken_with_d_only_where_marked():
    from types import SimpleNamespace

    from app.services.feuerprobe import courts
    court = SimpleNamespace(kind="zwischen")
    verdict = {"cards": [{"card": "punktlandung", "level": 2, "evidence": ["N1"], "reason": "", "note": None},
                         {"card": "takt", "level": 2, "evidence": ["T1"], "reason": "", "note": None}]}
    scored = {c["card"]: c["funken"] for c in courts.score(court, verdict, 1.5)}
    assert scored == {"punktlandung": 30.0, "takt": 20.0}


def test_month_helpers_and_lane_kind():
    from app.services.feuerprobe import lanes
    assert lanes.month_end(date(2027, 2, 10)) == date(2027, 2, 28)
    assert lanes.months_between(date(2026, 11, 20), date(2027, 1, 2)) == [date(2026, 11, 1), date(2026, 12, 1), date(2027, 1, 1)]
    assert lanes.lane_kind("barbell", "Schrägbank", "x|-") == "langhantel"
    assert lanes.lane_kind("other", "SZ-Curl", "x|-") == "langhantel"
    assert lanes.lane_kind("dumbbell", "Incline Curl", "x|-") == "kurzhantel"
    assert lanes.lane_kind("barbell", "Multipresse", "x|profil") is None
    assert lanes.lane_kind("cable", "Pushdown", "x|-") is None


def test_order_pick_prefers_coin_flip():
    from app.services.feuerprobe import orders
    drafts = [orders.Draft("ernaehrung", "a", {}, "", 1.0), orders.Draft("ernaehrung", "b", {}, "", 0.5),
              orders.Draft("ernaehrung", "c", {}, "", None)]
    assert orders._pick(drafts, None, date(2026, 12, 7)).template == "b"
    drafts[1].rate = 0.25
    drafts[0].rate = 0.75
    assert orders._pick(drafts, "a", date(2026, 12, 7)).template == "b"     # tie → not last week's template


def test_first_scoring_day_is_after_the_next_abstich():
    from datetime import datetime

    from app.services.feuerprobe import data
    assert data.first_scoring_day(datetime(2026, 12, 8, 20, 0, tzinfo=data.BERLIN)) == date(2026, 12, 9)
    assert data.first_scoring_day(datetime(2026, 12, 9, 2, 0, tzinfo=data.BERLIN)) == date(2026, 12, 9)
    assert data.first_scoring_day(datetime(2026, 12, 9, 5, 0, tzinfo=data.BERLIN)) == date(2026, 12, 10)


if __name__ == "__main__":
    failures = 0
    tests = [(name, fn) for name, fn in sorted(globals().items()) if name.startswith("test_") and callable(fn)]
    for name, fn in tests:
        try:
            fn()
            print(f"ok    {name}")
        except Exception as error:  # noqa: BLE001
            failures += 1
            print(f"FAIL  {name}: {error!r}")
    print(f"\n{len(tests) - failures}/{len(tests)} passed")
    sys.exit(1 if failures else 0)
