"""The bar's recipe book (Phase 4): the foods the player really eats.

A staple is a food tracked on at least three different days in the last year. Its numbers are the real ones: the
typical portion is the median tracked amount, the nutrients per portion follow from what was tracked. Eating varies,
and that is fine: a food not eaten for a while stays a product for a year, a new one appears as soon as it was
tracked on a third day, and what was eaten in the last week counts a little more (it is "fresh").
"""
from __future__ import annotations

import statistics
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.models import NutritionEntry
from app.services.ragnarok.economy import STAPLE_DAYS, STAPLE_WINDOW_DAYS, Staple, category


def staples(db: Session, user_id, today: date) -> list[Staple]:
    since = today - timedelta(days=STAPLE_WINDOW_DAYS)
    rows = (db.query(NutritionEntry.source, NutritionEntry.source_id, NutritionEntry.name, NutritionEntry.brand, NutritionEntry.date,
                     NutritionEntry.amount, NutritionEntry.kcal, NutritionEntry.protein, NutritionEntry.sugar, NutritionEntry.fiber)
            .filter(NutritionEntry.user_id == user_id, NutritionEntry.date >= since, NutritionEntry.date <= today).all())
    groups: dict[str, list] = defaultdict(list)
    for row in rows:
        groups[f"{row.source}:{row.source_id}"].append(row)
    out = []
    for key, items in groups.items():
        days = {item.date for item in items}
        if len(days) < STAPLE_DAYS:
            continue
        amounts = [float(item.amount) for item in items if item.amount]
        portion = statistics.median(amounts) if amounts else 100.0
        grams = sum(amounts) or 1.0

        def per_portion(values: list) -> float:
            return sum(float(v or 0) for v in values) / grams * portion

        latest = max(items, key=lambda item: item.date)
        out.append(Staple(
            key=key, name=latest.name, brand=latest.brand, days=len(days), last=max(days).isoformat(), portion=portion,
            kcal=per_portion([i.kcal for i in items]), protein=per_portion([i.protein for i in items]),
            sugar=per_portion([i.sugar for i in items]), fiber=per_portion([i.fiber for i in items]), category=category(latest.name),
        ))
    out.sort(key=lambda s: (-s.days, s.name))
    return out
