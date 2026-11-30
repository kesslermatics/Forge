"""Backtest of the energy-balance model on real Forge data (read-only).

For every week in the history the expenditure is estimated from the data up to that morning only,
and compared with what the following weeks then actually showed (their own intake and weight
trend). The error says how far a calorie target based on the estimate would have been off.

Usage, from backend/:

    DATABASE_URL=postgresql://... python tools/energy_backtest.py [--username NAME] [--horizon 28]

The connection is opened with ``default_transaction_read_only=on``; nothing is written.
"""

from __future__ import annotations

import argparse
import math
import os
import statistics
import sys
from datetime import date, timedelta
from pathlib import Path

# The app settings insist on secrets this tool never uses; only DATABASE_URL matters here.
for _key in ("JWT_SECRET_KEY", "ENCRYPTION_KEY", "OPENROUTER_API_KEY"):
    os.environ.setdefault(_key, "unused-by-energy-backtest")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import create_engine, func  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.database import _normalise_db_url  # noqa: E402
from app.models import NutritionEntry, User, WeightEntry  # noqa: E402
from app.services import energy_balance as eb  # noqa: E402
from app.services.nutrition_native import berlin_today  # noqa: E402

WINDOWS = (14, 21, 28, 42, 56)


def _old_estimate(days: list[eb.Day], end: date, window: int = 28) -> float | None:
    """The previous method: every day with any intake counts, today's intake included."""
    start = end - timedelta(days=window - 1)
    rows = [d for d in days if start <= d.day <= end]
    intake = [d.intake_kcal for d in rows if d.intake_kcal > 0]
    trend = eb.weight_trend(days, start, end)
    if not intake or trend is None:
        return None
    return sum(intake) / len(intake) - trend["slope_per_day"] * eb.KCAL_PER_KG


def _maintenance_baseline(days: list[eb.Day], end: date, window: int = 28) -> float | None:
    """Naive reference: assume the last weeks' tracked intake was exactly maintenance."""
    intake = [d.intake_kcal for d in days if end - timedelta(days=window) <= d.day < end and d.complete]
    return sum(intake) / len(intake) if len(intake) >= window // 2 else None


def _summary(label: str, errors: list[float], horizon: int) -> str:
    if not errors:
        return f"  {label:<26} keine Daten"
    mae = statistics.mean(abs(e) for e in errors)
    return (f"  {label:<26} n={len(errors):<3} Bias {statistics.mean(errors):+5.0f}  MAE {mae:4.0f}  "
            f"Median {statistics.median(abs(e) for e in errors):4.0f} kcal/Tag   "
            f"≈ {mae * horizon / eb.KCAL_PER_KG:.2f} kg in {horizon} Tagen")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--username", help="Account to analyse (default: the only account)")
    parser.add_argument("--horizon", type=int, default=28, help="Days the estimate has to predict (default 28)")
    args = parser.parse_args()

    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is not set.")
    engine = create_engine(_normalise_db_url(url), connect_args={"options": "-c default_transaction_read_only=on"})
    db = sessionmaker(bind=engine)()
    try:
        if args.username:
            user = db.query(User).filter(User.username == args.username).first()
            if user is None:
                sys.exit("No such account.")
        else:
            # Test accounts exist next to the real one: take the account with the most tracked data.
            food = db.query(NutritionEntry.user_id, func.count()).group_by(NutritionEntry.user_id).all()
            weights = db.query(WeightEntry.user_id, func.count()).group_by(WeightEntry.user_id).all()
            totals: dict = {}
            for user_id, count in [*food, *weights]:
                totals[user_id] = totals.get(user_id, 0) + count
            if not totals:
                sys.exit("No nutrition or weight data.")
            user = db.get(User, max(totals, key=totals.get))
            print(f"Account mit den meisten Daten: {user.username}")

        first = min(filter(None, [
            db.query(func.min(NutritionEntry.date)).filter(NutritionEntry.user_id == user.id).scalar(),
            db.query(func.min(WeightEntry.date)).filter(WeightEntry.user_id == user.id).scalar(),
        ]), default=None)
        if first is None:
            sys.exit("No nutrition or weight data.")
        days = eb.load_days(db, user.id, first, berlin_today())
    finally:
        db.close()
    report(days, args.horizon)


def report(days: list[eb.Day], horizon: int) -> None:
    """Prints data coverage, the backtest per method and the last 12 weeks."""
    first, today = days[0].day, days[-1].day
    weighed = [d for d in days if d.weight_kg is not None]
    complete = [d for d in days if d.complete]
    partial = [d for d in days if d.partial]
    print(f"Daten {first} – {today}: {len(days)} Tage, {len(weighed)} Wiegungen, "
          f"{len(complete)} vollständige Tage, {len(partial)} unvollständige (< {eb.COMPLETE_DAY_MIN_KCAL:.0f} kcal), "
          f"{len(days) - len(complete) - len(partial)} ohne Tracking")
    if partial:
        print("Letzte unvollständige Tage: " + ", ".join(f"{d.day:%d.%m.} ({d.intake_kcal:.0f})" for d in partial[-12:]))

    _weight_noise_check(days)
    _energy_backtest(days, horizon)

    print("\nLetzte 12 Wochen (Fenster 28 Tage):")
    series = eb.weekly_estimates(days, today, 12)
    empty = sum(1 for item in series if item["complete_days"] == 0)
    if empty:
        print(f"  {empty} Wochen ohne getrackte Ernährung ausgelassen")
    for item in series:
        if item["complete_days"] == 0:
            continue
        if item["tdee_kcal"] is None and item["smoothed_tdee_kcal"] is None:
            print(f"  bis {item['end']}  {item['reason']}")
            continue
        print(f"  bis {item['end']}  Ø {item['avg_intake_kcal'] or '–':>5} kcal  {item.get('rate_kg_per_week', '–'):>5} kg/Wo  "
              f"Fenster {item['tdee_kcal'] or '–':>5} ±{item['uncertainty_kcal'] or '–':<4} "
              f"geglättet {item['smoothed_tdee_kcal'] or '–':>5} ±{item['smoothed_uncertainty_kcal'] or '–':<4} {item['smoothed_confidence'] or ''}")


def _weight_noise_check(days: list[eb.Day]) -> None:
    """Back-to-back windows: does the stated slope uncertainty match how much neighbouring slopes differ?

    Needs weigh-ins only. The measured spread also contains real changes of pace, so a ratio a bit
    above 1 is expected; well above 1.3 means SLOW_SWING_KG should be refitted.
    """
    first, last = days[0].day, days[-1].day
    print("\nGewichtsrauschen: Unterschied benachbarter Fenster gegen die angegebene Unsicherheit (kcal/Tag)")
    for window in WINDOWS:
        differences, stated = [], []
        end = last
        while end - timedelta(days=2 * window) >= first:
            later = eb.weight_trend(days, end - timedelta(days=window), end)
            earlier = eb.weight_trend(days, end - timedelta(days=2 * window), end - timedelta(days=window))
            if later and earlier:
                differences.append((later["slope_per_day"] - earlier["slope_per_day"]) * eb.KCAL_PER_KG)
                stated.append(math.hypot(later["slope_stderr_per_day"], earlier["slope_stderr_per_day"]) * eb.KCAL_PER_KG)
            end -= timedelta(days=7)
        if len(differences) < 4:
            print(f"  {window:2d} Tage: zu wenig Wiegungen")
            continue
        measured, expected = statistics.pstdev(differences), statistics.median(stated)
        print(f"  {window:2d} Tage: n={len(differences):<3} gemessen {measured:4.0f}  angegeben {expected:4.0f}  Verhältnis {measured / expected:.2f}")


def _energy_backtest(days: list[eb.Day], horizon: int) -> None:
    """Each week's estimate against the expenditure the following ``horizon`` days actually showed."""
    first, today = days[0].day, days[-1].day
    # Anchors: every 7 days back from the last morning that still has a full horizon after it.
    last_anchor = today - timedelta(days=horizon)
    anchors = []
    cursor = last_anchor
    while cursor - timedelta(days=max(WINDOWS)) >= first:
        anchors.append(cursor)
        cursor -= timedelta(days=7)
    anchors.reverse()
    smoothed = {date.fromisoformat(item["end"]): item for item in eb.weekly_estimates(days, last_anchor, len(anchors))}
    errors: dict[str, list[float]] = {f"Fenster {w} Tage": [] for w in WINDOWS}
    errors.update({"Fenster 28, geglättet": [], "Alte Methode (28 Tage)": [], "Naiv: Intake = Erhaltung": []})
    inside = []
    for anchor in anchors:
        later = eb.estimate(days, anchor + timedelta(days=horizon), horizon)
        realised = later["tdee_kcal"]
        if realised is None:
            continue
        for window in WINDOWS:
            value = eb.estimate(days, anchor, window)["tdee_kcal"]
            if value is not None:
                errors[f"Fenster {window} Tage"].append(value - realised)
        item = smoothed.get(anchor)
        if item and item["smoothed_tdee_kcal"] is not None:
            errors["Fenster 28, geglättet"].append(item["smoothed_tdee_kcal"] - realised)
            # The realised value is a noisy measurement too, so both uncertainties count.
            combined = math.hypot(item["smoothed_uncertainty_kcal"], later["uncertainty_kcal"])
            inside.append(abs(item["smoothed_tdee_kcal"] - realised) <= 1.96 * combined)
        for label, value in (("Alte Methode (28 Tage)", _old_estimate(days, anchor)), ("Naiv: Intake = Erhaltung", _maintenance_baseline(days, anchor))):
            if value is not None:
                errors[label].append(value - realised)

    if not any(errors.values()):
        # Without enough tracked food every window is empty: say so instead of printing an empty table.
        tracked = sum(1 for d in days if d.complete)
        print(f"\nEnergie-Backtest: braucht rund {max(WINDOWS) + horizon} Tage mit Ernährung und Gewicht, bisher {tracked} vollständig getrackte Tage.")
        return
    print(f"\nVorhersagefehler: Schätzung am Stichtag gegen den Verbrauch, den die folgenden {horizon} Tage tatsächlich zeigten")
    print("  (der tatsächliche Wert ist selbst eine verrauschte Messung: entscheidend ist der Vergleich der Methoden untereinander)")
    for label, values in errors.items():
        print(_summary(label, values, horizon))
    if inside:
        print(f"  95%-Intervall (geglättet und Vergleichswert zusammen) trifft: {sum(inside) / len(inside):.0%} (Soll ≈ 95%)")


if __name__ == "__main__":
    main()
