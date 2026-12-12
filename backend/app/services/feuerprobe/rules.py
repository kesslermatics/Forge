"""Feuerprobe scoring rules: every formula of docs/feuerprobe-konzept.md (v5.1) as a pure function.

Nothing here touches the database. ``engine`` feeds these functions with a user's data and turns
the results into Zunftbuch bookings; the tests check every rule against the examples of the concept.
Each rule has an ID and a version; a change to a formula must raise the version (and the concept).
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date, timedelta

from app.services import muscles

# ── rule catalogue ───────────────────────────────────────────────────────────────

RULES: dict[str, int] = {
    "R-SATZ": 2, "R-PR": 2, "R-TRACK": 1, "R-KCAL": 2, "R-PROT": 1, "R-WIEG": 1,
    "R-TREND": 2, "R-MEIL": 2, "R-AUFTRAG": 1, "R-BAHN": 1, "R-PLAUS": 2,
    "G-ZWISCHEN": 1, "G-MONAT": 1,
}


def rule_label(rule: str) -> str:
    return f"{rule} v{RULES[rule]}"


# ── R-SATZ: sets on the weekly volume curve of each muscle group ─────────────────

SET_MAX = 60.0                # what a muscle group can bring in one week, approached but never reached
SECONDARY_WEIGHT = muscles.SECONDARY_WEIGHT


def set_curve(sets: float) -> float:
    """Funken a muscle group has earned at ``sets`` weekly sets: 60 · (1 − e^(−sets / 8))."""
    return SET_MAX * muscles.volume_share(sets)


def set_funken(counter_before: float, weight: float) -> float:
    """Funken of one set worth ``weight`` (1 primary group, ½ other group) at the group's weekly counter."""
    return set_curve(counter_before + weight) - set_curve(counter_before)


# ── R-PR: personal records ───────────────────────────────────────────────────────

PR_BASE = 20.0
PR_STEP = 0.025          # +2.5 % e1RM = M 1, linear up to the cap: splitting a record never pays
PR_M_CAP = 2.0
PR_PEAK = 0.08           # up to +8 % the full curve counts
PR_FALL = 0.08           # beyond it the curve falls off like a bell ...
PR_FLOOR = 0.5           # ... but never below half: one dumbbell step (12 → 14 kg = +17 %) is real progress
BURN_IN_SESSIONS = 3     # the first three training days of an exercise only set the base
REENTRY_DAYS = 28
PR_MAX_REPS = 12


def e1rm(weight: float | None, reps: int | None) -> float | None:
    """Epley estimate of the one-rep max; only sets with 1-12 reps and a positive weight."""
    if weight is None or reps is None or weight <= 0 or not 1 <= reps <= PR_MAX_REPS:
        return None
    return float(weight) if reps == 1 else weight * (1 + reps / 30)


def pr_m(delta: float) -> float:
    """M = min(2, Δ / 2.5 %) · (½ + ½ · e^(−((Δ − 8 %)⁺ / 8 %)²)).

    Linear up to the cap at +5 %, so two small records pay exactly what one big one does; beyond +8 %
    (three reps more at once, a jump that rarely is pure progress) it falls back to at most half.
    """
    if delta <= 0:
        return 0.0
    rise = min(PR_M_CAP, delta / PR_STEP)
    over = max(0.0, delta - PR_PEAK) / PR_FALL
    return rise * (PR_FLOOR + (1 - PR_FLOOR) * math.exp(-over * over))


@dataclass(frozen=True)
class PrResult:
    funken: float
    reason: str              # rekord | einbrennen | wiedereinstieg | vor_start | kein_rekord
    delta: float | None
    e: float | None
    m: float | None
    p: float | None = None


def pr_funken(best_today: float, base: float | None, *, lifetime_index: int, gap_days: int | None,
              n_month: int, before_start: bool = False, p: float = 1.0) -> PrResult:
    """PR-Funken = 20 · E · M · P.

    ``lifetime_index`` counts the earlier training days of this exercise (0 = first ever),
    ``gap_days`` the days since the last one, ``n_month`` the earlier training days in this month,
    ``p`` the phase factor of the day (``pr_phase_factor``).
    """
    delta = best_today / base - 1 if base else None
    if base is None or lifetime_index < BURN_IN_SESSIONS:
        return PrResult(0.0, "einbrennen", delta, None, None)
    if gap_days is not None and gap_days > REENTRY_DAYS:
        return PrResult(0.0, "wiedereinstieg", delta, None, None)
    if before_start:
        return PrResult(0.0, "vor_start", delta, None, None)
    if best_today <= base:
        return PrResult(0.0, "kein_rekord", delta, None, None)
    e = 0.5 + 0.5 * min(1.0, n_month / 3)
    m = pr_m(delta)
    return PrResult(PR_BASE * e * m * p, "rekord", delta, e, m, p)


# ── D: difficulty from the gap between expenditure and goal ──────────────────────

D_SCALE = 0.125
D_A = {"defizit": 0.6, "ueberschuss": 0.3}
MAX_DEFICIT_PER_KG = 11.0     # ≈ 1 % body weight per week
MAX_SURPLUS_PER_KG = 5.5      # ≈ 0.5 % body weight per week


def difficulty(tdee: float | None, target_kcal: float | None, body_kg: float | None, phase: str) -> float:
    """D = 1 + a · ln(1 + r / 12.5 %), r = |gap| / expenditure, gap capped at the healthy pace."""
    if tdee is None or target_kcal is None or body_kg is None or tdee <= 0 or phase not in D_A:
        return 1.0
    gap = tdee - target_kcal
    if phase == "defizit":
        if gap <= 0:
            return 1.0           # the goal contradicts the phase
        gap = min(gap, body_kg * MAX_DEFICIT_PER_KG)
    else:
        if gap >= 0:
            return 1.0
        gap = min(-gap, body_kg * MAX_SURPLUS_PER_KG)
    return 1 + D_A[phase] * math.log(1 + (gap / tdee) / D_SCALE)


PR_A = 0.6                    # the PR factor's slope, in deficit and surplus alike
KCAL_PER_KG = 7700.0


def implied_tdee(target_kcal: float | None, body_kg: float | None, target_kg: float | None, days_left: int | None) -> float | None:
    """The expenditure the weight goal implies: the goal's pace (kg per day × 7700) is the gap to the calorie goal.

    Only a stand-in for the PR factor while no estimate from tracking exists yet.
    """
    if target_kcal is None or body_kg is None or target_kg is None or not days_left or days_left <= 0:
        return None
    return target_kcal - (target_kg - body_kg) / days_left * KCAL_PER_KG


def pr_phase_factor(tdee: float | None, target_kcal: float | None, body_kg: float | None, phase: str) -> float:
    """P: how hard a record is to come by in the day's phase.

    In a deficit records are hard: P = D (the same curve and cap as for calories). In a surplus they
    come easier the more one eats: P = 1 : (1 + 0.6 · ln(1 + r / 12.5 %)), without the healthy-pace cap,
    so a dirty bulk keeps falling. Holding, a goal against the phase or no estimate: P = 1.
    """
    if phase == "defizit":
        return difficulty(tdee, target_kcal, body_kg, phase)
    if phase != "ueberschuss" or tdee is None or target_kcal is None or tdee <= 0:
        return 1.0
    gap = target_kcal - tdee
    if gap <= 0:
        return 1.0
    return 1 / (1 + PR_A * math.log(1 + (gap / tdee) / D_SCALE))


# ── R-KCAL ───────────────────────────────────────────────────────────────────────

KCAL_BANDS = {"defizit": (-0.10, 0.05), "ueberschuss": (-0.05, 0.10), "halten": (-0.07, 0.07)}
KCAL_WIDTH_OVER = 0.07
KCAL_WIDTH_UNDER = 0.035
KCAL_STARVE_SHARE = 0.8
COMPLETE_DAY_KCAL = 1000.0


@dataclass(frozen=True)
class KcalResult:
    funken: float
    deviation: float
    in_band: bool
    s: float
    distance: float


def kcal_funken(intake: float, target: float, phase: str, d: float) -> KcalResult:
    """In the band: (10 + 20) · D. Outside: 20 · exp(−(x / w)²) · D, w = 7 % above, 3.5 % below."""
    deviation = (intake - target) / target
    lo, hi = KCAL_BANDS.get(phase, KCAL_BANDS["halten"])
    if intake < COMPLETE_DAY_KCAL or intake < KCAL_STARVE_SHARE * target:
        return KcalResult(0.0, deviation, False, 0.0, max(lo - deviation, 0.0))
    if lo <= deviation <= hi:
        return KcalResult(d * 30.0, deviation, True, 1.0, 0.0)
    distance, width = (lo - deviation, KCAL_WIDTH_UNDER) if deviation < lo else (deviation - hi, KCAL_WIDTH_OVER)
    s = math.exp(-(distance / width) ** 2)
    return KcalResult(d * 20.0 * s, deviation, False, s, distance)


# ── R-PROT ───────────────────────────────────────────────────────────────────────

PROTEIN_MIN_PER_KG = 1.6
PROTEIN_MAX_PER_KG = 2.2
PROTEIN_WIDTH = 0.12


def effective_protein_goal(goal: float, body_kg: float | None) -> float:
    if body_kg is None:
        return goal
    return min(max(goal, PROTEIN_MIN_PER_KG * body_kg), PROTEIN_MAX_PER_KG * body_kg)


def protein_funken(protein: float, goal: float, body_kg: float | None) -> tuple[float, float, float]:
    """Returns (funken, effective goal, shortfall share). Reached: 30, else 20 · exp(−(x / 12 %)²)."""
    target = effective_protein_goal(goal, body_kg)
    if protein >= target:
        return 30.0, target, 0.0
    shortfall = (target - protein) / target
    return 20.0 * math.exp(-(shortfall / PROTEIN_WIDTH) ** 2), target, shortfall


# ── R-WIEG ───────────────────────────────────────────────────────────────────────

def weigh_funken(streak_before: int) -> float:
    """5 · (1 + 0.5 · ln(1 + s / 7)), s = days in a row before today."""
    return 5.0 * (1 + 0.5 * math.log(1 + streak_before / 7))


def streaks(days: list[date], jokers_per_week: int = 1) -> dict[date, int]:
    """Streak (weigh-in days before this one) for every weigh-in day.

    One missed day per ISO week is forgiven; a second missed day in the same week breaks the streak.
    """
    out: dict[date, int] = {}
    streak = 0
    previous: date | None = None
    used: dict[tuple[int, int], int] = {}
    for day in sorted(set(days)):
        if previous is None:
            streak = 0
        else:
            missed = (day - previous).days - 1
            unbroken = True
            for offset in range(1, missed + 1):
                week = (previous + timedelta(days=offset)).isocalendar()[:2]
                if used.get(week, 0) < jokers_per_week:
                    used[week] = used.get(week, 0) + 1
                else:
                    unbroken = False
            streak = streak + 1 if unbroken else 0
        out[day] = streak
        previous = day
    return out


# ── R-TREND ──────────────────────────────────────────────────────────────────────

TREND_BASE = 60.0
TREND_WIDTH_SLOW = 0.5
TREND_WIDTH_FAST = 0.3
HEALTHY_LOSS_SHARE = 0.01
HEALTHY_GAIN_SHARE = 0.005
KCAL_PER_KG = 7700.0


@dataclass(frozen=True)
class TrendResult:
    funken: float
    target_pace: float       # kg/week the goal needs, capped at the healthy pace
    q: float
    t: float
    c: float
    d: float


def trend_funken(required_pace: float, actual_pace: float, sigma: float, body_kg: float,
                 tdee: float | None) -> TrendResult | None:
    """Trend-Funken = 60 · D · T · c; paces in kg/week (negative = loss)."""
    healthy = (HEALTHY_LOSS_SHARE if required_pace < 0 else HEALTHY_GAIN_SHARE) * body_kg
    pace = math.copysign(min(abs(required_pace), healthy), required_pace)
    if abs(pace) < 1e-6:
        return None
    q = actual_pace / pace
    if q <= 0:
        t = 0.0
    else:
        t = math.exp(-((q - 1) / (TREND_WIDTH_SLOW if q <= 1 else TREND_WIDTH_FAST)) ** 2)
    c = 1 / (1 + (sigma / abs(pace)) ** 2)
    d = 1.0
    if tdee:
        gap = abs(pace) * KCAL_PER_KG / 7
        phase = "defizit" if pace < 0 else "ueberschuss"
        d = difficulty(tdee, tdee - gap if pace < 0 else tdee + gap, body_kg, phase)
    return TrendResult(TREND_BASE * d * t * c, pace, q, t, c, d)


# ── R-MEIL ───────────────────────────────────────────────────────────────────────

MILESTONES = ((25, 60.0), (50, 80.0), (75, 100.0), (100, 200.0))


def milestone_share(start: float, target: float, trend: float) -> float:
    if abs(target - start) < 1e-9:
        return 0.0
    return (trend - start) / (target - start)


# ── temperature, front, lead, rank ───────────────────────────────────────────────

HALF_LIFE_DAYS = 7.0
TEMP_SCALE = 0.8
TEMP_START = 20.0
TEMP_MAX = 1538.0
FRONT_WINDOW_DAYS = 7         # the front compares the Funken of the last 7 days: every weekday once, so the rhythm cancels out
LEAD_SHARE = 0.52             # a lead day needs a real lead: about 8 % more Funken in the week
RANKS = ((0, "Lehrling"), (5000, "Geselle"), (15000, "Meister"), (40000, "Altmeister"))
GLOW = ((550, "Dunkelrot"), (750, "Kirschrot"), (850, "Hellrot"), (950, "Orange"), (1050, "Gelb"),
        (1200, "Hellgelb"), (1300, "Weißglut"), (1538, "Schmelzpunkt"))


def decay(age_days: float) -> float:
    return 0.5 ** (max(age_days, 0.0) / HALF_LIFE_DAYS)


def temperature(heat: float) -> float:
    return min(TEMP_MAX, TEMP_START + TEMP_SCALE * max(heat, 0.0))


def glow(temp: float) -> str | None:
    name = None
    for threshold, label in GLOW:
        if temp >= threshold:
            name = label
    return name


def front_share(heat_a: float, heat_b: float) -> float:
    total = heat_a + heat_b
    return 0.5 if total <= 0 else heat_a / total


def leader(share_a: float) -> str | None:
    if share_a >= LEAD_SHARE:
        return "a"
    if share_a <= 1 - LEAD_SHARE:
        return "b"
    return None


def rank(glut: float) -> dict:
    current, nxt = RANKS[0], None
    for index, (threshold, name) in enumerate(RANKS):
        if glut >= threshold:
            current = (threshold, name)
            nxt = RANKS[index + 1] if index + 1 < len(RANKS) else None
    return {"name": current[1], "glut": round(glut, 1), "next_name": nxt[1] if nxt else None,
            "next_at": nxt[0] if nxt else None, "to_next": round(nxt[0] - glut, 1) if nxt else None}


# ── R-BAHN ───────────────────────────────────────────────────────────────────────

ALLOMETRIC = 0.67
LANE_MARGIN = 1.01
LANE_HOLD = 100.0
LANE_TAKE = 20.0
LANE_TAKES_PER_MONTH = 3


def relative_strength(e1rm_kg: float, body_kg: float) -> float:
    return e1rm_kg / body_kg ** ALLOMETRIC


def takes_lane(challenger: float, holder: float) -> bool:
    return challenger > holder * LANE_MARGIN


def e1rm_needed(holder: float, body_kg: float) -> float:
    return holder * LANE_MARGIN * body_kg ** ALLOMETRIC


# ── R-AUFTRAG and courts ─────────────────────────────────────────────────────────

ORDER_FUNKEN = 75.0
COURT_POINTS = {"zwischen": 10.0, "monat": 20.0}
