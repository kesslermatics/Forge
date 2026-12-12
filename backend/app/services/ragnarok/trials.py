"""Prüfungen: the task on the Runenstein that opens the next Schmiede stage (docs/spiel-konzept.md, 11.5).

When the XP reach the next stage, Python drafts every template it can fill from the player's own history,
drops what happens anyway (a task met in most past windows without trying), prefers the weakest area and
the player's phase, never repeats the last ones, and sets the numbers so that active effort usually makes
it in the first attempt. Heid (the LLM) only writes the announcement; the numbers are Python's.

A trial runs for the rest of its first day and seven more. Training counts from the moment the trial
appears; food and the scale count per day, food only once the day is settled (04:00 the next morning).
A missed trial costs nothing: three days later a Nachprüfung comes, never harder than the first.
"""
from __future__ import annotations

import hashlib
import math
import statistics
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from typing import Callable

from sqlalchemy.orm import Session

from app.models import RagnarokProfile, RagnarokTrial
from app.services import muscles, records
from app.services.ragnarok import rules
from app.services.ragnarok.data import BERLIN, aware
from app.services.ragnarok.engine import (
    MUSCLE_LABELS, Body, SessionRow, Snapshot, goal_for, lift_days, phase_for, session_flags, valid_sessions,
)
from app.services.ragnarok.format import de, num

WINDOW_EXTRA_DAYS = 7         # the first day plus seven more
RETRY_PAUSE_DAYS = 3
HISTORY_WINDOWS = 7           # past windows of 8 days that set the numbers (8 weeks)
INCIDENTAL_MAX = 0.4          # met in more past windows than this without trying: no task
INCIDENTAL_MAX_TITLE = 0.5
RECENT_DAYS = 28
AREAS = ("training", "ernaehrung", "waage")
AREA_LABEL = {"training": "Training", "ernaehrung": "Ernährung", "waage": "Waage"}


# ── context and measures ─────────────────────────────────────────────────────────

@dataclass
class Ctx:
    snapshot: Snapshot
    body: Body
    flags: dict[str, list[str]]
    sessions: list[SessionRow] = field(default_factory=list)
    _lifts: dict | None = None

    @classmethod
    def of(cls, snapshot: Snapshot) -> "Ctx":
        flags = session_flags(snapshot.sessions)
        return cls(snapshot, Body(snapshot.weights), flags, valid_sessions(snapshot, flags))

    @property
    def lifts(self) -> dict:
        if self._lifts is None:
            self._lifts = lift_days(self.snapshot, self.flags)
        return self._lifts


def day_start(day: date) -> datetime:
    return datetime.combine(day, time(0, 0), tzinfo=BERLIN)


def _in_window(session: SessionRow, start: datetime, end: date) -> bool:
    return session.started_at >= start and session.day <= end


def group_sets(ctx: Ctx, group: str, start: datetime, end: date) -> float:
    total = 0.0
    for session in ctx.sessions:
        if _in_window(session, start, end):
            for exercise in session.exercises:
                total += muscles.group_contributions(exercise.primary, exercise.secondaries).get(group, 0.0) * len(exercise.sets)
    return total


def all_group_sets(ctx: Ctx, start: datetime, end: date) -> dict[str, float]:
    tally = muscles.Tally()
    for session in ctx.sessions:
        if _in_window(session, start, end):
            for exercise in session.exercises:
                tally.add(exercise.primary, exercise.secondaries, len(exercise.sets))
    return {group: tally.groups.get(group, 0.0) for group in muscles.GROUPS}


def training_days(ctx: Ctx, start: datetime, end: date) -> int:
    return len({s.day for s in ctx.sessions if _in_window(s, start, end) and s.set_count > 0})


def lift_best(ctx: Ctx, identity: tuple[str, str], kind: str, start: datetime, end: date) -> tuple[float, str] | None:
    best = None
    for session in ctx.sessions:
        if not _in_window(session, start, end):
            continue
        for exercise in session.exercises:
            if exercise.identity != identity:
                continue
            top = exercise.top()
            if top and top[0] == kind and (best is None or top[1] > best[0]):
                item = top[2]
                best = (top[1], f"{item.reps} Wdh." if kind == "reps" else f"{de(item.weight or 0, 1)} kg × {item.reps}")
    return best


def lift_base(ctx: Ctx, identity: tuple[str, str], kind: str, before: datetime) -> float | None:
    """The best value of a lift from every session that started before ``before``."""
    values = []
    for session in ctx.sessions:
        if session.started_at >= before:
            continue
        for exercise in session.exercises:
            if exercise.identity == identity and (top := exercise.top()) and top[0] == kind:
                values.append(top[1])
    return max(values) if values else None


def zielsatz_best(ctx: Ctx, identity: tuple[str, str], weight: float, reps: int, start: datetime, end: date) -> tuple[bool, str | None]:
    best = None
    for session in ctx.sessions:
        if not _in_window(session, start, end):
            continue
        for exercise in session.exercises:
            if exercise.identity != identity:
                continue
            for item in exercise.sets:
                if item.weight is None or item.reps is None:
                    continue
                if item.weight >= weight - 1e-6 and item.reps >= reps:
                    return True, f"{de(item.weight, 1)} kg × {item.reps}"
                if best is None or (item.weight, item.reps) > best:
                    best = (item.weight, item.reps)
    return False, (f"{de(best[0], 1)} kg × {best[1]}" if best else None)


def record_lifts(ctx: Ctx, start: datetime, end: date) -> list[str]:
    """Names of the lifts that set a real record (burnt in, not a re-entry) in the window."""
    names = []
    for (identity, kind), by_day in ctx.lifts.items():
        days = sorted(by_day)
        for index, day in enumerate(days):
            if day > end or day < start.date():
                continue
            if not any(s.day == day and s.started_at >= start for s in ctx.sessions):
                continue
            base = max((by_day[d][0] for d in days[:index]), default=None)
            gap = (day - days[index - 1]).days if index else None
            if rules.pr_xp(by_day[day][0], base, lifetime_index=index, gap_days=gap, kind=kind).reason in ("rekord", "ausgesetzt"):
                names.append(by_day[day][1])
                break
    return names


def _protein_ok(ctx: Ctx, day: date) -> bool | None:
    row = ctx.snapshot.nutrition.get(day)
    goal = goal_for(ctx.snapshot.goals, day)
    if goal is None:
        return None
    if row is None or row.kcal < rules.COMPLETE_DAY_KCAL:
        return False
    return rules.protein_xp(row.protein, goal.protein, ctx.body.body_kg(day))[2] == 0


def _band_ok(ctx: Ctx, day: date) -> bool | None:
    row = ctx.snapshot.nutrition.get(day)
    goal = goal_for(ctx.snapshot.goals, day)
    if goal is None:
        return None
    if row is None or row.kcal < rules.COMPLETE_DAY_KCAL:
        return False
    return rules.kcal_xp(row.kcal, goal.kcal, phase_for(ctx.snapshot.weight_goal, ctx.body.body_kg(day))).in_band


def _tracked_ok(ctx: Ctx, day: date) -> bool:
    row = ctx.snapshot.nutrition.get(day)
    return row is not None and row.kcal >= rules.COMPLETE_DAY_KCAL


def _weighed_ok(ctx: Ctx, day: date) -> bool:
    return bool(ctx.snapshot.weights.get(day))


DAY_TESTS: dict[str, tuple[Callable[[Ctx, date], bool | None], bool]] = {
    # test, judged only once the day is settled
    "protein": (_protein_ok, True),
    "band": (_band_ok, True),
    "tracken": (_tracked_ok, True),
    "wiegen": (_weighed_ok, False),
}


def day_states(ctx: Ctx, test: str, start: date, end: date, *, live: bool) -> list[dict]:
    """Per window day: ok | miss | open (today or not settled yet) | future."""
    check, needs_settling = DAY_TESTS[test]
    limit = ctx.snapshot.settled_until if needs_settling else ctx.snapshot.today
    out, day = [], start
    while day <= end:
        if not live or day <= limit:
            value = check(ctx, day)
            state = "ok" if value else "miss"
            if live and not value and day == ctx.snapshot.today:
                state = "open"
        elif day <= ctx.snapshot.today:
            state = "ok" if (check(ctx, day) and not needs_settling) else "open"
        else:
            state = "future"
        out.append({"date": day.isoformat(), "state": state})
        day += timedelta(days=1)
    return out


def _longest_run(states: list[dict]) -> int:
    best = run = 0
    for item in states:
        run = run + 1 if item["state"] == "ok" else 0
        best = max(best, run)
    return best


# ── templates ────────────────────────────────────────────────────────────────────

@dataclass
class Result:
    done: bool
    have: float
    need: float
    text: str                     # short live state, e.g. "3 von 5 Tagen"
    days: list[dict] | None = None
    missing: str = ""             # what was missing, in words, for Heid and the Nachprüfung
    seen: str | None = None       # the best set seen so far, for record tasks


def _count_text(have: float, need: float, unit: str) -> str:
    return f"{num(min(have, need))} von {num(need)} {unit}"


def eval_saetze_gruppe(p: dict, ctx: Ctx, start: datetime, end: date, live: bool) -> Result:
    have = group_sets(ctx, p["group"], start, end)
    left = max(0.0, p["need"] - have)
    return Result(have >= p["need"] - 1e-9, round(have, 1), p["need"], _count_text(round(have * 2) / 2, p["need"], "Sätzen"),
                  missing=f"{num(round(left * 2) / 2)} Sätze {MUSCLE_LABELS.get(p['group'], p['group'])}" if left else "")


def eval_trainingstage(p: dict, ctx: Ctx, start: datetime, end: date, live: bool) -> Result:
    have = training_days(ctx, start, end)
    left = max(0, p["need"] - have)
    return Result(have >= p["need"], have, p["need"], _count_text(have, p["need"], "Trainingstagen"),
                  missing=f"{left} Trainingstag{'e' if left != 1 else ''}" if left else "")


def eval_bestwert(p: dict, ctx: Ctx, start: datetime, end: date, live: bool) -> Result:
    best = lift_best(ctx, tuple(p["identity"]), p["kind"], start, end)
    done = best is not None and best[0] > p["base"] + 1e-9
    return Result(done, best[0] if best else 0.0, p["base"], "geschafft" if done else ("noch nicht übertroffen" if best else "noch nicht trainiert"),
                  missing="" if done else ("der Bestwert" if best else "die Übung"), seen=best[1] if best else None)


def eval_zielsatz(p: dict, ctx: Ctx, start: datetime, end: date, live: bool) -> Result:
    done, seen = zielsatz_best(ctx, tuple(p["identity"]), p["weight"], p["reps"], start, end)
    return Result(done, 1.0 if done else 0.0, 1.0, "geschafft" if done else ("noch nicht geschafft" if seen else "noch nicht trainiert"),
                  missing="" if done else "der Zielsatz", seen=seen)


def eval_bestwerte_mehrere(p: dict, ctx: Ctx, start: datetime, end: date, live: bool) -> Result:
    names = record_lifts(ctx, start, end)
    left = max(0, p["need"] - len(names))
    return Result(len(names) >= p["need"], len(names), p["need"], _count_text(len(names), p["need"], "Übungen"),
                  missing=f"{left} Bestwert{'e' if left != 1 else ''}" if left else "", seen=", ".join(names) or None)


def eval_alle_gruppen(p: dict, ctx: Ctx, start: datetime, end: date, live: bool) -> Result:
    sets = all_group_sets(ctx, start, end)
    covered = [g for g, v in sets.items() if v >= p["sets"] - 1e-9]
    lacking = [MUSCLE_LABELS[g] for g, v in sets.items() if v < p["sets"] - 1e-9]
    return Result(len(covered) >= len(muscles.GROUPS), len(covered), len(muscles.GROUPS),
                  _count_text(len(covered), len(muscles.GROUPS), "Gruppen"), missing=", ".join(lacking),
                  seen=None)


def _days_template(test: str, unit: str, label: str) -> Callable:
    def evaluate(p: dict, ctx: Ctx, start: datetime, end: date, live: bool) -> Result:
        states = day_states(ctx, test, start.date(), end, live=live)
        have = sum(1 for item in states if item["state"] == "ok")
        left = max(0, p["need"] - have)
        return Result(have >= p["need"], have, p["need"], _count_text(have, p["need"], unit), days=states,
                      missing=f"{left} {'Tag' if left == 1 else 'Tage'} {label}" if left else "")
    return evaluate


def _series_template(test: str, label: str) -> Callable:
    def evaluate(p: dict, ctx: Ctx, start: datetime, end: date, live: bool) -> Result:
        states = day_states(ctx, test, start.date(), end, live=live)
        run = _longest_run(states)
        current = 0
        for item in states:
            if item["state"] in ("future", "open"):
                break
            current = current + 1 if item["state"] == "ok" else 0
        return Result(run >= p["need"], run, p["need"], f"{current} in Folge" if run < p["need"] else f"{p['need']} in Folge",
                      days=states, missing="" if run >= p["need"] else f"die Serie {label}")
    return evaluate


@dataclass(frozen=True)
class Template:
    key: str
    area: str
    title: bool                   # one of the harder title-boundary tasks
    evaluate: Callable[..., Result]
    instant: bool                 # passes the moment it is met (training); else on a settled day


TEMPLATES: dict[str, Template] = {t.key: t for t in (
    Template("saetze_gruppe", "training", False, eval_saetze_gruppe, True),
    Template("trainingstage", "training", False, eval_trainingstage, True),
    Template("bestwert", "training", False, eval_bestwert, True),
    Template("zielsatz", "training", False, eval_zielsatz, True),
    Template("protein_tage", "ernaehrung", False, _days_template("protein", "Tagen", "mit Proteinziel"), False),
    Template("band_tage", "ernaehrung", False, _days_template("band", "Tagen", "im Kalorienband"), False),
    Template("tracken_tage", "ernaehrung", False, _days_template("tracken", "Tagen", "vollständig getrackt"), False),
    Template("wiegen_tage", "waage", False, _days_template("wiegen", "Tagen", "gewogen"), False),
    Template("protein_serie", "ernaehrung", True, _series_template("protein", "beim Protein"), False),
    Template("band_serie", "ernaehrung", True, _series_template("band", "im Kalorienband"), False),
    Template("waage_serie", "waage", True, _series_template("wiegen", "auf der Waage"), False),
    Template("alle_gruppen", "training", True, eval_alle_gruppen, True),
    Template("bestwerte_mehrere", "training", True, eval_bestwerte_mehrere, True),
    Template("trainingstage_hart", "training", True, eval_trainingstage, True),
)}


def task_text(template: str, p: dict) -> str:
    if template == "saetze_gruppe":
        return f"{num(p['need'])} Sätze {MUSCLE_LABELS.get(p['group'], p['group'])}"
    if template in ("trainingstage", "trainingstage_hart"):
        return f"{p['need']} Trainingstage"
    if template == "bestwert":
        return f"Neuer Bestwert: {p['exercise']}"
    if template == "zielsatz":
        return f"{p['exercise']}: {de(p['weight'], 1)} kg × {p['reps']}"
    if template == "protein_tage":
        return f"An {p['need']} Tagen das Proteinziel"
    if template == "band_tage":
        return f"An {p['need']} Tagen im Kalorienband"
    if template == "tracken_tage":
        return f"{p['need']} Tage vollständig tracken"
    if template == "wiegen_tage":
        return f"An {p['need']} Tagen wiegen"
    if template == "protein_serie":
        return f"{p['need']} Tage in Folge das Proteinziel"
    if template == "band_serie":
        return f"{p['need']} Tage in Folge im Kalorienband"
    if template == "waage_serie":
        return f"{p['need']} Tage in Folge wiegen"
    if template == "alle_gruppen":
        return f"Jede Muskelgruppe mindestens {num(p['sets'])} Sätze"
    if template == "bestwerte_mehrere":
        return f"Bestwerte in {p['need']} verschiedenen Übungen"
    return template


def task_hint(template: str, p: dict) -> str:
    """One line under the task: what counts."""
    if template == "saetze_gruppe":
        return "Hauptmuskel zählt ganz, Hilfsmuskel halb. Nur Training ab jetzt."
    if template in ("trainingstage", "trainingstage_hart"):
        return "Ein Tag mit mindestens einer abgeschlossenen Einheit."
    if template == "bestwert":
        shown = f"{num(p['base'])} Wiederholungen" if p["kind"] == "reps" else f"geschätztes Maximum {de(p['base'], 1)} kg"
        return f"Zu schlagen: {shown}{' an ' + p['machine'] if p.get('machine') else ''}."
    if template == "zielsatz":
        return f"Ein Satz mit mindestens {de(p['weight'], 1)} kg und {p['reps']} Wiederholungen{' an ' + p['machine'] if p.get('machine') else ''}."
    if template in ("protein_tage", "protein_serie"):
        return "Ein Tag zählt, wenn er vollständig getrackt ist und das Proteinziel erreicht; entschieden um 4 Uhr früh."
    if template in ("band_tage", "band_serie"):
        return "Ein Tag zählt, wenn die Kalorien im Band deiner Phase liegen; entschieden um 4 Uhr früh."
    if template == "tracken_tage":
        return "Ein Tag zählt ab 1.000 kcal; entschieden um 4 Uhr früh."
    if template in ("wiegen_tage", "waage_serie"):
        return "Einmal am Tag auf die Waage."
    if template == "alle_gruppen":
        return "Brust, Rücken, Schultern, Bizeps, Trizeps, Quadrizeps, Beinbeuger, Gesäß, Waden und Bauch."
    if template == "bestwerte_mehrere":
        return "Jede Übung zählt einmal; die ersten drei Einheiten einer Übung setzen nur die Basis."
    return ""


# ── drafting ─────────────────────────────────────────────────────────────────────

@dataclass
class Draft:
    template: str
    params: dict
    rate: float | None            # share of past windows met without trying
    area: str = ""

    def __post_init__(self) -> None:
        self.area = TEMPLATES[self.template].area


def _past_windows(ctx: Ctx, start: datetime) -> list[tuple[datetime, date]]:
    first = start.astimezone(BERLIN).date()
    windows = []
    for k in range(1, HISTORY_WINDOWS + 1):
        begin = first - timedelta(days=(WINDOW_EXTRA_DAYS + 1) * k)
        windows.append((day_start(begin), begin + timedelta(days=WINDOW_EXTRA_DAYS)))
    return windows


def _active_windows(ctx: Ctx, windows: list[tuple[datetime, date]], area: str) -> list[tuple[datetime, date]]:
    """Windows after the player started with this area at all (before that the past says nothing)."""
    if area == "training":
        first = min((s.day for s in ctx.sessions), default=None)
    elif area == "ernaehrung":
        first = min((d for d, r in ctx.snapshot.nutrition.items() if r.kcal >= rules.COMPLETE_DAY_KCAL), default=None)
    else:
        first = min(ctx.snapshot.weights, default=None)
    if first is None:
        return []
    return [(begin, end) for begin, end in windows if end >= first]


def _rate(template: str, params: dict, ctx: Ctx, windows: list[tuple[datetime, date]]) -> float | None:
    if not windows:
        return None
    hits = sum(1 for begin, end in windows if TEMPLATES[template].evaluate(params, ctx, begin, end, False).done)
    return hits / len(windows)


def _need(values: list[float], floor: float, cap: float, plus: float) -> float:
    """At least the upper quartile of the past windows and the median plus a bit: met with effort, not by chance."""
    if not values:
        return floor
    ordered = sorted(values)
    p75 = ordered[min(len(ordered) - 1, math.ceil(0.75 * len(ordered)) - 1)]
    return min(cap, max(floor, math.ceil(max(p75, statistics.median(ordered) + plus))))


def _series(ctx: Ctx, test: str, windows) -> list[float]:
    return [float(sum(1 for item in day_states(ctx, test, b.date(), e, live=False) if item["state"] == "ok")) for b, e in windows]


def drafts(ctx: Ctx, start: datetime, *, title: bool) -> list[Draft]:
    snapshot = ctx.snapshot
    windows = _past_windows(ctx, start)
    train_w = _active_windows(ctx, windows, "training")
    food_w = _active_windows(ctx, windows, "ernaehrung")
    scale_w = _active_windows(ctx, windows, "waage")
    has_goal = goal_for(snapshot.goals, start.date()) is not None
    out: list[Draft] = []

    limit = INCIDENTAL_MAX_TITLE if title else INCIDENTAL_MAX

    def add(template: str, params: dict, area_windows, cap: float | None = None, step: float = 1) -> None:
        """A count that happens anyway in too many past windows is raised step by step up to ``cap``."""
        rate = _rate(template, params, ctx, area_windows)
        while cap is not None and rate is not None and rate > limit and params["need"] + step <= cap:
            params = {**params, "need": params["need"] + step}
            rate = _rate(template, params, ctx, area_windows)
        out.append(Draft(template, params, rate))

    days = [float(training_days(ctx, b, e)) for b, e in train_w]
    recent = [s for s in ctx.sessions if s.day >= start.date() - timedelta(days=RECENT_DAYS) and s.started_at < start]
    if not title:
        add("trainingstage", {"need": int(_need(days, 2, 6, 1))}, train_w, cap=6)
        # the weakest muscle groups by sets per window
        per_group = {g: [group_sets(ctx, g, b, e) for b, e in train_w] for g in muscles.GROUPS}
        weakest = sorted(muscles.GROUPS, key=lambda g: (statistics.mean(per_group[g]) if per_group[g] else 0.0, g))[:3]
        for group in weakest:
            need = _need(per_group[group], 4, 20, 3)
            add("saetze_gruppe", {"group": group, "need": need}, train_w, cap=24, step=2)
        for draft in _record_drafts(ctx, start, recent):
            out.append(draft)
        if has_goal:
            add("protein_tage", {"need": int(_need(_series(ctx, "protein", food_w), 3, 7, 2))}, food_w, cap=7)
            add("band_tage", {"need": int(_need(_series(ctx, "band", food_w), 3, 7, 2))}, food_w, cap=7)
        add("tracken_tage", {"need": int(_need(_series(ctx, "tracken", food_w), 3, 7, 2))}, food_w, cap=7)
        add("wiegen_tage", {"need": int(_need(_series(ctx, "wiegen", scale_w), 3, 7, 2))}, scale_w, cap=7)
    else:
        add("trainingstage_hart", {"need": int(_need(days, 3, 7, 2))}, train_w, cap=7)
        sets = 4.0
        for candidate in (4.0, 6.0, 8.0):
            sets = candidate
            if (_rate("alle_gruppen", {"sets": candidate}, ctx, train_w) or 0.0) <= INCIDENTAL_MAX_TITLE:
                break
        add("alle_gruppen", {"sets": sets}, train_w)
        counts = [float(len(record_lifts(ctx, b, e))) for b, e in train_w]
        add("bestwerte_mehrere", {"need": int(_need(counts, 3, 8, 2))}, train_w, cap=8)
        if has_goal:
            add("protein_serie", {"need": 7}, food_w)
            add("band_serie", {"need": 7}, food_w)
        add("waage_serie", {"need": 7}, scale_w)
    return [d for d in out if d.rate is None or d.rate <= limit]


def _record_drafts(ctx: Ctx, start: datetime, recent: list[SessionRow]) -> list[Draft]:
    """Bestwert and Zielsatz for lifts trained regularly, burnt in, where a record is possible but not a given."""
    exposures: dict[tuple, int] = {}
    names: dict[tuple, tuple[str, str, str | None, str | None]] = {}
    for session in recent:
        for exercise in session.exercises:
            top = exercise.top()
            if top:
                key = (exercise.identity, top[0])
                exposures[key] = exposures.get(key, 0) + 1
                names[key] = (exercise.name, exercise.equipment, exercise.profile_id, exercise.machine)
    best: tuple[float, Draft] | None = None
    target: tuple[float, Draft] | None = None
    for (identity, kind), count in exposures.items():
        if count < 2:
            continue
        by_day = {d: v for d, v in ctx.lifts.get((identity, kind), {}).items() if day_start(d) < start}
        days = sorted(by_day)
        if len(days) < rules.BURN_IN_SESSIONS + 1:
            continue
        base = lift_base(ctx, identity, kind, start) or max(v[0] for v in by_day.values())
        # how often this lift set a record lately, and how often it comes up in a window
        hits = 0
        tail = days[-10:]
        for index, day in enumerate(days):
            if day in tail and index >= rules.BURN_IN_SESSIONS and by_day[day][0] > max(by_day[d][0] for d in days[:index]):
                hits += 1
        rate = hits / len(tail)
        per_window = max(1.0, count / RECENT_DAYS * (WINDOW_EXTRA_DAYS + 1))
        chance = 1 - (1 - rate) ** per_window
        name, equipment, profile, machine = names[(identity, kind)]
        if 0.1 <= chance <= 0.6:
            draft = Draft("bestwert", {"identity": list(identity), "kind": kind, "exercise": name, "base": round(base, 1),
                                       "machine": machine}, chance)
            if best is None or abs(chance - 0.4) < best[0]:
                best = (abs(chance - 0.4), draft)
        if kind == "kg":
            last_day = days[-1]
            if (start.date() - last_day).days > 14:
                continue
            sets = [s for session in recent for e in session.exercises if e.identity == identity for s in e.sets
                    if s.weight and s.reps]
            top = max(sets, key=lambda s: records.e1rm(s.weight, s.reps) or 0, default=None)
            if top is None:
                continue
            used = [s.weight for session in ctx.sessions for e in session.exercises if e.identity == identity for s in e.sets if s.weight]
            step = records.step_kg(equipment, near=top.weight, available=ctx.snapshot.profile_weights.get(profile or "", []), used=used) or 2.5
            weight, reps = (top.weight, (top.reps or 0) + 1) if (top.reps or 0) < 15 else (top.weight + step, (top.reps or 0) - 2)
            draft = Draft("zielsatz", {"identity": list(identity), "exercise": name, "weight": round(weight, 2), "reps": reps,
                                       "step": step, "machine": machine}, None)
            closeness = abs(chance - 0.35)
            if target is None or closeness < target[0]:
                target = (closeness, draft)
    return [item[1] for item in (best, target) if item is not None]


def _fulfilment(ctx: Ctx, start: datetime) -> dict[str, float]:
    """How well each area went over the last four weeks, 0 to 1: the weakest is preferred."""
    end = start.date() - timedelta(days=1)
    begin = end - timedelta(days=RECENT_DAYS - 1)
    days = [begin + timedelta(days=k) for k in range(RECENT_DAYS)]
    training = min(1.0, len({s.day for s in ctx.sessions if begin <= s.day <= end}) / (RECENT_DAYS / 7 * 3))
    food_tests = [t for t in ("protein", "band") if goal_for(ctx.snapshot.goals, end) is not None] or ["tracken"]
    food = statistics.mean(sum(1 for d in days if DAY_TESTS[t][0](ctx, d)) / len(days) for t in food_tests)
    scale = sum(1 for d in days if _weighed_ok(ctx, d)) / len(days)
    return {"training": training, "ernaehrung": food, "waage": scale}


def choose(ctx: Ctx, start: datetime, *, title: bool, recent_templates: list[str], seed: str) -> Draft:
    options = drafts(ctx, start, title=title)
    if not options:
        need = 3 if title else 2
        return Draft("trainingstage_hart" if title else "trainingstage", {"need": need}, None)
    fulfilment = _fulfilment(ctx, start)
    phase = phase_for(ctx.snapshot.weight_goal, ctx.body.body_kg(start.date()))
    phase_bonus = {"defizit": {"protein_tage": 0.15, "protein_serie": 0.15, "band_tage": 0.1, "band_serie": 0.1},
                   "ueberschuss": {"band_tage": 0.15, "band_serie": 0.15, "saetze_gruppe": 0.05},
                   "halten": {}}[phase]

    def score(draft: Draft) -> float:
        value = 1.0 - fulfilment.get(draft.area, 0.5)
        value += phase_bonus.get(draft.template, 0.0)
        if draft.template in recent_templates[-2:]:
            value -= 1.0
        if draft.template in recent_templates[-4:]:
            value -= 0.3
        # a little variety between equally good options, stable for the same trial
        value += int(hashlib.sha256(f"{seed}:{draft.template}:{draft.params}".encode()).hexdigest()[:4], 16) / 65535 * 0.2
        return value

    return max(options, key=score)


def retry_draft(ctx: Ctx, trial: RagnarokTrial, start: datetime) -> Draft:
    """The Nachprüfung: the same task, never harder; a clear miss gets one step easier."""
    params = dict(trial.params or {})
    progress = trial.progress or {}
    template = trial.template
    if template in ("bestwert", "zielsatz"):
        identity = tuple(params.get("identity") or ())
        trained = any(e.identity == identity for s in ctx.sessions if s.day >= start.date() - timedelta(days=RECENT_DAYS) for e in s.exercises)
        if not trained:
            return choose(ctx, start, title=trial.title_trial, recent_templates=[template], seed=f"retry:{trial.id}")
        if template == "bestwert":
            kind = params.get("kind", "kg")
            base = lift_base(ctx, identity, kind, start)
            if base is not None:
                params["base"] = round(base, 1)
        return Draft(template, params, None)
    have, need = float(progress.get("have") or 0), float(progress.get("need") or params.get("need") or 0)
    if "need" in params and need and have < need / 2:
        floor = {"trainingstage": 2, "trainingstage_hart": 3, "saetze_gruppe": 4, "bestwerte_mehrere": 2}.get(template, 3)
        if template.endswith("_serie"):
            floor = 5
        params["need"] = max(floor, params["need"] - (2 if template == "saetze_gruppe" else 1))
    if template == "alle_gruppen" and have < need / 2:
        params["sets"] = max(3.0, float(params.get("sets", 4)) - 1)
    return Draft(template, params, None)


# ── lifecycle ────────────────────────────────────────────────────────────────────

def evaluate(ctx: Ctx, trial: RagnarokTrial, *, live: bool = True) -> Result:
    start = aware(trial.starts_at).astimezone(BERLIN)
    return TEMPLATES[trial.template].evaluate(trial.params or {}, ctx, start, trial.due_on, live)


def _progress(result: Result) -> dict:
    return {"done": result.done, "have": result.have, "need": result.need, "text": result.text, "days": result.days,
            "missing": result.missing, "seen": result.seen}


def open_trial(db: Session, user_id) -> RagnarokTrial | None:
    return (db.query(RagnarokTrial).filter(RagnarokTrial.user_id == user_id, RagnarokTrial.status == "offen")
            .order_by(RagnarokTrial.id.desc()).first())


def last_trials(db: Session, user_id, limit: int = 6) -> list[RagnarokTrial]:
    return (db.query(RagnarokTrial).filter(RagnarokTrial.user_id == user_id)
            .order_by(RagnarokTrial.id.desc()).limit(limit).all())


@dataclass
class Advance:
    passed: RagnarokTrial | None = None
    failed: RagnarokTrial | None = None
    created: RagnarokTrial | None = None


def advance(db: Session, profile: RagnarokProfile, ctx: Ctx, xp_total: float) -> Advance:
    """Judge the open trial, raise the stage when it is passed, and put up the next one when the XP reach it."""
    out = Advance()
    now = ctx.snapshot.now or datetime.now(BERLIN)
    trial = open_trial(db, profile.user_id)
    if trial is not None and aware(trial.starts_at) <= now:
        # Days count only once they are settled (food) or done (training, scale), so "done" is final.
        result = evaluate(ctx, trial)
        trial.progress = _progress(result)
        if result.done:
            trial.status = "bestanden"
            trial.decided_on = ctx.snapshot.today
            profile.stage = max(profile.stage, trial.stage)
            out.passed = trial
        elif ctx.snapshot.settled_until >= trial.due_on:
            trial.status = "verfehlt"
            trial.decided_on = ctx.snapshot.today
            out.failed = trial
        db.flush()
        if trial.status == "offen":
            return out
    elif trial is not None:
        return out
    if profile.stage >= rules.MAX_STAGE or rules.xp_stage(xp_total) <= profile.stage:
        return out
    target = profile.stage + 1
    history = last_trials(db, profile.user_id)
    previous = history[0] if history else None
    title = rules.is_title_boundary(target)
    if previous is not None and previous.status == "verfehlt" and previous.stage == target:
        starts = max(now, day_start(previous.decided_on + timedelta(days=RETRY_PAUSE_DAYS)))
        draft = retry_draft(ctx, previous, starts)
        draft.params = {**draft.params, "missing_before": (previous.progress or {}).get("missing") or ""}
        attempt, retry_of = previous.attempt + 1, previous.id
    else:
        starts = now
        draft = choose(ctx, starts, title=title, recent_templates=[t.template for t in reversed(history)],
                       seed=f"{profile.user_id}:{target}")
        attempt, retry_of = 1, None
    created = RagnarokTrial(
        user_id=profile.user_id, stage=target, title_trial=title, attempt=attempt, retry_of=retry_of, area=draft.area,
        template=draft.template, params=draft.params, task=task_text(draft.template, draft.params),
        starts_at=starts.astimezone(timezone.utc), due_on=starts.astimezone(BERLIN).date() + timedelta(days=WINDOW_EXTRA_DAYS), status="offen",
        progress={},
    )
    if draft.rate is not None:
        created.params = {**draft.params, "rate": round(draft.rate, 2)}
    db.add(created)
    db.flush()
    if starts <= now:
        created.progress = _progress(evaluate(ctx, created))
    out.created = created
    return out
