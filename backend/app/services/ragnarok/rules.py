"""Ragnarök XP rules (docs/spiel-konzept.md, 11.3) and Schmiede stages (11.5) as pure functions.

The curves come from the Feuerprobe without its fairness factors D, E and P: there is no rival to be fair to.
Nothing here touches the database. Every rule has an ID and a version; a change to a formula raises the
version, and the Spielprotokoll books the difference as a correction.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date, timedelta

from app.services import muscles

RULES: dict[str, int] = {"R-SATZ": 1, "R-PR": 1, "R-TRACK": 1, "R-KCAL": 1, "R-PROT": 1, "R-WIEG": 1, "R-TREND": 1, "R-MEIL": 1}
RULE_NAMES = {
    "R-SATZ": "Sätze", "R-PR": "Bestwert", "R-TRACK": "Tracken", "R-KCAL": "Kalorien", "R-PROT": "Protein",
    "R-WIEG": "Wiegen", "R-TREND": "Wochentrend", "R-MEIL": "Meilenstein",
}

# ── R-SATZ: sets on the weekly volume curve of each muscle group ─────────────────

SET_MAX = 60.0


def set_curve(sets: float) -> float:
    """XP a muscle group has earned at ``sets`` weekly sets: 60 · (1 − e^(−sets / 8))."""
    return SET_MAX * muscles.volume_share(sets)


def set_xp(counter_before: float, weight: float) -> float:
    """XP of one set worth ``weight`` (1 primary group, ½ other group) at the group's weekly counter."""
    return set_curve(counter_before + weight) - set_curve(counter_before)


# ── R-PR: personal records ───────────────────────────────────────────────────────

PR_BASE = 20.0
PR_STEP = 0.025          # +2.5 % = M 1, linear up to the cap: splitting a record never pays
PR_M_CAP = 2.0
PR_PEAK = 0.08           # up to +8 % the full curve counts
PR_FALL = 0.08           # beyond it the curve falls off like a bell ...
PR_FLOOR = 0.5           # ... but never below half: one dumbbell step (12 → 14 kg = +17 %) is real progress
BURN_IN_SESSIONS = 3     # the first three training days of an exercise only set the base
REENTRY_DAYS = 28
PLAUS_KG_JUMP = 0.30     # a bigger e1RM jump on a burnt-in lift is suspended
PLAUS_REPS_JUMP = 0.50   # bodyweight lifts move in whole reps, so they may jump further


def pr_m(delta: float) -> float:
    """M = min(2, Δ / 2.5 %) · (½ + ½ · e^(−((Δ − 8 %)⁺ / 8 %)²))."""
    if delta <= 0:
        return 0.0
    rise = min(PR_M_CAP, delta / PR_STEP)
    over = max(0.0, delta - PR_PEAK) / PR_FALL
    return rise * (PR_FLOOR + (1 - PR_FLOOR) * math.exp(-over * over))


@dataclass(frozen=True)
class PrResult:
    xp: float
    reason: str              # rekord | einbrennen | wiedereinstieg | kein_rekord | ausgesetzt
    delta: float | None
    m: float | None


def pr_xp(best_today: float, base: float | None, *, lifetime_index: int, gap_days: int | None, kind: str = "kg") -> PrResult:
    """Bestwert-XP = 20 · M. ``lifetime_index`` counts the earlier training days of this lift (0 = first ever)."""
    delta = best_today / base - 1 if base else None
    if base is None or lifetime_index < BURN_IN_SESSIONS:
        return PrResult(0.0, "einbrennen", delta, None)
    if gap_days is not None and gap_days > REENTRY_DAYS:
        return PrResult(0.0, "wiedereinstieg", delta, None)
    if best_today <= base:
        return PrResult(0.0, "kein_rekord", delta, None)
    m = pr_m(delta)
    if delta > (PLAUS_REPS_JUMP if kind == "reps" else PLAUS_KG_JUMP):
        return PrResult(0.0, "ausgesetzt", delta, m)
    return PrResult(PR_BASE * m, "rekord", delta, m)


# ── R-TRACK, R-KCAL, R-PROT ──────────────────────────────────────────────────────

TRACK_XP = 5.0
COMPLETE_DAY_KCAL = 1000.0
KCAL_BANDS = {"defizit": (-0.10, 0.05), "ueberschuss": (-0.05, 0.10), "halten": (-0.07, 0.07)}
KCAL_WIDTH_OVER = 0.07
KCAL_WIDTH_UNDER = 0.035
KCAL_STARVE_SHARE = 0.8


@dataclass(frozen=True)
class KcalResult:
    xp: float
    deviation: float
    in_band: bool
    s: float
    distance: float


def kcal_band(phase: str) -> tuple[float, float]:
    return KCAL_BANDS.get(phase, KCAL_BANDS["halten"])


def kcal_xp(intake: float, target: float, phase: str) -> KcalResult:
    """In the band 30; outside 20 · exp(−(x / w)²), w = 7 % above, 3.5 % below; under 80 % of the goal 0."""
    deviation = (intake - target) / target
    lo, hi = kcal_band(phase)
    if intake < COMPLETE_DAY_KCAL or intake < KCAL_STARVE_SHARE * target:
        return KcalResult(0.0, deviation, False, 0.0, max(lo - deviation, 0.0))
    if lo <= deviation <= hi:
        return KcalResult(30.0, deviation, True, 1.0, 0.0)
    distance, width = (lo - deviation, KCAL_WIDTH_UNDER) if deviation < lo else (deviation - hi, KCAL_WIDTH_OVER)
    s = math.exp(-(distance / width) ** 2)
    return KcalResult(20.0 * s, deviation, False, s, distance)


PROTEIN_MIN_PER_KG = 1.6
PROTEIN_MAX_PER_KG = 2.2
PROTEIN_WIDTH = 0.12


def protein_goal(goal: float, body_kg: float | None) -> float:
    """The protein goal that counts: the user's own, held between 1.6 and 2.2 g per kg."""
    if body_kg is None:
        return goal
    return min(max(goal, PROTEIN_MIN_PER_KG * body_kg), PROTEIN_MAX_PER_KG * body_kg)


def protein_xp(protein: float, goal: float, body_kg: float | None) -> tuple[float, float, float]:
    """(XP, goal that counts, shortfall share). Reached: 30, else 20 · exp(−(x / 12 %)²)."""
    target = protein_goal(goal, body_kg)
    if protein >= target:
        return 30.0, target, 0.0
    shortfall = (target - protein) / target
    return 20.0 * math.exp(-(shortfall / PROTEIN_WIDTH) ** 2), target, shortfall


# ── R-WIEG ───────────────────────────────────────────────────────────────────────

def weigh_xp(streak_before: int) -> float:
    """5 · (1 + 0.5 · ln(1 + s / 7)), s = weigh-in days in a row before this one."""
    return 5.0 * (1 + 0.5 * math.log(1 + streak_before / 7))


def streaks(days: list[date], jokers_per_week: int = 1) -> dict[date, int]:
    """Streak (weigh-in days before this one) for every weigh-in day; one missed day per ISO week is forgiven."""
    out: dict[date, int] = {}
    streak = 0
    previous: date | None = None
    used: dict[tuple[int, int], int] = {}
    for day in sorted(set(days)):
        if previous is None:
            streak = 0
        else:
            unbroken = True
            for offset in range(1, (day - previous).days):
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


@dataclass(frozen=True)
class TrendResult:
    xp: float
    target_pace: float       # kg/week the goal needs, capped at the healthy pace
    q: float
    t: float
    c: float


def trend_xp(required_pace: float, actual_pace: float, sigma: float, body_kg: float) -> TrendResult | None:
    """60 · T · c; paces in kg/week (negative = loss). T is a bell around the goal's pace, c the trend's certainty."""
    healthy = (HEALTHY_LOSS_SHARE if required_pace < 0 else HEALTHY_GAIN_SHARE) * body_kg
    pace = math.copysign(min(abs(required_pace), healthy), required_pace)
    if abs(pace) < 1e-6:
        return None
    q = actual_pace / pace
    t = 0.0 if q <= 0 else math.exp(-((q - 1) / (TREND_WIDTH_SLOW if q <= 1 else TREND_WIDTH_FAST)) ** 2)
    c = 1 / (1 + (sigma / abs(pace)) ** 2)
    return TrendResult(TREND_BASE * t * c, pace, q, t, c)


# ── R-MEIL ───────────────────────────────────────────────────────────────────────

MILESTONES = ((25, 60.0), (50, 80.0), (75, 100.0), (100, 200.0))


def milestone_share(start: float, target: float, trend: float) -> float:
    if abs(target - start) < 1e-9:
        return 0.0
    return (trend - start) / (target - start)


# ── Schmiede stages ──────────────────────────────────────────────────────────────

TITLES = ("Knecht", "Bonde", "Drengr", "Hersir", "Jarl", "König", "Einherjer", "Ase")
RANKS = ("I", "II", "III")
MAX_STAGE = len(TITLES) * len(RANKS)
STAGE_SCALE = 189.0
STAGE_POWER = 2.2


def stage_xp(stage: int) -> int:
    """XP needed for ``stage`` (1–24): 189 · (s − 1)^2.2, rounded to whole XP."""
    return round(STAGE_SCALE * max(stage - 1, 0) ** STAGE_POWER)


def stage_name(stage: int) -> str:
    stage = min(max(stage, 1), MAX_STAGE)
    return f"{TITLES[(stage - 1) // 3]} {RANKS[(stage - 1) % 3]}"


def stage_title(stage: int) -> str:
    return TITLES[(min(max(stage, 1), MAX_STAGE) - 1) // 3]


def is_title_boundary(stage: int) -> bool:
    """Reaching ``stage`` starts a new title (Bonde I, Drengr I, …): its trial is the harder one."""
    return stage > 1 and (stage - 1) % 3 == 0


def xp_stage(total: float) -> int:
    """The highest stage the XP alone would reach (trials still decide the real one)."""
    stage = 1
    while stage < MAX_STAGE and total >= stage_xp(stage + 1):
        stage += 1
    return stage
