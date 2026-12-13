"""The economy of the city (Phase 3 and 4, docs/spiel-konzept.md section 14) as pure functions.

* **Gold** comes from guests. They come only to open gyms with active Herzstücke; how many depends on how well the
  gym's profile and equipment suit the residents of its neighbourhood, on the Herzstück levels, on their care, on
  the gym's reputation and on its extension. It piles up at the gym (at most two days' worth) and is collected
  with a tap.
* Gold also comes from deeds: every training day with a new best, every passed trial, every creature beaten.
* One currency for the whole year 2027 (docs/spiel-konzept.md section 17): gold founds gyms, extends them and buys
  equipment, an investment that brings more gold, until the empire is big enough to pour the gold into Walhall.
  Extensions and equipment cost what they bring in six weeks (prices by use), so every purchase pays for itself;
  Walhall is balanced on a simulated year (3 player types, 20 runs each).
* The bar (Phase 4) sells what the player really eats: a staple is a food tracked on at least three days.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass
from datetime import date

# ── guests ───────────────────────────────────────────────────────────────────────

RESIDENT_LABEL = {"arbeiter": "Arbeiter", "aeltere": "Ältere", "studenten": "Studenten", "haendler": "Händler", "krieger": "Krieger"}
# How much each kind of guest likes each kind of gym.
PROFILE_LIKING: dict[str, dict[str, float]] = {
    "arbeiter": {"eisenkeller": 1.0, "allround": 0.7, "freiluft": 0.6, "formen": 0.5, "zirkel": 0.4},
    "aeltere": {"zirkel": 1.0, "allround": 0.7, "formen": 0.4, "eisenkeller": 0.3, "freiluft": 0.3},
    "studenten": {"formen": 1.0, "freiluft": 0.9, "allround": 0.7, "eisenkeller": 0.5, "zirkel": 0.4},
    "haendler": {"allround": 1.0, "zirkel": 0.7, "formen": 0.6, "eisenkeller": 0.4, "freiluft": 0.4},
    "krieger": {"eisenkeller": 1.0, "freiluft": 0.9, "allround": 0.6, "formen": 0.5, "zirkel": 0.3},
}
APPEAL_CAP = 1.6
GUESTS_BASE = 20.0              # guests a day at appeal 1, quality 1, full care, a neutral reputation
TICKET = 2                      # gold per guest
STORE_HOURS = 48                # the gold store holds two days of income
SAME_PROFILE_SHARE = 0.7        # two gyms of the same kind in one neighbourhood share their guests


@dataclass(frozen=True)
class Item:
    key: str
    name: str
    likes: dict[str, float]     # resident type → extra appeal
    line: str                   # what it does, in words


CATALOGUE: dict[str, Item] = {item.key: item for item in (
    Item("kreide", "Kreidestation", {"arbeiter": 0.25, "krieger": 0.2}, "Arbeiter und Krieger greifen gern fester zu."),
    Item("dehnen", "Dehnecke", {"aeltere": 0.2, "studenten": 0.15}, "Ältere und Studenten dehnen sich hier gern."),
    Item("spiegel", "Spiegelwand", {"studenten": 0.3, "haendler": 0.1}, "Studenten wollen sehen, was wächst."),
    Item("laufband", "Laufbänder", {"aeltere": 0.3, "haendler": 0.2}, "Ältere und Händler laufen sich warm."),
    Item("boxsack", "Boxsack", {"krieger": 0.35, "studenten": 0.1}, "Krieger lassen hier Dampf ab."),
    Item("reck", "Reckgerüst", {"studenten": 0.2, "krieger": 0.2}, "Klimmzüge und Dips für Studenten und Krieger."),
    Item("kamin", "Kaminecke", {"haendler": 0.25, "aeltere": 0.1}, "Händler bleiben gern noch auf ein Gespräch."),
    Item("massage", "Massagebank", {"aeltere": 0.2, "haendler": 0.2}, "Ältere und Händler lassen sich durchkneten."),
    Item("zirkel", "Zirkelring", {"aeltere": 0.4}, "Der Zirkel, auf den die Älteren warten."),
    Item("plattform", "Heberplattform", {"arbeiter": 0.3, "krieger": 0.2}, "Eine echte Plattform für schwere Lasten."),
    Item("trophaeen", "Trophäenwand", {"arbeiter": 0.06, "aeltere": 0.06, "studenten": 0.06, "haendler": 0.06, "krieger": 0.06},
         "Zeigt allen, was hier geleistet wird."),
    Item("sauna", "Sauna", {"arbeiter": 0.12, "aeltere": 0.12, "studenten": 0.12, "haendler": 0.12, "krieger": 0.12},
         "Alle kommen ein bisschen lieber."),
)}

# Extension stages: I is the opening. Each further stage brings one more device place, one more equipment place, one
# more bar place, 40 % more room for guests than the stage before and a new picture of the house.
ROOM_GROWTH = 0.4
FOUND_COSTS = (0, 1000, 4000, 9000, 16000, 26000, 40000)      # the first gym is free, every further one costs more
MAX_EXTENSION = 5
HEARTS_BASE = 3
EQUIPMENT_BASE = 2
BAR_BASE = 2


def hearts_capacity(extension: int) -> int:
    return HEARTS_BASE + max(0, extension - 1)


def equipment_capacity(extension: int) -> int:
    return EQUIPMENT_BASE + max(0, extension - 1)


def bar_capacity(extension: int) -> int:
    return BAR_BASE + max(0, extension - 1)


def room(extension: int) -> float:
    return (1.0 + ROOM_GROWTH) ** (max(1, extension) - 1)


def found_cost(existing: int) -> int:
    return FOUND_COSTS[min(existing, len(FOUND_COSTS) - 1)]


def appeal(kind: str, profile: str | None, items: list[str]) -> float:
    """How much one kind of guest likes a gym: its profile plus its equipment, capped."""
    if profile is None:
        return 0.0
    value = PROFILE_LIKING[kind].get(profile, 0.5) + sum(CATALOGUE[i].likes.get(kind, 0.0) for i in items if i in CATALOGUE)
    return min(APPEAL_CAP, value)


def quality(levels: list[int]) -> float:
    """The Herzstücke draw guests: more levels, more guests, all year long, with diminishing returns."""
    return 1.0 + 0.22 * math.sqrt(max(0, sum(levels)))


def care_factor(states: list[str]) -> float:
    """Dusty devices drive guests away: aktiv counts fully, ruhend 0.7, staubig nothing."""
    if not states:
        return 0.0
    weights = {"aktiv": 1.0, "ruhend": 0.7, "staubig": 0.0}
    return sum(weights.get(s, 0.0) for s in states) / len(states)


def reputation_factor(stars: float | None) -> float:
    return 1.0 if stars is None else 0.85 + 0.075 * (min(5.0, max(1.0, stars)) - 1)


def guests_per_day(*, mix: dict[str, float], profile: str | None, items: list[str], levels: list[int], states: list[str],
                   stars: float | None, extension: int, shared: bool, bar_fit: float = 0.0) -> float:
    if profile is None:
        return 0.0
    drawn = sum(share * appeal(kind, profile, items) for kind, share in mix.items())
    value = GUESTS_BASE * drawn * quality(levels) * care_factor(states) * reputation_factor(stars) * room(extension)
    value *= 1.0 + 0.2 * bar_fit                 # a good bar brings a few more guests
    return value * (SAME_PROFILE_SHARE if shared else 1.0)


def gold_per_day(guests: float, bar_fit: float = 0.0) -> float:
    """Every guest pays the ticket; a good bar sells something to many of them."""
    return guests * (TICKET + 1.5 * bar_fit)


def stored_gold(per_day: float, hours: float) -> int:
    return int(per_day / 24 * min(max(hours, 0.0), STORE_HOURS))


def store_capacity(per_day: float) -> int:
    return int(per_day / 24 * STORE_HOURS)


def stars_for(appeal_value: float, care: float) -> int:
    """What a guest of one kind gives: the appeal for them and the care of the devices."""
    return max(1, min(5, int(1 + 4 * min(1.0, appeal_value / 1.2) * (0.3 + 0.7 * care) + 0.5)))


# ── prices by use ────────────────────────────────────────────────────────────────
# Every extension stage and every piece of equipment costs as much gold as it brings this gym in six weeks, so every
# purchase pays for itself; towards the end of the year the window shrinks, so that it still does before New Year's
# Eve. The basis is the gym at full care, with a neutral reputation and without its bar: the bar costs nothing and only
# makes a purchase pay back sooner, and dusty devices or ruins cannot make anything cheaper.

PAYBACK_DAYS = 42
MIN_PAYBACK_DAYS = 7
MIN_GAIN = 1.0                   # gold a day: anything that brings less is not offered


def payback_days(today: date) -> int:
    return max(MIN_PAYBACK_DAYS, min(PAYBACK_DAYS, (YEAR_END - today).days // 2))


def basis_gold(*, mix: dict[str, float], profile: str | None, items: list[str], levels: list[int], extension: int, shared: bool) -> float:
    guests = guests_per_day(mix=mix, profile=profile, items=items, levels=levels, states=["aktiv"], stars=None,
                            extension=extension, shared=shared)
    return gold_per_day(guests)


def price_for(gain: float, today: date) -> int | None:
    if gain < MIN_GAIN:
        return None
    return max(10, int(round(gain * payback_days(today) / 10.0)) * 10)


def offers(*, mix: dict[str, float], profile: str | None, items: list[str], levels: list[int], extension: int, shared: bool,
           today: date) -> dict:
    """What the next extension stage and each piece of equipment would bring this gym a day, and what it costs."""
    if profile is None:
        return {"extension": None, "items": {}}
    common = dict(mix=mix, profile=profile, levels=levels, shared=shared)
    now = basis_gold(items=items, extension=extension, **common)
    stage = None
    if extension < MAX_EXTENSION:
        gain = basis_gold(items=items, extension=extension + 1, **common) - now
        stage = {"stage": extension + 1, "gold": price_for(gain, today) or 10, "gain": round(gain)}
    goods = {}
    for key in CATALOGUE:
        if key in items:
            continue
        gain = basis_gold(items=[*items, key], extension=extension, **common) - now
        cost = price_for(gain, today)
        if cost is not None:
            goods[key] = {"price": cost, "gain": round(gain)}
    return {"extension": stage, "items": goods}


def item_value(key: str, mix: dict[str, float]) -> float:
    """How much a piece of equipment draws the people of a district: the one a defeat takes is the most valuable."""
    item = CATALOGUE.get(key)
    return sum(share * item.likes.get(kind, 0.0) for kind, share in mix.items()) if item else 0.0


def wishes(kind: str, items: list[str]) -> list[str]:
    """The equipment this kind of guest would like most and the gym does not have."""
    missing = [item for item in CATALOGUE.values() if item.key not in items and item.likes.get(kind, 0.0) >= 0.15]
    return [item.name for item in sorted(missing, key=lambda item: -item.likes.get(kind, 0.0))[:2]]


# ── gold for deeds, Walhall, Wehrkraft and the year ──────────────────────────────

GOLD_PER_RECORD_DAY = 60
GOLD_PER_TRIAL = 400
GOLD_PER_OLD_IRON = 100          # Eisen before the one currency was changed into gold once

WALHALL_COSTS = (20000, 30000, 42000, 55000, 70000, 90000, 160000, 280000)
WALHALL_STAGES = len(WALHALL_COSTS)


def walhall_next(stage: int) -> int | None:
    return WALHALL_COSTS[stage] if stage < WALHALL_STAGES else None


def wehrkraft(extensions: list[int], walhall: int) -> float:
    """The city fights along: every extension stage +4 %, every opened gym after the first +5 %, Walhall +6 % a stage."""
    return round(1.0 + 0.04 * sum(e - 1 for e in extensions) + 0.05 * max(0, len(extensions) - 1) + 0.06 * walhall, 2)


YEAR_START = date(2026, 12, 14)               # the prologue; the event is the year 2027
YEAR_END = date(2027, 12, 31)
CREATURE_GROWTH = 0.8                          # the creatures of the week grow by 80 % until Ragnarök
# Ragnarök: three waves before Christmas, each a week from Monday to Sunday. HP in normal weeks of the player.
RAGNAROK = (
    {"start": date(2027, 11, 15), "end": date(2027, 11, 21), "factor": 1.6, "name": "Fenrir"},
    {"start": date(2027, 11, 22), "end": date(2027, 11, 28), "factor": 1.9, "name": "Jörmungandr"},
    {"start": date(2027, 11, 29), "end": date(2027, 12, 5), "factor": 2.3, "name": "Surtr"},
)
RAGNAROK_START, RAGNAROK_END = RAGNAROK[0]["start"], RAGNAROK[-1]["end"]


def growth(day: date) -> float:
    return 1.0 + CREATURE_GROWTH * min(1.0, max(0.0, (day - YEAR_START).days / (RAGNAROK_START - YEAR_START).days))


def wave_on(day: date) -> dict | None:
    return next((wave for wave in RAGNAROK if wave["start"] <= day <= wave["end"]), None)


def season(day: date) -> str:
    """prolog (December 2026) · jahr · ragnarok · julfrieden (after the last wave) · vorbei (after the year)."""
    if day > YEAR_END:
        return "vorbei"
    if day > RAGNAROK_END:
        return "julfrieden"
    if day >= RAGNAROK_START:
        return "ragnarok"
    return "prolog" if day < date(2027, 1, 1) else "jahr"


def forecast(power: float) -> int:
    """How many of the three waves a normal week beats with this Wehrkraft."""
    return sum(1 for wave in RAGNAROK if power >= wave["factor"])


# ── the bar (Phase 4) ────────────────────────────────────────────────────────────

STAPLE_DAYS = 3
STAPLE_WINDOW_DAYS = 365
FRESH_DAYS = 7
CATEGORIES = (
    ("shake", r"whey|(protein|eiweiss) ?(pulver|shake|drink)|isolat|iso ?clear|casein|shake"),
    ("riegel", r"riegel|\bbar\b|protein ?bar"),
    ("quark", r"skyr|quark|joghurt|yogurt|hüttenkäse|cottage"),
    ("hafer", r"hafer|müsli|musli|granola|flocken|porridge|cornflakes"),
    ("obst", r"banane|apfel|beere|obst|orange|kiwi|traube|mango|birne|ananas"),
    ("brot", r"brot|toast|brötchen|semmel|wrap|tortilla"),
    ("ei", r"\bei(er)?\b|eiklar|eiweiss"),
    ("fleisch", r"hähnchen|huhn|pute|rind|lachs|thunfisch|fisch|fleisch|schinken|hack"),
    ("nuesse", r"nuss|nüsse|mandel|erdnuss|cashew|walnuss|peanut"),
    ("kaese", r"käse|mozzarella|gouda|feta|parmesan"),
    ("getraenk", r"kaffee|milch|cola|saft|tee|drink|wasser|energy"),
)


def category(name: str) -> str:
    lowered = name.casefold()
    for key, pattern in CATEGORIES:
        if re.search(pattern, lowered):
            return key
    return "teller"


@dataclass
class Staple:
    key: str                    # source:source_id
    name: str
    brand: str | None
    days: int                   # tracked on so many days in the window
    last: str                   # last day tracked (ISO)
    portion: float              # typical amount (g/ml)
    kcal: float                 # per portion
    protein: float
    sugar: float
    fiber: float
    category: str

    @property
    def protein_density(self) -> float:
        """Grams of protein per 100 kcal."""
        return self.protein / self.kcal * 100 if self.kcal > 0 else 0.0


def product_fit(kind: str, staple: Staple) -> float:
    """How much one kind of guest likes one product, 0 to 1, from its real nutrients per portion."""
    density = staple.protein_density
    if kind == "krieger":                     # protein, protein, protein
        return min(1.0, density / 10)
    if kind == "arbeiter":                    # filling: energy and protein
        return min(1.0, staple.kcal / 400) * 0.5 + min(1.0, staple.protein / 25) * 0.5
    if kind == "aeltere":                     # fibre, little sugar
        sugar_share = staple.sugar * 4 / staple.kcal if staple.kcal > 0 else 0.0
        return max(0.0, min(1.0, staple.fiber / 6) * 0.6 + (1 - min(1.0, sugar_share / 0.25)) * 0.4)
    if kind == "studenten":                   # something sweet or quick
        return 1.0 if staple.category in ("riegel", "shake", "obst", "quark") else 0.45
    return 0.6                                 # traders like variety more than any one product


def bar_fit(mix: dict[str, float], staples: list[Staple], today_iso: str | None = None) -> float:
    """How well a bar suits a neighbourhood, 0 to 1: the best product per guest kind, variety for traders, and a little
    more for what the player really ate in the last week (what you eat yourself you recommend convincingly)."""
    if not staples:
        return 0.0
    categories = len({s.category for s in staples})
    total = 0.0
    for kind, share in mix.items():
        if kind == "haendler":
            best = min(1.0, categories / 3)
        else:
            best = max(product_fit(kind, s) * (1.1 if today_iso and _fresh(s, today_iso) else 1.0) for s in staples)
        total += share * min(1.0, best)
    return round(min(1.0, total), 3)


def _fresh(staple: Staple, today_iso: str) -> bool:
    from datetime import date

    return (date.fromisoformat(today_iso) - date.fromisoformat(staple.last)).days <= FRESH_DAYS


def portion_line(staple: Staple) -> str:
    return f"{_n(staple.portion)} g · {_n(staple.kcal)} kcal · {_n(staple.protein)} g Protein"


def _n(value: float) -> str:
    return str(int(round(value))) if not math.isnan(value) else "–"
