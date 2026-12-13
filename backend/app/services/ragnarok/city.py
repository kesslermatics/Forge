"""The city of Phase 2 (docs/spiel-konzept.md, section 13) as pure functions: neighbourhoods, gym places, the profile
of a gym, the level and the care of a Herzstück, and the exercises ready to be set up.

* Gym places come with the titles: Knecht 1, Bonde 2, Drengr 3, Jarl 4, König 5, Einherjer 6, Ase 7.
* Two neighbourhoods are open at the start, one more with every title; each has two plots.
* A Herzstück's level is the number of training days with a new best of that exercise (any machine) since the
  city was founded: at most +1 per day, never less.
* The profile of a gym follows from its Herzstücke (free weights, machines or bodyweight; compound or isolation).
"""
from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass
from datetime import date

from app.services import muscles, records
from app.services.ragnarok import rules
from app.services.ragnarok.engine import ExerciseRow, SessionRow, Snapshot, lift_days

# ── neighbourhoods and places ───────────────────────────────────────────────────

DISTRICTS: dict[str, dict] = {
    "markt": {"name": "Markt", "where": "am Markt", "residents": {"haendler": 0.6, "arbeiter": 0.2, "aeltere": 0.2}},
    "hafen": {"name": "Hafen", "where": "am Hafen", "residents": {"arbeiter": 0.6, "haendler": 0.2, "krieger": 0.2}},
    "gelehrte": {"name": "Gelehrtenviertel", "where": "im Gelehrtenviertel", "residents": {"studenten": 0.7, "aeltere": 0.15, "haendler": 0.15}},
    "altstadt": {"name": "Altstadt", "where": "in der Altstadt", "residents": {"aeltere": 0.6, "haendler": 0.2, "studenten": 0.2}},
    "krieger": {"name": "Kriegerviertel", "where": "im Kriegerviertel", "residents": {"krieger": 0.7, "arbeiter": 0.3}},
    "bauern": {"name": "Bauernland", "where": "im Bauernland", "residents": {"arbeiter": 0.5, "aeltere": 0.5}},
}
OPEN_ORDER = ("markt", "hafen", "gelehrte", "altstadt", "krieger", "bauern")
PLOTS_PER_DISTRICT = 2
HEARTS_PER_GYM = 3
GYM_PLACES_BY_TITLE = (1, 2, 3, 3, 4, 5, 6, 7)        # Knecht, Bonde, Drengr, Hersir, Jarl, König, Einherjer, Ase
FIRST_OPEN = 2


def title_index(stage: int) -> int:
    return (min(max(stage, 1), rules.MAX_STAGE) - 1) // 3


def gym_places(stage: int) -> int:
    return GYM_PLACES_BY_TITLE[title_index(stage)]


def open_districts(stage: int) -> list[str]:
    return list(OPEN_ORDER[:min(len(OPEN_ORDER), FIRST_OPEN + title_index(stage))])


def next_place_title(stage: int) -> str | None:
    """The title that brings the next gym place, if any."""
    now = gym_places(stage)
    for index in range(title_index(stage) + 1, len(rules.TITLES)):
        if GYM_PLACES_BY_TITLE[index] > now:
            return rules.TITLES[index]
    return None


def opens_with(district: str) -> str | None:
    """The title with which a neighbourhood opens (None for the two open from the start)."""
    position = OPEN_ORDER.index(district)
    return None if position < FIRST_OPEN else rules.TITLES[position - FIRST_OPEN + 1]


# ── exercises ────────────────────────────────────────────────────────────────────

AREAS = (
    ("brust", "Brust", ("Chest",)),
    ("ruecken", "Rücken", ("Back",)),
    ("schultern", "Schultern", ("Shoulders",)),
    ("arme", "Arme", ("Biceps", "Triceps")),
    ("beine", "Beine", ("Quadriceps", "Hamstrings", "Glutes", "Calves")),
    ("rumpf", "Rumpf", ("Abs",)),
)
GRUNDSTEIN_SESSIONS = 3


def area_of(primary: str) -> tuple[str, str]:
    group = muscles.group_of(primary)
    for key, label, groups in AREAS:
        if group in groups:
            return key, label
    return "sonstige", "Sonstiges"


def load_of(equipment: str) -> str:
    if equipment == "none":
        return "koerper"
    if equipment in ("machine", "cable"):
        return "maschine"
    if equipment in ("barbell", "dumbbell", "kettlebell"):
        return "frei"
    return "andere"


def is_compound(primary: str, secondaries: tuple[str, ...]) -> bool:
    """A compound lift moves more than one muscle group noticeably: at least one secondary in another group."""
    own = muscles.group_of(primary)
    return any(muscles.group_of(s) != own and muscles.counted(muscles.group_of(s)) for s in secondaries)


@dataclass
class ExerciseInfo:
    key: str                        # records.identity()[0]
    name: str
    primary: str
    secondaries: tuple[str, ...]
    equipment: str
    days: set[date]
    machines: dict[tuple, set[date]]
    machine_names: dict[tuple, str | None]
    last: date
    best: dict[tuple, tuple[str, float, str]]

    @property
    def area(self) -> tuple[str, str]:
        return area_of(self.primary)

    @property
    def load(self) -> str:
        return load_of(self.equipment)

    @property
    def compound(self) -> bool:
        return is_compound(self.primary, self.secondaries)

    def main_machine(self) -> tuple:
        return max(self.machines.items(), key=lambda item: (len(item[1]), max(item[1])))[0]


def exercises(sessions: list[SessionRow]) -> dict[str, ExerciseInfo]:
    """Every exercise trained at least once, by exercise (all machines together)."""
    out: dict[str, ExerciseInfo] = {}
    for session in sessions:
        for exercise in session.exercises:
            top = exercise.top()
            if top is None:
                continue
            key = exercise.identity[0]
            info = out.get(key)
            if info is None:
                info = out[key] = ExerciseInfo(key, exercise.name, exercise.primary, exercise.secondaries, exercise.equipment,
                                               set(), defaultdict(set), {}, session.day, {})
            info.name, info.primary, info.secondaries, info.equipment = exercise.name, exercise.primary, exercise.secondaries, exercise.equipment
            info.days.add(session.day)
            info.machines[exercise.identity].add(session.day)
            info.machine_names[exercise.identity] = exercise.machine
            info.last = max(info.last, session.day)
            kind, value, item = top
            current = info.best.get(exercise.identity)
            if current is None or (kind == current[0] and value > current[1]) or (kind == "kg" and current[0] == "reps"):
                label = f"{int(value)} Wiederholungen" if kind == "reps" else f"{_de(item.weight or 0)} kg × {item.reps}"
                info.best[exercise.identity] = (kind, value, label)
    return out


def _de(value: float) -> str:
    return f"{value:.1f}".replace(".", ",")


def ready(infos: dict[str, ExerciseInfo]) -> list[ExerciseInfo]:
    """Exercises with a Grundstein (three training days): they can be set up as Herzstücke."""
    return sorted((i for i in infos.values() if len(i.days) >= GRUNDSTEIN_SESSIONS), key=lambda i: (-len(i.days), i.name))


# ── level ────────────────────────────────────────────────────────────────────────

def record_days(snapshot: Snapshot, flags: dict[str, list[str]]) -> dict[str, list[date]]:
    """Per exercise the training days since the founding with a real new best on any of its machines.

    The same rule as the Bestwert XP: the first three days of a lift only set its base, a return after more than
    28 days sets a new one. A suspiciously big jump still counts here; it is single player.
    """
    out: dict[str, set[date]] = defaultdict(set)
    for (identity, kind), by_day in lift_days(snapshot, flags).items():
        days = sorted(by_day)
        for index, day in enumerate(days):
            if day < snapshot.start_on:
                continue
            base = max((by_day[d][0] for d in days[:index]), default=None)
            gap = (day - days[index - 1]).days if index else None
            if rules.pr_xp(by_day[day][0], base, lifetime_index=index, gap_days=gap, kind=kind).reason in ("rekord", "ausgesetzt"):
                out[identity[0]].add(day)
    return {key: sorted(value) for key, value in out.items()}


# ── profile ──────────────────────────────────────────────────────────────────────

PROFILES = {
    "eisenkeller": "Eisenkeller",
    "formen": "Halle der Formen",
    "zirkel": "Zirkelhaus",
    "freiluft": "Freiluft-Hof",
    "allround": "Allround-Halle",
}


def profile(hearts: list[ExerciseInfo]) -> str | None:
    """What a gym is, from its Herzstücke: two of three (or more) of a kind decide, otherwise it is an all-rounder.

    Heavy free compounds make an Eisenkeller, bodyweight a Freiluft-Hof, isolation a Halle der Formen, machines with
    compound moves (leg press, chest press, pulldown) a Zirkelhaus.
    """
    if not hearts:
        return None
    need = math.ceil(len(hearts) * 2 / 3)
    free_compound = sum(1 for h in hearts if h.load == "frei" and h.compound)
    body = sum(1 for h in hearts if h.load == "koerper")
    machine = sum(1 for h in hearts if h.load == "maschine")
    isolation = sum(1 for h in hearts if not h.compound)
    if free_compound >= need:
        return "eisenkeller"
    if body >= need:
        return "freiluft"
    if isolation >= need:
        return "formen"
    if machine >= need:
        return "zirkel"
    return "allround"


def gym_name(profile_key: str | None, district: str) -> str:
    where = DISTRICTS[district]["where"]
    return f"Rohbau {where}" if profile_key is None else f"{PROFILES[profile_key]} {where}"


# ── care ─────────────────────────────────────────────────────────────────────────

ACTIVE_DAYS = 10
DUSTY_DAYS = 21


def _held(exercise: ExerciseRow, best: tuple[str, float, float, int] | None, step: float | None) -> bool:
    """A set at most one weight step below the best at the same reps (bodyweight: at most one rep fewer)."""
    if best is None:
        return True
    kind, _value, weight, reps = best
    for item in exercise.sets:
        if kind == "reps":
            if item.reps is not None and item.reps >= reps - 1:
                return True
            continue
        if item.weight is None or item.reps is None:
            continue
        needed = records.e1rm(max(weight - (step or 0.0), 0.0), reps) or 0.0
        if (records.e1rm(item.weight, item.reps) or 0.0) >= needed - 1e-6:
            return True
    return False


def _idle(since: date, until: date, paused: frozenset) -> int:
    """Days between two dates that count for the care: paused days do not (Phase 8)."""
    return (until - since).days - sum(1 for day in paused if since < day <= until)


def care(key: str, sessions: list[SessionRow], today: date, profile_weights: dict[str, list[float]], paused: frozenset = frozenset()) -> dict:
    """aktiv (trained within 10 days) · ruhend · staubig (more than 21 days without it, until a set is held again)."""
    dusty = False
    previous: date | None = None
    best: dict[tuple, tuple[str, float, float, int]] = {}
    used: dict[tuple, list[float]] = defaultdict(list)
    for session in sessions:
        rows = [e for e in session.exercises if e.identity[0] == key and e.sets]
        if not rows:
            continue
        if previous is not None and _idle(previous, session.day, paused) > DUSTY_DAYS:
            dusty = True
        for row in rows:
            top = row.top()
            if dusty:
                current = best.get(row.identity)
                step = None
                if current and current[0] == "kg":
                    step = records.step_kg(row.equipment, near=current[2], available=profile_weights.get(row.profile_id or "", []),
                                           used=used[row.identity])
                if _held(row, current, step):
                    dusty = False
            if top:
                kind, value, item = top
                if row.identity not in best or (kind == best[row.identity][0] and value > best[row.identity][1]):
                    best[row.identity] = (kind, value, float(item.weight or 0), int(item.reps or 0))
            used[row.identity].extend(s.weight for s in row.sets if s.weight)
        previous = session.day
    if previous is None:
        return {"state": "staubig", "days": None}
    days, idle = (today - previous).days, _idle(previous, today, paused)
    if idle > DUSTY_DAYS:
        dusty = True
    state = "staubig" if dusty else "aktiv" if idle <= ACTIVE_DAYS else "ruhend"
    return {"state": state, "days": days, "last": previous.isoformat()}
