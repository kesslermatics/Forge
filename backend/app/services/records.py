"""Personal records, one definition for the whole app: session story, home, history, plan, recaps and Ragnarök.

* **Identity:** the library exercise ID with the machine profile ID. The same exercise on another machine is
  another lift. Sessions without a library exercise fall back to the name, without a profile ID to the
  profile's name.
* **Estimated 1RM:** Epley ``kg × (1 + reps / 30)`` for every set with a weight, whatever the rep count (the
  same formula the app shows live during the workout). A jump caused by a change of rep range is the
  scoring's problem (Ragnarök's bell), not the definition's.
* **Without weight** (pull-ups, dips): the best set is the one with most reps; records count in reps.
* **Step size:** the smallest real weight jump of an exercise on its machine, from the profile's weights, the
  weights used so far, or the kind of equipment.

Workouts here are the dicts of ``forge_session_adapter.completed_forge_workouts``.
"""
from __future__ import annotations

from collections import Counter
from typing import Any, Iterable

# Usual smallest jump when neither the machine profile nor the history says more.
DEFAULT_STEP_KG = {"dumbbell": 2.0, "kettlebell": 4.0, "barbell": 2.5, "cable": 2.5, "machine": 2.5, "other": 2.5}
MIN_STEP_KG = 0.5


def e1rm(weight: Any, reps: Any) -> float | None:
    """Epley estimate, rounded to 0.1 kg; ``None`` without a positive weight and at least one rep."""
    if isinstance(weight, bool) or isinstance(reps, bool):
        return None
    if not isinstance(weight, (int, float)) or not isinstance(reps, int) or weight <= 0 or reps < 1:
        return None
    return round(weight * (1 + reps / 30), 1)


def working(exercise: dict) -> list[dict]:
    """Completed sets that count: no warm-ups, at least one rep."""
    return [
        item for item in exercise.get("sets", [])
        if item.get("type") != "warmup" and isinstance(item.get("reps"), int) and item["reps"] > 0
    ]


def identity(exercise: dict) -> tuple[str, str]:
    """(exercise, machine): the key under which an exercise's records are compared."""
    base = exercise.get("exercise_id") or f"name:{str(exercise.get('title', '')).strip().casefold()}"
    profile = exercise.get("machine_profile_id")
    if not profile and exercise.get("machine_profile"):
        profile = f"name:{str(exercise['machine_profile']).strip().casefold()}"
    return (base, profile or "")


def best(sets: list[dict]) -> dict | None:
    """Heaviest set by estimated 1RM; without any weight the one with most reps."""
    weighted = [(value, item) for item in sets if (value := e1rm(item.get("weight_kg"), item.get("reps")))]
    if weighted:
        value, item = max(weighted, key=lambda pair: pair[0])
        return {"weight_kg": item["weight_kg"], "reps": item["reps"], "e1rm_kg": value}
    if sets:
        item = max(sets, key=lambda entry: entry["reps"])
        return {"weight_kg": None, "reps": item["reps"], "e1rm_kg": None}
    return None


def score(top: dict | None) -> tuple[str, float] | None:
    """What a best set is compared by: ("kg", e1RM) or, without weight, ("reps", reps)."""
    if not top:
        return None
    if top.get("e1rm_kg"):
        return "kg", float(top["e1rm_kg"])
    return "reps", float(top["reps"])


class Book:
    """Running bests per identity and kind, fed in chronological order.

    ``check`` answers "does this beat everything before?" and then records the value, so going through a
    history oldest first marks every record exactly where it was set. The first value of a lift is never a
    record: there was nothing to beat.
    """

    def __init__(self) -> None:
        self._best: dict[tuple[tuple[str, str], str], float] = {}

    def previous(self, key: tuple[str, str], kind: str = "kg") -> float | None:
        return self._best.get((key, kind))

    def add(self, key: tuple[str, str], top: dict | None) -> None:
        scored = score(top)
        if scored is None:
            return
        kind, value = scored
        self._best[(key, kind)] = max(self._best.get((key, kind), 0.0), value)

    def check(self, key: tuple[str, str], top: dict | None) -> float | None:
        """The previous best if ``top`` beats it (a record), else ``None``; ``top`` is recorded either way."""
        scored = score(top)
        if scored is None:
            return None
        kind, value = scored
        previous = self._best.get((key, kind))
        self.add(key, top)
        return previous if previous is not None and value > previous else None


def kg_record(top: dict | None, previous: float | None) -> bool:
    """A weighted record as story, history and recaps show it (bodyweight records count in Ragnarök)."""
    return bool(top and top.get("e1rm_kg") and previous and top["e1rm_kg"] > previous)


def step_kg(equipment: str | None, *, near: float | None = None, available: Iterable[float] = (),
            used: Iterable[float] = ()) -> float | None:
    """The smallest real weight jump of one exercise on one machine; ``None`` for bodyweight exercises.

    1. The machine profile's weight list: the gap to the next weight above ``near`` (or the usual gap).
    2. The weights used so far: the most common gap between neighbouring weights.
    3. The kind of equipment (dumbbells mostly 2 kg, cables and machines 2.5 kg).
    """
    if equipment == "none":
        return None
    weights = sorted({round(float(value), 2) for value in available if isinstance(value, (int, float)) and value > 0})
    if len(weights) >= 2:
        if near is not None:
            above = [value for value in weights if value > near + 1e-6]
            if above:
                return round(max(MIN_STEP_KG, above[0] - near), 2) if above[0] - near >= MIN_STEP_KG else _usual_gap(weights)
        return _usual_gap(weights)
    history = sorted({round(float(value), 2) for value in used if isinstance(value, (int, float)) and value > 0})
    if len(history) >= 3:
        return _usual_gap(history)
    return DEFAULT_STEP_KG.get(equipment or "other", 2.5)


def _usual_gap(weights: list[float]) -> float:
    gaps = [round(b - a, 2) for a, b in zip(weights, weights[1:]) if b - a >= MIN_STEP_KG - 1e-9]
    if not gaps:
        return MIN_STEP_KG
    counts = Counter(gaps)
    top = max(counts.values())
    return min(gap for gap, count in counts.items() if count == top)
