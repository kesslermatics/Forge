"""R-AUFTRAG v1: three weekly tasks per person (training, nutrition, scale), from fixed templates, no LLM.

Each template has one pure ``check`` that says whether a given week fulfils it. The same check
evaluates the current week (booked after the Abstich of its last day) and estimates, over the last
four weeks, how often the template would have been met; generation picks the template whose rate is
closest to 50 %, so an Auftrag works out roughly every second week.

Funken: nutrition and scale 75 × D, training 75. The plateau breaker is the record task: it pays
*instead of* the PR Funken of that exercise in that week (75 minus what R-PR already booked there).
"""
from __future__ import annotations

import statistics
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Callable

from sqlalchemy.orm import Session

from app.models import FeuerprobeOrder, ForgeExercise, ForgePlanExercise, ForgePlanSet, ForgeTrainingPlan
from app.services.feuerprobe import rules
from app.services.feuerprobe.engine import (
    Body, Expected, OrderRow, Snapshot, d_for_day, goal_for, phase_for,
)
from app.services.feuerprobe.format import de, short_day

AREAS = ("training", "ernaehrung", "waage")
AREA_LABEL = {"training": "Training", "ernaehrung": "Ernährung", "waage": "Waage"}
HISTORY_WEEKS = 4
PLATEAU_MIN_SESSIONS = 4
RECENT_DAYS = 28
SUGAR_DAYS = 4
FIBER_DAYS = 3
FIBER_DEFAULT = 25.0
SAME_DAY_DAYS = 5
SAME_DAY_MIN_ENTRIES = 3
MONDAY_DENT_KG = 0.3
WEIGH_TIME_DAYS = 5
WEIGH_TIME_WINDOW = 30            # minutes either side of the usual time
WITH_D = {"ernaehrung", "waage"}


@dataclass
class Check:
    done: bool
    calc: str
    progress: str                 # short live state, e.g. "2 von 4 Tagen"
    decided_on: date              # the day whose Abstich decides the task


def monday_of(day: date) -> date:
    return day - timedelta(days=day.weekday())


def _clock(minute: int) -> str:
    return f"{minute // 60:02d}:{minute % 60:02d}"


def _valid_sessions(snapshot: Snapshot, flags: dict[str, list[str]], start: date, end: date):
    return [s for s in snapshot.sessions if start <= s.day <= end and "doppelt" not in flags.get(s.id, [])]


# ── checks ───────────────────────────────────────────────────────────────────────

def check_zielsatz(p: dict, snapshot: Snapshot, body: Body, flags, monday: date) -> Check:
    sunday = monday + timedelta(days=6)
    best = None
    for session in _valid_sessions(snapshot, flags, monday, sunday):
        for exercise in session.exercises:
            if exercise.identity != p["identity"]:
                continue
            for s in exercise.sets:
                if s.weight is None or s.reps is None:
                    continue
                if s.weight >= p["weight"] - 1e-6 and s.reps >= p["reps"]:
                    return Check(True, f"{de(s.weight, 1)} kg × {s.reps} ≥ {de(p['weight'], 1)} × {p['reps']} → erfüllt",
                                 "geschafft", sunday)
                if best is None or (s.weight, s.reps) > best:
                    best = (s.weight, s.reps)
    seen = f"bester Satz {de(best[0], 1)} kg × {best[1]}" if best else "Übung diese Woche nicht gemacht"
    return Check(False, f"{seen}, Ziel {de(p['weight'], 1)} × {p['reps']} → verfehlt", seen, sunday)


def check_plateau(p: dict, snapshot: Snapshot, body: Body, flags, monday: date) -> Check:
    sunday = monday + timedelta(days=6)
    best = None
    for session in _valid_sessions(snapshot, flags, monday, sunday):
        for exercise in session.exercises:
            if exercise.identity != p["identity"]:
                continue
            for s in exercise.sets:
                value = rules.e1rm(s.weight, s.reps)
                if value and (best is None or value > best[0]):
                    best = (value, s.weight, s.reps)
    if best and best[0] > p["best_e1rm"]:
        return Check(True, f"{de(best[1], 1)} kg × {best[2]} = e1RM {de(best[0], 1)} > {de(p['best_e1rm'], 1)} → erfüllt",
                     "geschafft", sunday)
    seen = f"bestes e1RM {de(best[0], 1)}" if best else "Übung diese Woche nicht gemacht"
    return Check(False, f"{seen}, Rekord {de(p['best_e1rm'], 1)} → verfehlt", seen, sunday)


def check_einheiten(p: dict, snapshot: Snapshot, body: Body, flags, monday: date) -> Check:
    sunday = monday + timedelta(days=6)
    count = len({s.day for s in _valid_sessions(snapshot, flags, monday, sunday)})
    done = count >= p["count"]
    return Check(done, f"{count} Trainingstage (nötig {p['count']}) → {'erfüllt' if done else 'verfehlt'}",
                 f"{min(count, p['count'])} von {p['count']}", sunday)


def check_sonntag_band(p: dict, snapshot: Snapshot, body: Body, flags, monday: date) -> Check:
    sunday = monday + timedelta(days=6)
    row = snapshot.nutrition.get(sunday)
    goal = goal_for(snapshot.goals, sunday)
    if row is None or goal is None or row.kcal < rules.COMPLETE_DAY_KCAL:
        return Check(False, "Sonntag nicht vollständig getrackt → verfehlt", "Sonntag offen", sunday)
    phase = phase_for(snapshot.weight_goal, body.body_kg(sunday))
    result = rules.kcal_funken(row.kcal, goal.kcal, phase, 1.0)
    word = "im Band" if result.in_band else "außerhalb des Bands"
    return Check(result.in_band, f"Sonntag {'+' if result.deviation > 0 else ''}{de(result.deviation * 100, 1)} % zum Ziel, {word}"
                 f" → {'erfüllt' if result.in_band else 'verfehlt'}", word, sunday)


def _count_days(snapshot: Snapshot, monday: date, predicate: Callable) -> int:
    return sum(1 for k in range(7) if (row := snapshot.nutrition.get(monday + timedelta(days=k))) is not None
               and row.kcal >= rules.COMPLETE_DAY_KCAL and predicate(row))


def check_zucker(p: dict, snapshot: Snapshot, body: Body, flags, monday: date) -> Check:
    days = _count_days(snapshot, monday, lambda r: r.sugar is not None and r.sugar <= p["limit"])
    done = days >= SUGAR_DAYS
    return Check(done, f"{days} Tage mit höchstens {de(p['limit'])} g Zucker (nötig {SUGAR_DAYS}) → {'erfüllt' if done else 'verfehlt'}",
                 f"{min(days, SUGAR_DAYS)} von {SUGAR_DAYS} Tagen", monday + timedelta(days=6))


def check_ballaststoffe(p: dict, snapshot: Snapshot, body: Body, flags, monday: date) -> Check:
    days = _count_days(snapshot, monday, lambda r: r.fiber is not None and r.fiber >= p["min"])
    done = days >= FIBER_DAYS
    return Check(done, f"{days} Tage mit mindestens {de(p['min'])} g Ballaststoffen (nötig {FIBER_DAYS}) → {'erfüllt' if done else 'verfehlt'}",
                 f"{min(days, FIBER_DAYS)} von {FIBER_DAYS} Tagen", monday + timedelta(days=6))


def check_sofort(p: dict, snapshot: Snapshot, body: Body, flags, monday: date) -> Check:
    days = _count_days(snapshot, monday, lambda r: r.entries >= SAME_DAY_MIN_ENTRIES and r.late_entries == 0)
    done = days >= SAME_DAY_DAYS
    return Check(done, f"{days} Tage alles am selben Tag eingetragen (nötig {SAME_DAY_DAYS}) → {'erfüllt' if done else 'verfehlt'}",
                 f"{min(days, SAME_DAY_DAYS)} von {SAME_DAY_DAYS} Tagen", monday + timedelta(days=6))


def check_montagsdelle(p: dict, snapshot: Snapshot, body: Body, flags, monday: date) -> Check:
    friday, next_monday = monday + timedelta(days=4), monday + timedelta(days=7)
    fri, mon = body.daily.get(friday), body.daily.get(next_monday)
    if fri is None or mon is None:
        missing = " und ".join(label for label, value in (("Freitag", fri), ("Montag", mon)) if value is None)
        return Check(False, f"{missing} nicht gewogen → verfehlt", f"{missing} fehlt", next_monday)
    diff = mon - fri
    done = diff <= MONDAY_DENT_KG + 1e-9
    return Check(done, f"Montag {'+' if diff > 0 else ''}{de(diff, 1)} kg zum Freitag, erlaubt +0,3 → {'erfüllt' if done else 'verfehlt'}",
                 f"{'+' if diff > 0 else ''}{de(diff, 1)} kg", next_monday)


def check_uhrzeit(p: dict, snapshot: Snapshot, body: Body, flags, monday: date) -> Check:
    low, high = p["ref"] - WEIGH_TIME_WINDOW, p["ref"] + WEIGH_TIME_WINDOW
    days = sum(1 for k in range(7) if low <= snapshot.weigh_times.get(monday + timedelta(days=k), -9999) <= high)
    done = days >= WEIGH_TIME_DAYS
    return Check(done, f"{days} Tage zwischen {_clock(low)} und {_clock(high)} gewogen (nötig {WEIGH_TIME_DAYS}) → {'erfüllt' if done else 'verfehlt'}",
                 f"{min(days, WEIGH_TIME_DAYS)} von {WEIGH_TIME_DAYS} Tagen", monday + timedelta(days=6))


CHECKS: dict[str, Callable[..., Check]] = {
    "zielsatz": check_zielsatz, "plateau": check_plateau, "einheiten": check_einheiten,
    "sonntag_band": check_sonntag_band, "zucker": check_zucker, "ballaststoffe": check_ballaststoffe, "sofort": check_sofort,
    "montagsdelle": check_montagsdelle, "uhrzeit": check_uhrzeit,
}


def check(order: OrderRow, snapshot: Snapshot, body: Body, flags) -> Check:
    return CHECKS[order.template](order.params, snapshot, body, flags, order.week_start)


# ── bookings ─────────────────────────────────────────────────────────────────────

def order_bookings(snapshot: Snapshot, body: Body, flags: dict[str, list[str]], prs: list[Expected]) -> list[Expected]:
    out: list[Expected] = []
    for order in snapshot.orders:
        if order.template not in CHECKS:
            continue
        result = check(order, snapshot, body, flags)
        if result.decided_on > snapshot.settled_until:
            continue
        sunday = order.week_start + timedelta(days=6)
        d = d_for_day(snapshot, body, result.decided_on) if order.area in WITH_D else 1.0
        funken = rules.ORDER_FUNKEN * d if result.done else 0.0
        calc = result.calc + (f" · 75 · D {de(d, 2)}" if result.done and order.area in WITH_D else "")
        if result.done and order.template == "plateau":
            paid = sum(p.funken for p in prs if p.key.startswith(f"pr:{order.params['identity']}:")
                       and order.week_start <= p.day <= sunday)
            funken = max(0.0, rules.ORDER_FUNKEN - paid)
            if paid > 0:
                calc += f" · 75 − {de(paid, 1)} schon als Rekord gebucht"
        out.append(Expected(
            key=f"auftrag:{order.week_start.isoformat()}:{order.area}", rule="R-AUFTRAG", day=result.decided_on,
            funken=funken, source_type="auftrag", source_id=order.week_start.isoformat(),
            title=f"Auftrag {AREA_LABEL[order.area]} · {order.text}",
            inputs={"area": order.area, "template": order.template, "week": order.week_start.isoformat(),
                    "done": result.done, "d": round(d, 3)},
            calc=calc, reason="erfüllt" if result.done else "verfehlt",
        ))
    return out


def live_progress(snapshot: Snapshot, body: Body, flags, week_start: date) -> dict[str, dict]:
    out = {}
    for order in snapshot.orders:
        if order.week_start != week_start or order.template not in CHECKS:
            continue
        result = check(order, snapshot, body, flags)
        out[order.area] = {"done": result.done, "progress": result.progress, "decided_on": result.decided_on.isoformat(),
                           "decided": result.decided_on <= snapshot.settled_until}
    return out


# ── generation ───────────────────────────────────────────────────────────────────

@dataclass
class Draft:
    area: str
    template: str
    params: dict
    text: str
    rate: float | None = None


def _rate(template: str, params: dict, snapshot: Snapshot, body: Body, flags, week_start: date, *,
          has_data: Callable[[date], bool]) -> float | None:
    """Share of the last four weeks (with data) in which the template would have been met."""
    hits, weeks = 0, 0
    for k in range(1, HISTORY_WEEKS + 1):
        monday = week_start - timedelta(days=7 * k)
        if not has_data(monday):
            continue
        result = CHECKS[template](params, snapshot, body, flags, monday)
        if result.decided_on >= week_start:
            continue
        weeks += 1
        hits += result.done
    return hits / weeks if weeks else None


def _pick(drafts: list[Draft], previous: str | None, week_start: date) -> Draft | None:
    usable = [d for d in drafts if d.rate is not None]
    if not usable:
        return None
    usable.sort(key=lambda d: (round(abs(d.rate - 0.5), 2), d.template == previous,
                               (week_start.isocalendar()[1] + drafts.index(d)) % len(drafts)))
    return usable[0]


def _history(sessions, identity: str):
    """Per training day the best e1RM of one exercise identity, oldest first."""
    by_day: dict[date, float] = {}
    for session in sessions:
        for exercise in session.exercises:
            if exercise.identity != identity:
                continue
            values = [v for v in (rules.e1rm(s.weight, s.reps) for s in exercise.sets) if v]
            if values:
                by_day[session.day] = max(by_day.get(session.day, 0.0), max(values))
    return sorted(by_day.items())


def coach_targets(db: Session, user_id) -> list[dict]:
    """Coach-suggested working sets of the user's plans: identity, exercise name, weight, reps."""
    rows = (db.query(ForgePlanSet, ForgePlanExercise, ForgeExercise)
            .join(ForgePlanExercise, ForgePlanSet.plan_exercise_id == ForgePlanExercise.id)
            .join(ForgeTrainingPlan, ForgePlanExercise.plan_id == ForgeTrainingPlan.id)
            .join(ForgeExercise, ForgePlanExercise.exercise_id == ForgeExercise.id)
            .filter(ForgeTrainingPlan.user_id == user_id, ForgePlanSet.coach_suggested_weight_kg.isnot(None),
                    ForgePlanSet.coach_suggested_reps.isnot(None))
            .all())
    out = []
    for plan_set, plan_exercise, exercise in rows:
        if (plan_set.set_type or "working") == "warmup" or (plan_set.coach_suggested_weight_kg or 0) <= 0:
            continue
        profile = str(plan_exercise.machine_profile_id) if plan_exercise.machine_profile_id else "-"
        out.append({"identity": f"{exercise.id}|{profile}", "exercise": exercise.name,
                    "weight": float(plan_set.coach_suggested_weight_kg), "reps": int(plan_set.coach_suggested_reps)})
    return out


def training_drafts(snapshot: Snapshot, flags, week_start: date, targets: list[dict]) -> list[Draft]:
    before = [s for s in snapshot.sessions if s.day < week_start and "doppelt" not in flags.get(s.id, [])]
    recent = [s for s in before if s.day >= week_start - timedelta(days=RECENT_DAYS)]
    recent_ids = {e.identity: e.name for s in recent for e in s.exercises}
    drafts: list[Draft] = []

    plateau = None
    for identity, name in sorted(recent_ids.items(), key=lambda kv: kv[1]):
        history = _history(before, identity)
        if len(history) <= rules.BURN_IN_SESSIONS:
            continue
        best_index = max(range(len(history)), key=lambda i: (history[i][1], -i))
        since = len(history) - 1 - best_index
        if since >= PLATEAU_MIN_SESSIONS and (plateau is None or since > plateau[2]):
            plateau = (identity, name, since, history[best_index])
    if plateau is not None:
        identity, name, since, (record_day, record) = plateau
        drafts.append(Draft("training", "plateau",
                            {"identity": identity, "exercise": name, "best_e1rm": round(record, 2),
                             "since": record_day.isoformat(), "sessions": since},
                            f"Plateau-Brecher {name}: neuer Rekord (keiner seit {short_day(record_day)}, {since} Einheiten)"))

    best_target = None
    for target in targets:
        if target["identity"] not in recent_ids:
            continue
        sets = [s for session in before for e in session.exercises if e.identity == target["identity"] for s in e.sets]
        if any((s.weight or 0) >= target["weight"] - 1e-6 and (s.reps or 0) >= target["reps"] for s in sets):
            continue
        best = max((rules.e1rm(s.weight, s.reps) or 0 for s in sets), default=0)
        wanted = rules.e1rm(target["weight"], target["reps"]) or target["weight"]
        gap = wanted / best if best else 9.0
        if best_target is None or gap < best_target[0]:
            best_target = (gap, target)
    if best_target is not None:
        t = best_target[1]
        drafts.append(Draft("training", "zielsatz", {k: t[k] for k in ("identity", "exercise", "weight", "reps")},
                            f"Zielsatz {t['exercise']} {de(t['weight'], 1)} kg × {t['reps']}"))
    if drafts:
        return [drafts[week_start.isocalendar()[1] % len(drafts)]]

    weekly = [len({s.day for s in before if week_start - timedelta(days=7 * k) <= s.day < week_start - timedelta(days=7 * (k - 1))})
              for k in range(1, HISTORY_WEEKS + 1)]
    count = round(statistics.median(weekly)) if any(weekly) else 0
    if count >= 1:
        count = max(2, count)
        return [Draft("training", "einheiten", {"count": count}, f"{count} Trainingstage diese Woche")]
    return []


def nutrition_drafts(snapshot: Snapshot, body: Body, flags, week_start: date) -> list[Draft]:
    goal = goal_for(snapshot.goals, week_start - timedelta(days=1))
    if goal is None:
        return []

    def has_data(monday: date) -> bool:
        return any((r := snapshot.nutrition.get(monday + timedelta(days=k))) is not None and r.kcal >= rules.COMPLETE_DAY_KCAL
                   for k in range(7))

    drafts = [Draft("ernaehrung", "sonntag_band", {}, "Sonntag im Band"),
              Draft("ernaehrung", "ballaststoffe", {"min": goal.fiber or FIBER_DEFAULT},
                    f"Ballaststoffe an {FIBER_DAYS} Tagen mindestens {de(goal.fiber or FIBER_DEFAULT)} g"),
              Draft("ernaehrung", "sofort", {}, f"An {SAME_DAY_DAYS} Tagen alles am selben Tag eintragen")]
    if goal.sugar:
        drafts.insert(1, Draft("ernaehrung", "zucker", {"limit": goal.sugar},
                               f"Zucker an {SUGAR_DAYS} Tagen höchstens {de(goal.sugar)} g"))
    for draft in drafts:
        draft.rate = _rate(draft.template, draft.params, snapshot, body, flags, week_start, has_data=has_data)
    return drafts


def scale_drafts(snapshot: Snapshot, body: Body, flags, week_start: date) -> list[Draft]:
    def has_data(monday: date) -> bool:
        return any(monday + timedelta(days=k) in body.daily for k in range(8))

    drafts = [Draft("waage", "montagsdelle", {}, "Montagsdelle: Montag höchstens 0,3 kg über Freitag")]
    times = [m for d, m in snapshot.weigh_times.items() if week_start - timedelta(days=RECENT_DAYS) <= d < week_start]
    if len(times) >= 7:
        ref = int(round(statistics.median(times) / 5) * 5)
        drafts.append(Draft("waage", "uhrzeit", {"ref": ref},
                            f"{WEIGH_TIME_DAYS}-mal zwischen {_clock(ref - WEIGH_TIME_WINDOW)} und {_clock(ref + WEIGH_TIME_WINDOW)} wiegen"))
    for draft in drafts:
        draft.rate = _rate(draft.template, draft.params, snapshot, body, flags, week_start, has_data=has_data)
    return drafts


def plan_week(snapshot: Snapshot, week_start: date, targets: list[dict]) -> list[Draft]:
    """The (up to) three Aufträge for ``week_start``, from data before that week only."""
    from app.services.feuerprobe.engine import session_flags

    body = Body({d: v for d, v in snapshot.weights.items() if d < week_start})
    flags = session_flags(snapshot)
    previous = {o.area: o.template for o in snapshot.orders if o.week_start == week_start - timedelta(days=7)}
    out = []
    training = training_drafts(snapshot, flags, week_start, targets)
    if training:
        out.append(training[0])
    for area, drafts in (("ernaehrung", nutrition_drafts(snapshot, body, flags, week_start)),
                         ("waage", scale_drafts(snapshot, body, flags, week_start))):
        chosen = _pick(drafts, previous.get(area), week_start)
        if chosen is not None:
            out.append(chosen)
    return out


def ensure_orders(db: Session, user_id, snapshot: Snapshot) -> list[FeuerprobeOrder]:
    """Create this week's Aufträge once. The first full week on or after the start gets the first ones."""
    week_start = monday_of(snapshot.today)
    if week_start < snapshot.start_on:
        return []
    existing = db.query(FeuerprobeOrder).filter(FeuerprobeOrder.user_id == user_id, FeuerprobeOrder.week_start == week_start).all()
    if existing:
        return existing
    created = []
    for draft in plan_week(snapshot, week_start, coach_targets(db, user_id)):
        params = dict(draft.params)
        if draft.rate is not None:
            params["rate"] = round(draft.rate, 2)
        row = FeuerprobeOrder(user_id=user_id, week_start=week_start, area=draft.area, template=draft.template,
                              params=params, text=draft.text[:300])
        db.add(row)
        created.append(row)
        snapshot.orders.append(OrderRow(week_start, draft.area, draft.template, params, row.text))
    db.flush()
    return created


__all__ = ["order_bookings", "live_progress", "plan_week", "ensure_orders", "coach_targets", "monday_of", "AREAS", "AREA_LABEL"]
