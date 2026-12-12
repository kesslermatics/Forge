"""Feuerprobe engine: from a user's data to the bookings the Zunftbuch should contain.

The engine is pure. ``data.load_snapshot`` reads everything it needs from the database into a
``Snapshot``; ``expected_bookings`` returns one ``Expected`` per booking key (rule + source +
period). ``ledger.reconcile`` compares that with what is already booked and appends only the
difference, so an edit (a deleted set, a corrected weight) turns into a correction line instead of
changing history.

Days are calendar days in Europe/Berlin. A day is *settled* after the Abstich at 04:00 the next
morning; until then tracking and weigh-in Funken glimmer, calories and protein are not judged yet.
"""
from __future__ import annotations

import statistics
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any

from app.services.energy_balance import Day as EnergyDay
from app.services.energy_balance import weight_trend
from app.services import muscles as muscle_catalogue
from app.services.feuerprobe import rules
from app.services.feuerprobe.format import de, num, pct, short_day, signed

MUSCLE_LABELS = dict(muscle_catalogue.GROUPS)

# R-PLAUS v2 thresholds
PLAUS_E1RM_JUMP = 0.30
PLAUS_WEIGHT_KG = 2.0
PLAUS_DAY_KCAL = 6000.0
PLAUS_DUPLICATE_MINUTES = 10
PLAUS_SETS_PER_MINUTE = 2.0
PLAUS_MIN_SETS_FOR_RETRO = 6
TREND_WINDOW_DAYS = 28


# ── input ────────────────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class SetRow:
    set_type: str
    weight: float | None
    reps: int | None


@dataclass(frozen=True)
class ExerciseRow:
    session_exercise_id: str
    identity: str                 # exercise id (or name) + machine profile: the PR identity
    name: str
    equipment: str
    primary: str                  # canonical muscle, "" when unknown
    secondaries: tuple[str, ...]
    sets: tuple[SetRow, ...]      # completed, non-warm-up sets in order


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
    sugar: float | None = None    # None when no entry of the day carries a sugar value
    fiber: float | None = None
    late_entries: int = 0         # entries logged on a later calendar day than the one they belong to


@dataclass(frozen=True)
class GoalRow:
    valid_from: date
    kcal: float
    protein: float
    sugar: float | None = None    # upper limit
    fiber: float | None = None    # minimum


@dataclass(frozen=True)
class WeightGoalRow:
    target_kg: float | None
    target_date: date | None
    anchor_day: date              # last change of the goal (milestones start from here)


@dataclass
class Snapshot:
    user_id: str
    start_on: date                # first day that earns Funken
    today: date
    settled_until: date           # last day whose Abstich has run
    sessions: list[SessionRow]
    nutrition: dict[date, NutritionDayRow]
    weights: dict[date, list[float]]
    goals: list[GoalRow]
    weight_goal: WeightGoalRow | None
    tdee_points: list[tuple[date, float]] = field(default_factory=list)   # (window end, smoothed kcal)
    weigh_times: dict[date, int] = field(default_factory=dict)             # minute of the day of the first weigh-in
    orders: list["OrderRow"] = field(default_factory=list)


@dataclass(frozen=True)
class OrderRow:
    week_start: date
    area: str                     # training | ernaehrung | waage
    template: str
    params: dict
    text: str


@dataclass
class Expected:
    key: str
    rule: str
    day: date
    funken: float
    source_type: str
    source_id: str | None = None
    title: str = ""
    inputs: dict[str, Any] = field(default_factory=dict)
    calc: str = ""
    reason: str = ""
    provisional: bool = False
    flags: list[str] = field(default_factory=list)
    confirm_on: date | None = None   # provisional until the Abstich of this day (default: ``day``)
    kind: str = "regel"              # kind of the first line of this key (``gericht`` for courts)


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


def tdee_for(points: list[tuple[date, float]], day: date) -> float | None:
    value = None
    for end, tdee in points:
        if end <= day:
            value = tdee
    return value


def phase_for(weight_goal: WeightGoalRow | None, body_kg: float | None) -> str:
    if weight_goal is None or weight_goal.target_kg is None or body_kg is None:
        return "halten"
    if weight_goal.target_kg < body_kg - 0.5:
        return "defizit"
    if weight_goal.target_kg > body_kg + 0.5:
        return "ueberschuss"
    return "halten"


PHASE_LABEL = {"defizit": "Defizit", "ueberschuss": "Überschuss", "halten": "Halten"}


def d_for_day(snapshot: "Snapshot", body: "Body", day: date) -> float:
    """The difficulty factor D of a day (1 without a calorie goal)."""
    goal = goal_for(snapshot.goals, day)
    if goal is None:
        return 1.0
    kg = body.body_kg(day)
    return rules.difficulty(tdee_for(snapshot.tdee_points, day), goal.kcal, kg, phase_for(snapshot.weight_goal, kg))


def p_for_day(snapshot: "Snapshot", body: "Body", day: date) -> tuple[float, str]:
    """The PR phase factor P of a day and the phase it comes from (1 without a calorie goal).

    Without an expenditure estimate yet (the first 2 to 3 weeks of tracking) the gap comes from the pace
    of the weight goal, so a fresh bulk is not counted as holding.
    """
    kg = body.body_kg(day)
    phase = phase_for(snapshot.weight_goal, kg)
    goal = goal_for(snapshot.goals, day)
    if goal is None:
        return 1.0, phase
    tdee = tdee_for(snapshot.tdee_points, day)
    if tdee is None and snapshot.weight_goal is not None and snapshot.weight_goal.target_date is not None:
        tdee = rules.implied_tdee(goal.kcal, kg, snapshot.weight_goal.target_kg, (snapshot.weight_goal.target_date - day).days)
    return rules.pr_phase_factor(tdee, goal.kcal, kg, phase), phase


def mean_d(snapshot: "Snapshot", body: "Body", start: date, end: date) -> float:
    values, day = [], start
    while day <= end:
        values.append(d_for_day(snapshot, body, day))
        day += timedelta(days=1)
    return sum(values) / len(values) if values else 1.0


def _monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


# ── training ─────────────────────────────────────────────────────────────────────

def _session_flags(sessions: list[SessionRow]) -> dict[str, list[str]]:
    """R-PLAUS v2 on whole sessions: duplicates are suspended, retro-logged ones only marked."""
    flags: dict[str, list[str]] = defaultdict(list)
    ordered = sorted(sessions, key=lambda s: s.started_at)
    signatures: list[tuple[datetime, tuple]] = []
    for session in ordered:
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


def set_bookings(snapshot: Snapshot, flags: dict[str, list[str]]) -> list[Expected]:
    """R-SATZ: one booking per completed session; a weekly counter per muscle group runs along its curve."""
    out: list[Expected] = []
    counters: dict[tuple[date, str], float] = defaultdict(float)
    for session in sorted(snapshot.sessions, key=lambda s: s.started_at):
        week = _monday(session.day)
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
                    funken = rules.set_funken(before, weight)
                    counters[(week, group)] = before + weight
                    item = per_group.setdefault(group, {"from": before, "to": before, "funken": 0.0, "sets": 0.0})
                    item["to"] = before + weight
                    item["funken"] += funken
                    item["sets"] += weight
                    total += funken
        if session.day < snapshot.start_on:
            continue
        groups = [
            {"muscle": MUSCLE_LABELS.get(g, g), "sets": round(v["sets"], 1), "from": round(v["from"], 1),
             "to": round(v["to"], 1), "funken": round(v["funken"], 1)}
            for g, v in sorted(per_group.items(), key=lambda kv: -kv[1]["funken"])
        ]
        parts = [f"{g['muscle']} {num(g['from'])}→{num(g['to'])}: {num(g['funken'])}" for g in groups]
        expected = Expected(
            key=f"satz:{session.id}", rule="R-SATZ", day=session.day, funken=0.0 if suspended else total,
            source_type="einheit", source_id=session.id, title=f"Sätze · {session.name}",
            inputs={"sets": session.set_count, "muscles": groups, "week": week.isoformat()},
            calc="; ".join(parts) if parts else "keine Arbeitssätze mit bekanntem Muskel",
            reason="Wochenzähler pro Muskelgruppe auf der Kurve 60 · (1 − e^(−Sätze : 8)); Hauptmuskel 1, andere Gruppen ½ Satz",
            flags=list(flags.get(session.id, [])),
        )
        if suspended:
            expected.flags.append("ausgesetzt")
            expected.reason = "ausgesetzt: dieselbe Einheit wurde innerhalb von 10 Minuten zweimal eingetragen (R-PLAUS v2)"
            expected.inputs["would_be"] = round(total, 1)
        out.append(expected)
    return out


def pr_bookings(snapshot: Snapshot, flags: dict[str, list[str]], body: Body | None = None) -> list[Expected]:
    """R-PR: one booking per exercise identity and training day (the best set of that day)."""
    best: dict[str, dict[date, tuple[float, str, str, str]]] = defaultdict(dict)
    for session in snapshot.sessions:
        if "doppelt" in flags.get(session.id, []):
            continue
        for exercise in session.exercises:
            values = [v for v in (rules.e1rm(s.weight, s.reps) for s in exercise.sets) if v]
            if not values:
                continue
            top = max(values)
            top_set = max(exercise.sets, key=lambda s: rules.e1rm(s.weight, s.reps) or 0)
            current = best[exercise.identity].get(session.day)
            if current is None or top > current[0]:
                label = f"{de(top_set.weight or 0, 1)} kg × {top_set.reps}"
                best[exercise.identity][session.day] = (top, exercise.name, session.id, label)
    body = body or Body(snapshot.weights)
    out: list[Expected] = []
    for identity, by_day in best.items():
        days = sorted(by_day)
        for index, day in enumerate(days):
            value, name, session_id, label = by_day[day]
            if day < snapshot.start_on:
                continue
            base = max((by_day[d][0] for d in days[:index]), default=None)
            gap = (day - days[index - 1]).days if index else None
            n_month = sum(1 for d in days[:index] if d.year == day.year and d.month == day.month)
            p, phase = p_for_day(snapshot, body, day)
            result = rules.pr_funken(value, base, lifetime_index=index, gap_days=gap, n_month=n_month, p=p)
            if result.reason == "kein_rekord":
                continue
            expected = Expected(
                key=f"pr:{identity}:{day.isoformat()}", rule="R-PR", day=day, funken=result.funken,
                source_type="einheit", source_id=session_id, title=f"Rekord · {name}",
                inputs={"exercise": name, "best_set": label, "e1rm": round(value, 1),
                        "base": round(base, 1) if base else None, "delta_pct": round(result.delta * 100, 1) if result.delta is not None else None,
                        "training_day": index + 1, "n_month": n_month, "gap_days": gap, "p": round(p, 3), "phase": phase},
            )
            if result.reason == "rekord":
                if result.delta is not None and result.delta > PLAUS_E1RM_JUMP:
                    expected.funken = 0.0
                    expected.flags.append("ausgesetzt")
                    expected.inputs["would_be"] = round(result.funken, 1)
                    expected.reason = f"ausgesetzt: e1RM-Sprung von {pct(result.delta)} bei einer eingebrannten Übung (R-PLAUS v2)"
                    expected.calc = f"{label} = e1RM {de(value, 1)} gegen {de(base, 1)}"
                else:
                    expected.calc = (f"{label} = e1RM {de(value, 1)} gegen {de(base, 1)} ({signed(result.delta * 100, 1)} %) · "
                                     f"E {de(result.e, 2)} ({n_month + 1}. Mal im Monat) · M {de(result.m, 2)} · P {de(p, 2)} ({PHASE_LABEL[phase]}) "
                                     f"→ 20 · {de(result.e, 2)} · {de(result.m, 2)} · {de(p, 2)}")
                    expected.reason = "neuer Bestwert"
            elif result.reason == "einbrennen":
                if base is None or value <= base:
                    continue
                expected.calc = f"{label} = e1RM {de(value, 1)} · {index + 1}. Einheit überhaupt"
                expected.reason = "Einbrennen: die ersten 3 Einheiten einer Übung setzen nur die Basis"
            elif result.reason == "wiedereinstieg":
                if value <= (base or 0):
                    continue
                expected.calc = f"{label} = e1RM {de(value, 1)} · letzte Ausführung vor {gap} Tagen"
                expected.reason = "Wiedereinstieg nach mehr als 28 Tagen: neue Basis"
            out.append(expected)
    return out


# ── nutrition ────────────────────────────────────────────────────────────────────

def nutrition_bookings(snapshot: Snapshot, body: Body) -> list[Expected]:
    out: list[Expected] = []
    for day, row in sorted(snapshot.nutrition.items()):
        if day < snapshot.start_on or day > snapshot.today or row.entries == 0:
            continue
        settled = day <= snapshot.settled_until
        complete = row.kcal >= rules.COMPLETE_DAY_KCAL
        # R-TRACK
        if not settled:
            out.append(Expected(key=f"track:{day.isoformat()}", rule="R-TRACK", day=day, funken=5.0, source_type="ernaehrung",
                                source_id=day.isoformat(), title="Tracken", provisional=True,
                                inputs={"entries": row.entries}, calc="erster Eintrag des Tages → 5",
                                reason="glimmt bis zum Abstich; fest, wenn der Tag mindestens 1.000 kcal hat"))
        else:
            out.append(Expected(key=f"track:{day.isoformat()}", rule="R-TRACK", day=day, funken=5.0 if complete else 0.0,
                                source_type="ernaehrung", source_id=day.isoformat(), title="Tracken",
                                inputs={"entries": row.entries, "kcal": round(row.kcal)},
                                calc=f"{de(row.kcal)} kcal {'≥' if complete else '<'} 1.000 → {5 if complete else 0}",
                                reason="bestätigt" if complete else "verfallen: Tag unvollständig"))
        if not settled or not complete:
            continue
        goal = goal_for(snapshot.goals, day)
        if goal is None:
            continue
        kg = body.body_kg(day)
        phase = phase_for(snapshot.weight_goal, kg)
        tdee = tdee_for(snapshot.tdee_points, day)
        d = rules.difficulty(tdee, goal.kcal, kg, phase)
        if row.kcal > PLAUS_DAY_KCAL:
            out.append(Expected(key=f"kcal:{day.isoformat()}", rule="R-KCAL", day=day, funken=0.0, source_type="ernaehrung",
                                source_id=day.isoformat(), title="Kalorien", flags=["ausgesetzt"],
                                inputs={"kcal": round(row.kcal)},
                                reason="ausgesetzt: mehr als 6.000 kcal an einem Tag (R-PLAUS v2)"))
            continue
        k = rules.kcal_funken(row.kcal, goal.kcal, phase, d)
        if k.in_band:
            calc = f"{de(row.kcal)} / {de(goal.kcal)} kcal ({signed(k.deviation * 100, 1)} %), im Band · D {de(d, 2)} → 30 · {de(d, 2)}"
        elif k.funken == 0 and row.kcal < rules.KCAL_STARVE_SHARE * goal.kcal:
            calc = f"{de(row.kcal)} / {de(goal.kcal)} kcal ({signed(k.deviation * 100, 1)} %), unter 80 % des Ziels → 0"
        else:
            side = "darunter" if k.deviation < 0 else "darüber"
            calc = (f"{de(row.kcal)} / {de(goal.kcal)} kcal ({signed(k.deviation * 100, 1)} %), {de(k.distance * 100, 1)} % {side} · "
                    f"S {de(k.s, 2)} · D {de(d, 2)} → 20 · {de(k.s, 2)} · {de(d, 2)}")
        out.append(Expected(key=f"kcal:{day.isoformat()}", rule="R-KCAL", day=day, funken=k.funken, source_type="ernaehrung",
                            source_id=day.isoformat(), title="Kalorien",
                            inputs={"kcal": round(row.kcal), "goal": round(goal.kcal), "deviation_pct": round(k.deviation * 100, 1),
                                    "phase": phase, "d": round(d, 3), "tdee": round(tdee) if tdee else None, "in_band": k.in_band},
                            calc=calc, reason=f"Band {PHASE_LABEL[phase]}"))
        p_funken, p_target, shortfall = rules.protein_funken(row.protein, goal.protein, kg)
        out.append(Expected(key=f"prot:{day.isoformat()}", rule="R-PROT", day=day, funken=p_funken, source_type="ernaehrung",
                            source_id=day.isoformat(), title="Protein",
                            inputs={"protein": round(row.protein), "goal": round(goal.protein), "counted_goal": round(p_target, 1),
                                    "body_kg": round(kg, 1) if kg else None},
                            calc=(f"{de(row.protein)} / {de(p_target, 1)} g erreicht → 30" if shortfall == 0 else
                                  f"{de(row.protein)} / {de(p_target, 1)} g ({de(shortfall * 100, 1)} % darunter) → 20 · {de(p_funken / 20, 3)}"),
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
        funken = rules.weigh_funken(s)
        expected = Expected(key=f"wieg:{day.isoformat()}", rule="R-WIEG", day=day, funken=funken, source_type="waage",
                            source_id=day.isoformat(), title="Wiegen", provisional=day > snapshot.settled_until,
                            inputs={"streak": s, "kg": round(body.daily[day], 1)},
                            calc=f"Serie {s} Tage → 5 · (1 + 0,5 · ln(1 + {s} : 7)) = {de(funken, 1)}",
                            reason="einmal pro Tag")
        if day in body.outliers:
            expected.flags.append("nicht im Trend")
            expected.reason = f"zählt, aber nicht im Trend: {body.outliers[day]} (R-PLAUS v2)"
        out.append(expected)
    return out


def trend_bookings(snapshot: Snapshot, body: Body) -> list[Expected]:
    out: list[Expected] = []
    goal = snapshot.weight_goal
    if goal is None or goal.target_kg is None or goal.target_date is None:
        return out
    monday = _monday(snapshot.start_on)
    while monday + timedelta(days=6) <= snapshot.settled_until:
        sunday = monday + timedelta(days=6)
        week_start = monday
        monday += timedelta(days=7)
        if sunday < snapshot.start_on or goal.target_date <= sunday:
            continue
        trend = body.trend(sunday)
        if trend is None:
            continue
        weeks_left = (goal.target_date - sunday).days / 7
        required = (goal.target_kg - trend["end_trend_kg"]) / weeks_left
        actual = trend["slope_per_day"] * 7
        sigma = trend["slope_stderr_per_day"] * 7
        result = rules.trend_funken(required, actual, sigma, trend["end_trend_kg"], tdee_for(snapshot.tdee_points, sunday))
        if result is None:
            continue
        out.append(Expected(
            key=f"trend:{week_start.isoformat()}", rule="R-TREND", day=sunday, funken=result.funken, source_type="woche",
            source_id=week_start.isoformat(), title="Wochentrend",
            inputs={"required": round(result.target_pace, 3), "actual": round(actual, 3), "sigma": round(sigma, 3),
                    "q": round(result.q, 2), "t": round(result.t, 3), "c": round(result.c, 3), "d": round(result.d, 3),
                    "trend_kg": round(trend["end_trend_kg"], 2)},
            calc=(f"Soll {signed(result.target_pace, 2)} kg/W, Ist {signed(actual, 2)} → q {de(result.q, 2)} · T {de(result.t, 2)} · "
                  f"c {de(result.c, 2)} · D {de(result.d, 2)} → 60 · {de(result.d, 2)} · {de(result.t, 2)} · {de(result.c, 2)}"),
            reason=f"Woche {short_day(week_start)}–{short_day(sunday)}"))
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
            for percent, base in rules.MILESTONES:
                if share >= percent / 100 and percent not in reached:
                    reached.add(percent)
                    kg = trend["end_trend_kg"]
                    phase = phase_for(goal, start)
                    current_goal = goal_for(snapshot.goals, day)
                    d = rules.difficulty(tdee_for(snapshot.tdee_points, day), current_goal.kcal if current_goal else None, kg, phase)
                    out.append(Expected(
                        key=f"meil:{signature}:{percent}", rule="R-MEIL", day=day, funken=base * d, source_type="ziel",
                        source_id=signature, title=f"Meilenstein {percent} %",
                        inputs={"start_kg": round(start, 2), "target_kg": goal.target_kg, "trend_kg": round(kg, 2),
                                "share_pct": round(share * 100, 1), "d": round(d, 3)},
                        calc=f"({de(kg, 1)} − {de(start, 1)}) : ({de(goal.target_kg, 1)} − {de(start, 1)}) = {pct(share)} → {de(base)} · {de(d, 2)}",
                        reason="Start ist das Trendgewicht beim Duellstart bzw. bei der letzten Zieländerung"))
        day += timedelta(days=1)
    return out


# ── all together ─────────────────────────────────────────────────────────────────

def week_muscles(snapshot: Snapshot, monday: date, until: date) -> list[dict]:
    """This week's sets per muscle group on the curve, with the Funken the curve gives them (R-SATZ)."""
    flags = _session_flags(snapshot.sessions)
    tally = muscle_catalogue.Tally()
    for session in snapshot.sessions:
        if monday <= session.day <= until and "doppelt" not in flags.get(session.id, []):
            for exercise in session.exercises:
                tally.add(exercise.primary, exercise.secondaries, len(exercise.sets))
    rows = muscle_catalogue.group_rows(tally)
    for row in rows:
        row["funken"] = round(rules.set_curve(tally.groups.get(row["group"], 0.0)), 1)
        row["next_funken"] = round(rules.set_funken(tally.groups.get(row["group"], 0.0), 1.0), 1)
    return rows


def expected_bookings(snapshot: Snapshot) -> list[Expected]:
    body = Body(snapshot.weights)
    flags = _session_flags(snapshot.sessions)
    from app.services.feuerprobe import orders   # orders builds on this module

    prs = pr_bookings(snapshot, flags, body)
    items = (set_bookings(snapshot, flags) + prs + nutrition_bookings(snapshot, body)
             + weigh_bookings(snapshot, body) + trend_bookings(snapshot, body) + milestone_bookings(snapshot, body)
             + orders.order_bookings(snapshot, body, flags, prs))
    for item in items:
        item.funken = round(item.funken, 1)
    return items


def session_flags(snapshot: Snapshot) -> dict[str, list[str]]:
    return _session_flags(snapshot.sessions)


__all__ = ["Snapshot", "SessionRow", "ExerciseRow", "SetRow", "NutritionDayRow", "GoalRow", "WeightGoalRow", "OrderRow",
           "Expected", "Body", "expected_bookings", "goal_for", "tdee_for", "phase_for", "d_for_day", "p_for_day", "mean_d", "MUSCLE_LABELS"]
