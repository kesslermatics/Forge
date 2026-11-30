"""Energy balance: real energy expenditure (TDEE) back-calculated from tracked intake and the weight trend.

Nothing measures expenditure directly. It follows from what was eaten and how body weight moved
meanwhile:

    expenditure = mean intake - weight change x 7700 kcal/kg / days

The same holds while losing, maintaining or gaining. A constant tracking gap (oil, sauces) lowers
the estimate by the same share, so targets derived from it still fit the tracked numbers.

Conventions:

* Weight is the morning weight (after the toilet, before eating). The weigh-in on the morning of
  day D reflects the intake up to D - 1, so a window pairs the weigh-ins of mornings S..E with the
  intake of days S..E - 1. Today's (still growing) intake therefore never enters an estimate.
* Days under ``COMPLETE_DAY_MIN_KCAL`` were not fully tracked. They are left out of the intake
  mean instead of counting as eaten; days without a full record only widen the uncertainty.
* Consecutive weigh-ins share water swings, so the slope's standard error is widened by the lag-1
  autocorrelation of the residuals instead of treating every morning as independent.
* Weekly estimates over overlapping windows are blended into a running value (a small Kalman
  filter), so the expenditure does not jump from week to week but can follow real changes.
"""

from __future__ import annotations

import math
import statistics
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import NutritionEntry
from app.services.nutrition_native import COMPLETE_DAY_MIN_KCAL
from app.services.profile_goals import daily_weights

KCAL_PER_KG = 7700.0
DEFAULT_WINDOW_DAYS = 28
# Morning weight also drifts slowly (water, glycogen, gut content over one to two weeks), which the
# day-to-day autocorrelation does not capture. Fitted on eight months of daily weigh-ins (Nov 2026,
# see tools/energy_backtest.py): about this much at each end of a window, so a slope over n days
# carries an extra error of SLOW_SWING_KG * sqrt(2) / n.
SLOW_SWING_KG = 0.64
# How far real expenditure may drift from one week to the next (1 SD): steps, body mass, season.
WEEKLY_DRIFT_KCAL = 75.0


@dataclass(frozen=True)
class Day:
    """One calendar day: tracked kcal (0 when nothing was tracked) and the morning weight."""

    day: date
    intake_kcal: float
    weight_kg: float | None

    @property
    def complete(self) -> bool:
        return self.intake_kcal >= COMPLETE_DAY_MIN_KCAL

    @property
    def partial(self) -> bool:
        return 0 < self.intake_kcal < COMPLETE_DAY_MIN_KCAL


def load_days(db: Session, user_id, start: date, end: date) -> list[Day]:
    """One entry per calendar day from ``start`` to ``end`` (inclusive), oldest first."""
    if end < start:
        return []
    intake = dict(db.query(NutritionEntry.date, func.coalesce(func.sum(NutritionEntry.kcal), 0.0)).filter(
        NutritionEntry.user_id == user_id, NutritionEntry.date >= start, NutritionEntry.date <= end,
    ).group_by(NutritionEntry.date).all())
    weights = {entry.date: entry.weight_kg for entry in daily_weights(db, user_id, start, end)}
    days = []
    cursor = start
    while cursor <= end:
        days.append(Day(cursor, float(intake.get(cursor) or 0.0), weights.get(cursor)))
        cursor += timedelta(days=1)
    return days


# ── statistics ───────────────────────────────────────────────────────────────────

def linreg(xs: list[float], ys: list[float]) -> dict[str, float] | None:
    """Ordinary least squares with the slope's standard error; None for fewer than 3 points."""
    n = len(xs)
    if n < 3:
        return None
    mx, my = sum(xs) / n, sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    if sxx == 0:
        return None
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sxx
    intercept = my - slope * mx
    residual = sum((y - (intercept + slope * x)) ** 2 for x, y in zip(xs, ys))
    stderr = math.sqrt(residual / (n - 2) / sxx) if n > 2 else 0.0
    return {"slope": slope, "intercept": intercept, "stderr": stderr, "n": n}


def _lag1_autocorrelation(values: list[float]) -> float:
    if len(values) < 4:
        return 0.0
    mean = sum(values) / len(values)
    centered = [value - mean for value in values]
    denominator = sum(value * value for value in centered)
    if denominator == 0:
        return 0.0
    return sum(a * b for a, b in zip(centered, centered[1:])) / denominator


def weight_trend(days: list[Day], start: date, end: date) -> dict[str, Any] | None:
    """Linear trend of the morning weights from ``start`` to ``end`` (inclusive).

    None when the weigh-ins are too few or too bunched to carry a trend. ``slope_stderr_per_day``
    is already widened for water swings that last several days.
    """
    length = (end - start).days
    points = [(float((d.day - start).days), d.weight_kg) for d in days if start <= d.day <= end and d.weight_kg is not None]
    if len(points) < max(4, math.ceil(0.3 * length)) or points[-1][0] - points[0][0] < max(10, 0.6 * length):
        return None
    fit = linreg([x for x, _ in points], [y for _, y in points])
    if fit is None:
        return None
    residuals = [y - (fit["intercept"] + fit["slope"] * x) for x, y in points]
    # The sample lag-1 autocorrelation of a few dozen points runs low; add its usual small-sample bias back.
    sample_rho = _lag1_autocorrelation(residuals)
    rho = min(0.9, max(0.0, sample_rho + (1 + 4 * sample_rho) / len(residuals)))
    day_to_day = fit["stderr"] * math.sqrt((1 + rho) / (1 - rho))
    return {
        "weigh_ins": len(points),
        "span_days": int(points[-1][0] - points[0][0]),
        "slope_per_day": fit["slope"],
        "slope_stderr_per_day": math.hypot(day_to_day, SLOW_SWING_KG * math.sqrt(2) / max(length, 1)),
        "start_trend_kg": fit["intercept"],
        "end_trend_kg": fit["intercept"] + fit["slope"] * length,
        "latest_weight_kg": points[-1][1],
        "noise_sd_kg": statistics.pstdev(residuals),
    }


# ── estimates ────────────────────────────────────────────────────────────────────

def estimate(days: list[Day], end: date, window_days: int = DEFAULT_WINDOW_DAYS) -> dict[str, Any]:
    """Expenditure over the ``window_days`` days before the morning of ``end``.

    Pairs the weigh-ins of mornings ``end - window_days`` .. ``end`` with the intake of the days
    ``end - window_days`` .. ``end - 1``. ``tdee_kcal`` is None (with a ``reason``) when the data
    cannot carry an estimate.
    """
    start = end - timedelta(days=window_days)
    by_day = {d.day: d for d in days}
    intake_days = [by_day.get(start + timedelta(days=offset)) for offset in range(window_days)]
    complete = [d.intake_kcal for d in intake_days if d is not None and d.complete]
    partial = [d.day.isoformat() for d in intake_days if d is not None and d.partial]
    result: dict[str, Any] = {
        "window_days": window_days,
        "start": start.isoformat(),
        "end": end.isoformat(),
        "complete_days": len(complete),
        "incomplete_days": partial,
        "untracked_days": window_days - len(complete) - len(partial),
        "coverage_pct": round(len(complete) / window_days * 100),
        "avg_intake_kcal": round(sum(complete) / len(complete)) if complete else None,
    }

    trend = weight_trend(days, start, end)
    if trend is not None:
        result.update({
            "weigh_ins": trend["weigh_ins"],
            "weight_trend_start_kg": round(trend["start_trend_kg"], 2),
            "weight_trend_end_kg": round(trend["end_trend_kg"], 2),
            "rate_kg_per_week": round(trend["slope_per_day"] * 7, 2),
        })
    else:
        result["weigh_ins"] = sum(1 for d in days if start <= d.day <= end and d.weight_kg is not None)

    missing = []
    if len(complete) < max(5, math.ceil(0.5 * window_days)):
        missing.append(f"only {len(complete)} of {window_days} days fully tracked (>= {COMPLETE_DAY_MIN_KCAL:.0f} kcal)")
    if trend is None:
        missing.append(f"{result['weigh_ins']} weigh-ins are too few or too bunched for a trend over {window_days} days")
    if missing:
        result.update({"tdee_kcal": None, "uncertainty_kcal": None, "confidence": None, "reason": "; ".join(missing)})
        return result

    avg_intake = sum(complete) / len(complete)
    # Days without a full record are assumed to resemble the tracked ones; that guess carries the error.
    intake_sd = statistics.stdev(complete) if len(complete) > 1 else 0.0
    intake_error = intake_sd * math.sqrt(window_days - len(complete)) / window_days
    uncertainty = math.hypot(trend["slope_stderr_per_day"] * KCAL_PER_KG, intake_error)
    result.update({
        "tdee_kcal": round(avg_intake - trend["slope_per_day"] * KCAL_PER_KG),
        "uncertainty_kcal": round(uncertainty),
        "confidence": confidence(uncertainty, len(complete) / window_days),
    })
    return result


def confidence(uncertainty_kcal: float, coverage: float) -> str:
    """high: good enough to move a calorie target by ~150 kcal; low: only a rough hint."""
    if uncertainty_kcal <= 150 and coverage >= 0.85:
        return "high"
    if uncertainty_kcal <= 250 and coverage >= 0.6:
        return "medium"
    return "low"


def weekly_estimates(days: list[Day], last_end: date, weeks: int, window_days: int = DEFAULT_WINDOW_DAYS) -> list[dict[str, Any]]:
    """One window estimate every 7 days up to ``last_end`` (oldest first), each with a running value.

    Consecutive windows share most of their data, so each new estimate is blended into the running
    value instead of replacing it, with its variance inflated by that overlap. The filter runs on that
    inflated scale; the reported uncertainty divides the overlap out again. Checked on simulated
    histories with real intake days and real-like weight noise (constant, stepped and drifting
    expenditure): mean error 50-80 kcal, the 95 % interval held in 95-100 % of the weeks.
    ``WEEKLY_DRIFT_KCAL`` keeps the running value able to follow real changes; weeks without an
    estimate only widen it.
    """
    overlap = max(1.0, window_days / 7)
    value: float | None = None
    variance: float | None = None
    series = []
    for index in reversed(range(weeks)):
        item = estimate(days, last_end - timedelta(days=7 * index), window_days)
        if item["tdee_kcal"] is not None:
            observed_variance = max(item["uncertainty_kcal"], 1) ** 2 * overlap
            if value is None or variance is None:
                value, variance = float(item["tdee_kcal"]), observed_variance
            else:
                variance += WEEKLY_DRIFT_KCAL ** 2
                gain = variance / (variance + observed_variance)
                value += gain * (item["tdee_kcal"] - value)
                variance *= 1 - gain
        elif variance is not None:
            variance += WEEKLY_DRIFT_KCAL ** 2
        uncertainty = math.sqrt(variance / overlap) if variance is not None else None
        item["smoothed_tdee_kcal"] = round(value) if value is not None else None
        item["smoothed_uncertainty_kcal"] = round(uncertainty) if uncertainty is not None else None
        item["smoothed_confidence"] = confidence(uncertainty, item["coverage_pct"] / 100) if uncertainty is not None else None
        series.append(item)
    return series


def current_expenditure(db: Session, user_id, today: date, weeks: int = 12, window_days: int = DEFAULT_WINDOW_DAYS) -> dict[str, Any]:
    """The latest estimate with its running value and the weekly history that led to it."""
    days = load_days(db, user_id, today - timedelta(days=window_days + 7 * (weeks - 1)), today)
    series = weekly_estimates(days, today, weeks, window_days)
    return {**series[-1], "history": [
        {key: item.get(key) for key in ("end", "avg_intake_kcal", "rate_kg_per_week", "tdee_kcal", "smoothed_tdee_kcal", "smoothed_confidence")}
        for item in series
    ]}
