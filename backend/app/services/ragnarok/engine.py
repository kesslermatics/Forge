"""Ragnarök engine: from a player's data to the lines the Spielprotokoll should contain.

The engine is pure. ``data.load_snapshot`` reads everything into a ``Snapshot``; ``expected_bookings``
returns one ``Expected`` per key (rule + source + period). ``ledger.reconcile`` compares that with what is
already booked and appends only the difference, so an edited session or deleted food turns into a correction
line instead of changing history.

Days are calendar days in Europe/Berlin. A day is *settled* after 04:00 the next morning: only then are
tracking, calories and protein judged. Sets, records and weigh-ins count at once. XP count from the city's
founding day (``start_on``); everything before only serves as a baseline (weekly set counters, record bases,
the weight trend).
"""
from __future__ import annotations

import statistics
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any

from app.services import muscles as muscle_catalogue
from app.services.energy_balance import Day as EnergyDay
from app.services.energy_balance import weight_trend
from app.services.ragnarok import rules
from app.services.ragnarok.format import de, num, pct, short_day, signed
from app.services.records import e1rm

MUSCLE_LABELS = dict(muscle_catalogue.GROUPS)
PHASE_LABEL = {"defizit": "Diät", "ueberschuss": "Aufbau", "halten": "Halten"}

PLAUS_WEIGHT_KG = 2.0
PLAUS_DAY_KCAL = 6000.0
PLAUS_DUPLICATE_MINUTES = 10
PLAUS_SETS_PER_MINUTE = 2.0
PLAUS_MIN_SETS_FOR_RETRO = 6
TREND_WINDOW_DAYS = 28


# ── input ────────────────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class SetRow:
    weight: float | None
    reps: int | None


@dataclass(frozen=True)
class ExerciseRow:
    identity: tuple[str, str]     # records.identity: exercise + machine
    name: str
    equipment: str
    primary: str                  # canonical muscle, "" when unknown
    secondaries: tuple[str, ...]
    sets: tuple[SetRow, ...]      # completed working sets in order
    profile_id: str | None = None
    machine: str | None = None    # machine profile name, shown next to the exercise

    def top(self) -> tuple[str, float, SetRow] | None:
        """The day's best set of this exercise: ("kg", e1RM, set), or ("reps", reps, set) without weight."""
        weighted = [(value, item) for item in self.sets if (value := e1rm(item.weight, item.reps))]
        if weighted:
            value, item = max(weighted, key=lambda pair: pair[0])
            return "kg", value, item
        counted = [item for item in self.sets if item.reps]
        if counted:
            item = max(counted, key=lambda entry: entry.reps or 0)
            return "reps", float(item.reps or 0), item
        return None


@dataclass(frozen=True)
class SessionRow:
    id: str
    name: str
    started_at: datetime          # aware
    completed_at: datetime | None
    day: date                     # local start date
    exercises: tuple[ExerciseRow, ...]

    @property
    def set_count(self) -> int:
        return sum(len(exercise.sets) for exercise in self.exercises)


@dataclass(frozen=True)
class NutritionDayRow:
    day: date
    kcal: float
    protein: float
    entries: int
    late_entries: int = 0         # entries logged on a later calendar day than the one they belong to


@dataclass(frozen=True)
class GoalRow:
    valid_from: date
    kcal: float
    protein: float


@dataclass(frozen=True)
class WeightGoalRow:
    target_kg: float | None
    target_date: date | None
    anchor_day: date              # last change of the goal (milestones start from here)


@dataclass
class Snapshot:
    user_id: str
    start_on: date
    today: date
    settled_until: date
    sessions: list[SessionRow]
    nutrition: dict[date, NutritionDayRow]
    weights: dict[date, list[float]]
    goals: list[GoalRow]
    weight_goal: WeightGoalRow | None
    weigh_times: dict[date, int] = field(default_factory=dict)          # minute of the day of the first weigh-in
    profile_weights: dict[str, list[float]] = field(default_factory=dict)   # machine profile → its weights
    now: datetime | None = None
    paused: frozenset = frozenset()                                     # Phase 8: the days of the player's pauses


@dataclass
class Expected:
    key: str
    rule: str
    day: date
    xp: float
    source_type: str
    source_id: str | None = None
    title: str = ""
    inputs: dict[str, Any] = field(default_factory=dict)
    calc: str = ""
    reason: str = ""
    flags: list[str] = field(default_factory=list)


# ── helpers on the snapshot ──────────────────────────────────────────────────────

class Body:
    """Weights, outliers, trend and body weight per day, computed once per snapshot."""

    def __init__(self, weights: dict[date, list[float]]):
        self.weights = weights
        self.daily = {day: statistics.mean(values) for day, values in weights.items() if values}
        self.outliers: dict[date, str] = {}
        self._trend_cache: dict[date, dict | None] = {}
        self._find_outliers()

    def _find_outliers(self) -> None:
        for day in sorted(self.daily):
            values = self.weights[day]
            if len(values) > 1 and max(values) - min(values) > PLAUS_WEIGHT_KG:
                self.outliers[day] = f"{' / '.join(de(v, 1) for v in values)} kg am selben Tag"
                continue
            trend = self._fit(day - timedelta(days=1))
            if trend is not None and abs(self.daily[day] - trend["end_trend_kg"]) > PLAUS_WEIGHT_KG:
                self.outliers[day] = f"{de(self.daily[day], 1)} kg, {de(abs(self.daily[day] - trend['end_trend_kg']), 1)} kg neben dem Trend"

    def _fit(self, end: date) -> dict | None:
        start = end - timedelta(days=TREND_WINDOW_DAYS)
        days = [EnergyDay(day, 0.0, value) for day, value in sorted(self.daily.items())
                if start <= day <= end and day not in self.outliers]
        if not days:
            return None
        return weight_trend(days, start, end)

    def trend(self, end: date) -> dict | None:
        if end not in self._trend_cache:
            self._trend_cache[end] = self._fit(end)
        return self._trend_cache[end]

    def body_kg(self, day: date) -> float | None:
        """Trend weight at ``day``; without a trend the mean of the last 14 days' weigh-ins."""
        trend = self.trend(day)
        if trend is not None:
            return trend["end_trend_kg"]
        recent = [value for d, value in self.daily.items() if day - timedelta(days=14) <= d <= day and d not in self.outliers]
        return statistics.mean(recent) if recent else None


def goal_for(goals: list[GoalRow], day: date) -> GoalRow | None:
    chosen = goals[0] if goals else None
    for goal in goals:
        if goal.valid_from <= day:
            chosen = goal
    return chosen


def phase_for(weight_goal: WeightGoalRow | None, body_kg: float | None) -> str:
    if weight_goal is None or weight_goal.target_kg is None or body_kg is None:
        return "halten"
    if weight_goal.target_kg < body_kg - 0.5:
        return "defizit"
    if weight_goal.target_kg > body_kg + 0.5:
        return "ueberschuss"
    return "halten"


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def session_flags(sessions: list[SessionRow]) -> dict[str, list[str]]:
    """Duplicates (the same session twice within 10 minutes) are suspended, retro-logged ones only marked."""
    flags: dict[str, list[str]] = defaultdict(list)
    signatures: list[tuple[datetime, tuple]] = []
    for session in sorted(sessions, key=lambda s: s.started_at):
        signature = tuple(sorted((e.name, s.weight, s.reps) for e in session.exercises for s in e.sets))
        if signature and any(sig == signature and abs((session.started_at - when).total_seconds()) <= PLAUS_DUPLICATE_MINUTES * 60
                             for when, sig in signatures):
            flags[session.id].append("doppelt")
        signatures.append((session.started_at, signature))
        if session.completed_at is not None and session.set_count >= PLAUS_MIN_SETS_FOR_RETRO:
            minutes = max((session.completed_at - session.started_at).total_seconds() / 60, 1.0)
            if session.set_count / minutes > PLAUS_SETS_PER_MINUTE:
                flags[session.id].append("nachgetragen")
    return flags


def valid_sessions(snapshot: Snapshot, flags: dict[str, list[str]]) -> list[SessionRow]:
    return [s for s in sorted(snapshot.sessions, key=lambda s: s.started_at) if "doppelt" not in flags.get(s.id, [])]


# ── training ─────────────────────────────────────────────────────────────────────

def set_bookings(snapshot: Snapshot, flags: dict[str, list[str]]) -> list[Expected]:
    """R-SATZ: one line per completed session; a weekly counter per muscle group runs along its curve."""
    out: list[Expected] = []
    counters: dict[tuple[date, str], float] = defaultdict(float)
    for session in sorted(snapshot.sessions, key=lambda s: s.started_at):
        week = monday(session.day)
        suspended = "doppelt" in flags.get(session.id, [])
        per_group: dict[str, dict[str, Any]] = {}
        total = 0.0
        for exercise in session.exercises:
            targets = muscle_catalogue.group_contributions(exercise.primary, exercise.secondaries)
            for _ in exercise.sets:
                if suspended:
                    continue
                for group, weight in targets.items():
                    before = counters[(week, group)]
                    xp = rules.set_xp(before, weight)
                    counters[(week, group)] = before + weight
                    item = per_group.setdefault(group, {"from": before, "to": before, "xp": 0.0, "sets": 0.0})
                    item["to"] = before + weight
                    item["xp"] += xp
                    item["sets"] += weight
                    total += xp
        if session.day < snapshot.start_on:
            continue
        groups = [
            {"group": g, "muscle": MUSCLE_LABELS.get(g, g), "sets": round(v["sets"], 1), "from": round(v["from"], 1),
             "to": round(v["to"], 1), "xp": round(v["xp"], 1)}
            for g, v in sorted(per_group.items(), key=lambda kv: -kv[1]["xp"])
        ]
        parts = [f"{g['muscle']} {num(g['from'])}→{num(g['to'])}: {num(g['xp'])}" for g in groups]
        expected = Expected(
            key=f"satz:{session.id}", rule="R-SATZ", day=session.day, xp=0.0 if suspended else total,
            source_type="einheit", source_id=session.id, title=f"Sätze · {session.name}",
            inputs={"sets": session.set_count, "muscles": groups, "week": week.isoformat()},
            calc="; ".join(parts) if parts else "keine Arbeitssätze mit bekanntem Muskel",
            reason="Wochenzähler je Muskelgruppe auf der Kurve 60 · (1 − e^(−Sätze : 8)); Hauptmuskel 1, andere Gruppen ½ Satz",
            flags=list(flags.get(session.id, [])),
        )
        if suspended:
            expected.flags.append("ausgesetzt")
            expected.reason = "ausgesetzt: dieselbe Einheit wurde innerhalb von 10 Minuten zweimal eingetragen"
            expected.inputs["would_be"] = round(total, 1)
        out.append(expected)
    return out


def _set_label(kind: str, item: SetRow) -> str:
    if kind == "reps":
        return f"{item.reps} Wiederholungen"
    return f"{de(item.weight or 0, 1)} kg × {item.reps}"


def lift_days(snapshot: Snapshot, flags: dict[str, list[str]]) -> dict[tuple[tuple[str, str], str], dict[date, tuple[float, str, str, str]]]:
    """Per lift (identity, kind) and training day: (best value, exercise name, session id, best set label)."""
    best: dict[tuple[tuple[str, str], str], dict[date, tuple[float, str, str, str]]] = defaultdict(dict)
    for session in valid_sessions(snapshot, flags):
        for exercise in session.exercises:
            top = exercise.top()
            if top is None:
                continue
            kind, value, item = top
            current = best[(exercise.identity, kind)].get(session.day)
            if current is None or value > current[0]:
                best[(exercise.identity, kind)][session.day] = (value, exercise.name, session.id, _set_label(kind, item))
    return best


def pr_bookings(snapshot: Snapshot, flags: dict[str, list[str]]) -> list[Expected]:
    """R-PR: one line per lift and training day that beat the lift's base (the best of all earlier days)."""
    out: list[Expected] = []
    for (identity, kind), by_day in lift_days(snapshot, flags).items():
        days = sorted(by_day)
        unit = "Wdh." if kind == "reps" else "e1RM"
        for index, day in enumerate(days):
            value, name, session_id, label = by_day[day]
            if day < snapshot.start_on:
                continue
            base = max((by_day[d][0] for d in days[:index]), default=None)
            gap = (day - days[index - 1]).days if index else None
            result = rules.pr_xp(value, base, lifetime_index=index, gap_days=gap, kind=kind)
            if result.reason == "kein_rekord":
                continue
            if result.reason in ("einbrennen", "wiedereinstieg") and (base is None or value <= base):
                continue
            ident = "|".join(identity)
            expected = Expected(
                key=f"pr:{ident}:{kind}:{day.isoformat()}", rule="R-PR", day=day, xp=result.xp,
                source_type="einheit", source_id=session_id, title=f"Bestwert · {name}",
                inputs={"exercise": name, "identity": ident, "kind": kind, "best_set": label, "value": round(value, 1),
                        "base": round(base, 1) if base else None,
                        "delta_pct": round(result.delta * 100, 1) if result.delta is not None else None,
                        "training_day": index + 1, "gap_days": gap},
            )
            shown = de(value, 1) if kind == "kg" else num(value)
            shown_base = (de(base, 1) if kind == "kg" else num(base)) if base else "–"
            if result.reason == "rekord":
                expected.calc = (f"{label} = {unit} {shown} gegen {shown_base} ({signed(result.delta * 100, 1)} %) · "
                                 f"M {de(result.m, 2)} → 20 · {de(result.m, 2)}")
                expected.reason = "neuer Bestwert"
            elif result.reason == "ausgesetzt":
                expected.flags.append("ausgesetzt")
                expected.inputs["would_be"] = round(rules.PR_BASE * (result.m or 0), 1)
                expected.calc = f"{label} = {unit} {shown} gegen {shown_base}"
                expected.reason = f"ausgesetzt: Sprung von {pct(result.delta)} auf einmal; bleibt als neue Basis stehen"
            elif result.reason == "einbrennen":
                expected.calc = f"{label} = {unit} {shown} · {index + 1}. Einheit überhaupt"
                expected.reason = "Einbrennen: die ersten 3 Einheiten einer Übung setzen nur die Basis"
            else:
                expected.calc = f"{label} = {unit} {shown} · letzte Ausführung vor {gap} Tagen"
                expected.reason = "Wiedereinstieg nach mehr als 28 Tagen: neue Basis"
            out.append(expected)
    return out


# ── nutrition ────────────────────────────────────────────────────────────────────

def nutrition_bookings(snapshot: Snapshot, body: Body) -> list[Expected]:
    """R-TRACK, R-KCAL and R-PROT for every settled day from the start on."""
    out: list[Expected] = []
    for day, row in sorted(snapshot.nutrition.items()):
        if day < snapshot.start_on or day > snapshot.settled_until or row.entries == 0:
            continue
        if row.kcal < rules.COMPLETE_DAY_KCAL:
            continue
        out.append(Expected(key=f"track:{day.isoformat()}", rule="R-TRACK", day=day, xp=rules.TRACK_XP, source_type="ernaehrung",
                            source_id=day.isoformat(), title="Tracken", inputs={"entries": row.entries, "kcal": round(row.kcal)},
                            calc=f"{de(row.kcal)} kcal ≥ 1.000 → 5", reason="Tag vollständig getrackt"))
        goal = goal_for(snapshot.goals, day)
        if goal is None:
            continue
        kg = body.body_kg(day)
        phase = phase_for(snapshot.weight_goal, kg)
        if row.kcal > PLAUS_DAY_KCAL:
            out.append(Expected(key=f"kcal:{day.isoformat()}", rule="R-KCAL", day=day, xp=0.0, source_type="ernaehrung",
                                source_id=day.isoformat(), title="Kalorien", flags=["ausgesetzt"], inputs={"kcal": round(row.kcal)},
                                reason="ausgesetzt: mehr als 6.000 kcal an einem Tag"))
        else:
            k = rules.kcal_xp(row.kcal, goal.kcal, phase)
            if k.in_band:
                calc = f"{de(row.kcal)} / {de(goal.kcal)} kcal ({signed(k.deviation * 100, 1)} %), im Band → 30"
            elif k.xp == 0:
                calc = f"{de(row.kcal)} / {de(goal.kcal)} kcal ({signed(k.deviation * 100, 1)} %), unter 80 % des Ziels → 0"
            else:
                side = "darunter" if k.deviation < 0 else "darüber"
                calc = (f"{de(row.kcal)} / {de(goal.kcal)} kcal ({signed(k.deviation * 100, 1)} %), {de(k.distance * 100, 1)} % {side} "
                        f"→ 20 · {de(k.s, 2)}")
            lo, hi = rules.kcal_band(phase)
            out.append(Expected(key=f"kcal:{day.isoformat()}", rule="R-KCAL", day=day, xp=k.xp, source_type="ernaehrung",
                                source_id=day.isoformat(), title="Kalorien",
                                inputs={"kcal": round(row.kcal), "goal": round(goal.kcal), "deviation_pct": round(k.deviation * 100, 1),
                                        "phase": phase, "in_band": k.in_band},
                                calc=calc, reason=f"Band {PHASE_LABEL[phase]}: {signed(lo * 100)} bis {signed(hi * 100)} %"))
        p_xp, p_target, shortfall = rules.protein_xp(row.protein, goal.protein, kg)
        out.append(Expected(key=f"prot:{day.isoformat()}", rule="R-PROT", day=day, xp=p_xp, source_type="ernaehrung",
                            source_id=day.isoformat(), title="Protein",
                            inputs={"protein": round(row.protein), "goal": round(goal.protein), "counted_goal": round(p_target, 1),
                                    "body_kg": round(kg, 1) if kg else None, "reached": shortfall == 0},
                            calc=(f"{de(row.protein)} / {de(p_target, 1)} g erreicht → 30" if shortfall == 0 else
                                  f"{de(row.protein)} / {de(p_target, 1)} g ({de(shortfall * 100, 1)} % darunter) → 20 · {de(p_xp / 20, 2)}"),
                            reason="Ziel zählt zwischen 1,6 und 2,2 g pro kg"))
    return out


# ── weight ───────────────────────────────────────────────────────────────────────

def weigh_bookings(snapshot: Snapshot, body: Body) -> list[Expected]:
    out: list[Expected] = []
    streak = rules.streaks(list(snapshot.weights))
    for day in sorted(snapshot.weights):
        if day < snapshot.start_on or day > snapshot.today or not snapshot.weights[day]:
            continue
        s = streak[day]
        xp = rules.weigh_xp(s)
        expected = Expected(key=f"wieg:{day.isoformat()}", rule="R-WIEG", day=day, xp=xp, source_type="waage",
                            source_id=day.isoformat(), title="Wiegen", inputs={"streak": s, "kg": round(body.daily[day], 1)},
                            calc=f"Serie {s} Tage → 5 · (1 + 0,5 · ln(1 + {s} : 7)) = {de(xp, 1)}",
                            reason="einmal pro Tag, ein Joker pro Woche")
        if day in body.outliers:
            expected.flags.append("nicht im Trend")
            expected.reason = f"zählt, aber nicht im Trend: {body.outliers[day]}"
        out.append(expected)
    return out


def trend_bookings(snapshot: Snapshot, body: Body) -> list[Expected]:
    out: list[Expected] = []
    goal = snapshot.weight_goal
    if goal is None or goal.target_kg is None or goal.target_date is None:
        return out
    week_start = monday(snapshot.start_on)
    while week_start + timedelta(days=6) <= snapshot.settled_until:
        sunday = week_start + timedelta(days=6)
        this_week, week_start = week_start, week_start + timedelta(days=7)
        if sunday < snapshot.start_on or goal.target_date <= sunday:
            continue
        trend = body.trend(sunday)
        if trend is None:
            continue
        weeks_left = (goal.target_date - sunday).days / 7
        required = (goal.target_kg - trend["end_trend_kg"]) / weeks_left
        actual = trend["slope_per_day"] * 7
        sigma = trend["slope_stderr_per_day"] * 7
        result = rules.trend_xp(required, actual, sigma, trend["end_trend_kg"])
        if result is None:
            continue
        out.append(Expected(
            key=f"trend:{this_week.isoformat()}", rule="R-TREND", day=sunday, xp=result.xp, source_type="woche",
            source_id=this_week.isoformat(), title="Wochentrend",
            inputs={"required": round(result.target_pace, 3), "actual": round(actual, 3), "sigma": round(sigma, 3),
                    "q": round(result.q, 2), "t": round(result.t, 3), "c": round(result.c, 3), "trend_kg": round(trend["end_trend_kg"], 2)},
            calc=(f"Soll {signed(result.target_pace, 2)} kg/Woche, Ist {signed(actual, 2)} → Treffer {de(result.t, 2)} · "
                  f"Sicherheit {de(result.c, 2)} → 60 · {de(result.t, 2)} · {de(result.c, 2)}"),
            reason=f"Woche {short_day(this_week)}–{short_day(sunday)}"))
    return out


def milestone_bookings(snapshot: Snapshot, body: Body) -> list[Expected]:
    out: list[Expected] = []
    goal = snapshot.weight_goal
    if goal is None or goal.target_kg is None:
        return out
    anchor = max(snapshot.start_on, goal.anchor_day)
    start = body.body_kg(anchor)
    if start is None:
        later = [d for d in sorted(body.daily) if d >= anchor and d not in body.outliers]
        if not later:
            return out
        start = body.daily[later[0]]
    signature = f"{de(goal.target_kg, 1)}@{goal.target_date.isoformat() if goal.target_date else '-'}@{anchor.isoformat()}"
    reached: set[int] = set()
    day = anchor
    while day <= snapshot.settled_until:
        trend = body.trend(day)
        if trend is not None:
            share = rules.milestone_share(start, goal.target_kg, trend["end_trend_kg"])
            for percent, xp in rules.MILESTONES:
                if share >= percent / 100 and percent not in reached:
                    reached.add(percent)
                    kg = trend["end_trend_kg"]
                    out.append(Expected(
                        key=f"meil:{signature}:{percent}", rule="R-MEIL", day=day, xp=xp, source_type="ziel", source_id=signature,
                        title="Gewichtsziel erreicht" if percent == 100 else f"Meilenstein {percent} %",
                        inputs={"start_kg": round(start, 2), "target_kg": goal.target_kg, "trend_kg": round(kg, 2),
                                "share_pct": round(share * 100, 1), "percent": percent},
                        calc=f"({de(kg, 1)} − {de(start, 1)}) : ({de(goal.target_kg, 1)} − {de(start, 1)}) = {pct(share)} → {de(xp)}",
                        reason="Start ist das Trendgewicht bei der Gründung der Stadt bzw. bei der letzten Zieländerung"))
        day += timedelta(days=1)
    return out


# ── all together ─────────────────────────────────────────────────────────────────

def expected_bookings(snapshot: Snapshot) -> list[Expected]:
    body = Body(snapshot.weights)
    flags = session_flags(snapshot.sessions)
    items = (set_bookings(snapshot, flags) + pr_bookings(snapshot, flags) + nutrition_bookings(snapshot, body)
             + weigh_bookings(snapshot, body) + trend_bookings(snapshot, body) + milestone_bookings(snapshot, body))
    for item in items:
        item.xp = round(item.xp, 1)
    return items
