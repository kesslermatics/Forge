"""Muscle catalogue: the parts an exercise names and the groups that are counted.

Two levels:

* **Parts** say precisely what an exercise trains: ``Triceps Long Head``, ``Rear Delts``, ``Lats`` …
  The exercise editor, the coach and the body glyph use them.
* **Groups** are what gets counted: weekly recap, session story, program check, coach analytics,
  recovery and the Feuerprobe all add sets per group. Every part belongs to exactly one group.

A group token is a valid value on its own: older exercises and sessions only know the group, and
the editor allows "group, no particular part". Tokens stay English (history, AI, analytics); the UI
shows German labels.

Counting a set: the primary muscle's group gets 1, every other group named among the secondary
muscles ½, a group never more than 1 per set (``group_contributions``). Weekly volume per group
follows a curve with diminishing returns (``volume_share``): the first sets of a muscle bring the
most, beyond about 16 sets a week hardly anything (dose-response meta-analyses: Schoenfeld et al.
2017, Pelland et al. 2024; secondary muscles as ½ set is the fractional counting of the latter).
"""
from __future__ import annotations

import math
from collections import defaultdict
from typing import Iterable

# ── catalogue ────────────────────────────────────────────────────────────────────

# Counted groups in display order with their German label.
GROUPS: dict[str, str] = {
    "Chest": "Brust", "Back": "Rücken", "Shoulders": "Schultern", "Biceps": "Bizeps", "Triceps": "Trizeps",
    "Quadriceps": "Quadrizeps", "Hamstrings": "Beinbeuger", "Glutes": "Gesäß & Hüfte", "Calves": "Waden", "Abs": "Bauch",
}
# Shown, never counted.
INFO_GROUPS: dict[str, str] = {"Forearms": "Unterarme"}
OTHER: dict[str, str] = {"Full Body": "Ganzkörper", "Other": "Sonstiges"}

# part → (group, short German label within the group)
PARTS: dict[str, tuple[str, str]] = {
    "Upper Chest": ("Chest", "oben"),
    "Mid Chest": ("Chest", "Mitte/unten"),
    "Lats": ("Back", "Latissimus"),
    "Upper Back": ("Back", "oberer Rücken"),
    "Lower Back": ("Back", "unterer Rücken"),
    "Traps": ("Back", "Nacken"),
    "Front Delts": ("Shoulders", "vorne"),
    "Side Delts": ("Shoulders", "seitlich"),
    "Rear Delts": ("Shoulders", "hinten"),
    "Biceps Long Head": ("Biceps", "langer Kopf"),
    "Biceps Short Head": ("Biceps", "kurzer Kopf"),
    "Brachialis": ("Biceps", "Brachialis"),
    "Triceps Long Head": ("Triceps", "langer Kopf"),
    "Triceps Lateral Head": ("Triceps", "seitlicher/mittlerer Kopf"),
    "Rectus Femoris": ("Quadriceps", "gerader Schenkelmuskel"),
    "Vasti": ("Quadriceps", "übrige Köpfe"),
    "Hamstrings Hip": ("Hamstrings", "über die Hüfte"),
    "Hamstrings Knee": ("Hamstrings", "über das Knie"),
    "Gluteus Maximus": ("Glutes", "großer Gesäßmuskel"),
    "Gluteus Medius": ("Glutes", "mittlerer Gesäßmuskel"),
    "Adductors": ("Glutes", "Adduktoren"),
    "Gastrocnemius": ("Calves", "Zwillingswadenmuskel"),
    "Soleus": ("Calves", "Schollenmuskel"),
    "Rectus Abdominis": ("Abs", "gerade"),
    "Obliques": ("Abs", "seitlich"),
}

# Every valid token: groups first, then their parts, then the rest (the order the editor shows).
TOKENS: tuple[str, ...] = tuple(
    [token for group in GROUPS for token in (group, *(part for part, (owner, _) in PARTS.items() if owner == group))]
    + list(INFO_GROUPS) + list(OTHER)
)

_ALIASES: dict[str, str] = {
    # groups
    "brust": "Chest", "chest": "Chest", "pecs": "Chest", "pectorals": "Chest",
    "rücken": "Back", "ruecken": "Back", "back": "Back",
    "schultern": "Shoulders", "schulter": "Shoulders", "shoulders": "Shoulders", "delts": "Shoulders", "deltoids": "Shoulders", "delt": "Shoulders",
    "bizeps": "Biceps", "biceps": "Biceps", "trizeps": "Triceps", "triceps": "Triceps",
    "quadrizeps": "Quadriceps", "quadriceps": "Quadriceps", "quads": "Quadriceps",
    "beinbeuger": "Hamstrings", "hamstrings": "Hamstrings", "hintere oberschenkel": "Hamstrings",
    "gesäß": "Glutes", "gesaess": "Glutes", "glutes": "Glutes", "gesäß & hüfte": "Glutes", "po": "Glutes",
    "waden": "Calves", "calves": "Calves", "bauch": "Abs", "abs": "Abs", "core": "Abs",
    "unterarme": "Forearms", "forearms": "Forearms",
    "ganzer körper": "Full Body", "ganzkörper": "Full Body", "full body": "Full Body", "other": "Other", "sonstiges": "Other",
    # parts
    "obere brust": "Upper Chest", "upper chest": "Upper Chest", "clavicular chest": "Upper Chest",
    "mittlere brust": "Mid Chest", "untere brust": "Mid Chest", "mid chest": "Mid Chest", "lower chest": "Mid Chest", "sternal chest": "Mid Chest",
    "lat": "Lats", "lats": "Lats", "latissimus": "Lats",
    "oberer rücken": "Upper Back", "upper back": "Upper Back", "rhomboids": "Upper Back", "rhomboiden": "Upper Back", "middle back": "Upper Back",
    "unterer rücken": "Lower Back", "lower back": "Lower Back", "rückenstrecker": "Lower Back", "erector spinae": "Lower Back", "erectors": "Lower Back",
    "nacken": "Traps", "trapez": "Traps", "traps": "Traps", "trapezius": "Traps", "upper traps": "Traps",
    "vordere schulter": "Front Delts", "front delts": "Front Delts", "front delt": "Front Delts", "anterior delts": "Front Delts",
    "seitliche schulter": "Side Delts", "side delts": "Side Delts", "side delt": "Side Delts", "lateral delts": "Side Delts",
    "hintere schulter": "Rear Delts", "rear delts": "Rear Delts", "rear delt": "Rear Delts", "posterior delts": "Rear Delts",
    "bizeps langer kopf": "Biceps Long Head", "biceps long head": "Biceps Long Head",
    "bizeps kurzer kopf": "Biceps Short Head", "biceps short head": "Biceps Short Head",
    "brachialis": "Brachialis", "oberarmmuskel": "Brachialis",
    "trizeps langer kopf": "Triceps Long Head", "triceps long head": "Triceps Long Head",
    "trizeps seitlicher kopf": "Triceps Lateral Head", "triceps lateral head": "Triceps Lateral Head", "triceps medial head": "Triceps Lateral Head",
    "gerader schenkelmuskel": "Rectus Femoris", "rectus femoris": "Rectus Femoris",
    "vasti": "Vasti", "vastus": "Vasti",
    "beinbeuger hüfte": "Hamstrings Hip", "hamstrings hip": "Hamstrings Hip",
    "beinbeuger knie": "Hamstrings Knee", "hamstrings knee": "Hamstrings Knee",
    "großer gesäßmuskel": "Gluteus Maximus", "gluteus maximus": "Gluteus Maximus", "glute max": "Gluteus Maximus",
    "mittlerer gesäßmuskel": "Gluteus Medius", "gluteus medius": "Gluteus Medius", "glute med": "Gluteus Medius", "abduktoren": "Gluteus Medius", "abductors": "Gluteus Medius",
    "adduktoren": "Adductors", "adductors": "Adductors",
    "zwillingswadenmuskel": "Gastrocnemius", "gastrocnemius": "Gastrocnemius", "gastroc": "Gastrocnemius",
    "schollenmuskel": "Soleus", "soleus": "Soleus",
    "gerade bauchmuskeln": "Rectus Abdominis", "rectus abdominis": "Rectus Abdominis",
    "seitliche bauchmuskeln": "Obliques", "obliques": "Obliques", "schräge bauchmuskeln": "Obliques",
}
_BY_LOWER = {token.casefold(): token for token in TOKENS}

# How exercises get their muscles, for every model that creates or edits exercises.
MUSCLE_RULES = """Muscle assignment (the app counts weekly sets per group: primary 1 set, each secondary group 0.5):
- primary_muscle_group: the most precise PART that does the main work, e.g. Upper Chest for incline presses, Mid Chest for
  flat/decline presses and flys, Lats for pulldowns/pull-ups/straight-arm pulldowns, Upper Back for rows, Traps for shrugs,
  Lower Back for back extensions, Side Delts for lateral raises, Rear Delts for reverse flys/face pulls, Front Delts for
  overhead presses, Biceps Long Head for incline/Bayesian curls, Biceps Short Head for preacher curls, Brachialis for hammer
  curls, Triceps Long Head for overhead extensions, Triceps Lateral Head for pushdowns, Rectus Femoris for leg extensions,
  Vasti for squats/leg presses/hack squats, Hamstrings Hip for RDLs/good mornings, Hamstrings Knee for leg curls, Gluteus
  Maximus for hip thrusts, Gluteus Medius for hip abduction, Adductors for hip adduction, Gastrocnemius for standing calf
  raises, Soleus for seated calf raises, Rectus Abdominis for crunches, Obliques for rotations/side bends.
  Use the bare group (e.g. Shoulders) only when no part fits.
- secondary_muscle_groups: at most 3 muscles that do substantial work in EVERY repetition (textbook synergists), never
  stabilisers or muscles that merely hold a position. Examples: incline press → Front Delts, Triceps Lateral Head; rows →
  Lats, Rear Delts, Biceps Short Head; pulldowns → Upper Back, Biceps Short Head; squats → Gluteus Maximus, Adductors;
  RDL → Gluteus Maximus, Lower Back; lateral raises, curls, pushdowns, calf raises, leg extensions → none.
  Forearms are never needed as secondary."""


def canonical(value: object, fallback: str = "Other") -> str:
    """The token for any spelling the data, the user or a model uses; ``fallback`` when unknown."""
    normalized = " ".join(str(value or "").strip().casefold().split())
    return _BY_LOWER.get(normalized) or _ALIASES.get(normalized) or fallback


def group_of(token: str) -> str:
    """The group a token belongs to (a group is its own group)."""
    if token in PARTS:
        return PARTS[token][0]
    return token


def counted(group: str) -> bool:
    return group in GROUPS


def group_label(group: str) -> str:
    return GROUPS.get(group) or INFO_GROUPS.get(group) or OTHER.get(group) or group


def label(token: str) -> str:
    """'Trizeps · langer Kopf' for a part, 'Trizeps' for a group."""
    if token in PARTS:
        group, short = PARTS[token]
        return f"{GROUPS[group]} · {short}"
    return group_label(token)


def part_label(token: str) -> str:
    """The short label within its group ('langer Kopf'), 'allgemein' for a bare group (whole group or unknown part)."""
    return PARTS[token][1] if token in PARTS else "allgemein"


# ── counting ─────────────────────────────────────────────────────────────────────

SECONDARY_WEIGHT = 0.5


def group_contributions(primary: object, secondaries: Iterable[object] = ()) -> dict[str, float]:
    """What one set adds per counted group: the primary's group 1, other named groups ½, never more than 1."""
    out: dict[str, float] = {}
    main = group_of(canonical(primary, fallback=""))
    if counted(main):
        out[main] = 1.0
    for value in secondaries or ():
        group = group_of(canonical(value, fallback=""))
        if counted(group) and group not in out:
            out[group] = SECONDARY_WEIGHT
    return out


def part_contributions(primary: object, secondaries: Iterable[object] = ()) -> dict[str, float]:
    """What one set adds per part (a bare group token stands for 'no particular part'), for the breakdowns."""
    out: dict[str, float] = {}
    main = canonical(primary, fallback="")
    if counted(group_of(main)):
        out[main] = 1.0
    for value in secondaries or ():
        token = canonical(value, fallback="")
        if counted(group_of(token)) and token not in out:
            out[token] = SECONDARY_WEIGHT
    return out


class Tally:
    """Sets per group and per part, e.g. for one week."""

    def __init__(self) -> None:
        self.groups: dict[str, float] = defaultdict(float)
        self.parts: dict[str, float] = defaultdict(float)

    def add(self, primary: object, secondaries: Iterable[object], sets: float) -> None:
        if sets <= 0:
            return
        secondaries = list(secondaries or ())
        for group, weight in group_contributions(primary, secondaries).items():
            self.groups[group] += weight * sets
        for part, weight in part_contributions(primary, secondaries).items():
            self.parts[part] += weight * sets

    def breakdown(self, group: str, scale: float = 1.0) -> list[dict]:
        """The parts of a group with their sets, largest first ('allgemein' last)."""
        rows = [
            {"part": token, "label": part_label(token), "sets": _half(value / scale)}
            for token, value in self.parts.items() if group_of(token) == group and value > 0
        ]
        return sorted(rows, key=lambda row: (row["part"] == group, -row["sets"]))


# ── the curve ────────────────────────────────────────────────────────────────────

VOLUME_SCALE = 8.0           # sets per week where 63 % of what a muscle can get is reached
ZONES = ((4.0, "wenig"), (10.0, "wirksam"), (16.0, "stark"))   # below each bound; from 16 on "gesättigt"


def volume_share(sets: float) -> float:
    """How much of what more sets can give a muscle in a week is reached: 1 − e^(−sets / 8)."""
    return 1 - math.exp(-max(sets, 0.0) / VOLUME_SCALE)


def next_set_gain(sets: float) -> float:
    """Share the next whole set adds."""
    return volume_share(sets + 1) - volume_share(sets)


def zone(sets: float) -> str:
    for bound, name in ZONES:
        if sets < bound:
            return name
    return "gesättigt"


def _half(value: float) -> float:
    return round(value * 2) / 2


def group_row(group: str, sets: float, tally: Tally | None = None, scale: float = 1.0) -> dict:
    """The common payload for one group: sets, the point on the curve, the next set's gain, the parts."""
    return {
        "group": group, "muscle": GROUPS[group], "sets": _half(sets),
        "share": round(volume_share(sets), 3), "next_gain": round(next_set_gain(sets), 3), "zone": zone(sets),
        "parts": tally.breakdown(group, scale) if tally is not None else [],
    }


def group_rows(tally: Tally, scale: float = 1.0, *, only_trained: bool = False) -> list[dict]:
    """One row per counted group in display order (``scale`` divides, e.g. weeks for an average)."""
    return [
        group_row(group, tally.groups.get(group, 0.0) / scale, tally, scale)
        for group in GROUPS if not only_trained or tally.groups.get(group, 0.0) > 0
    ]


def catalogue() -> dict:
    """The catalogue for clients and the coach: groups with their parts and labels."""
    return {
        "groups": [
            {"token": group, "label": name, "counted": True,
             "parts": [{"token": part, "label": short} for part, (owner, short) in PARTS.items() if owner == group]}
            for group, name in GROUPS.items()
        ] + [{"token": group, "label": name, "counted": False, "parts": []} for group, name in {**INFO_GROUPS, **OTHER}.items()],
        "volume_scale": VOLUME_SCALE,
    }
