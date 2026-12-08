"""The data a court sees about one person and one period, each fact with an ID the verdict must cite.

The digest is blind (no names, no rival, no score) and compact. IDs:
T1… training sessions · N1209 nutrition days · W1209 weigh-ins · F1209 photos · D1209 day notes ·
A1207-training Aufträge · Z123 Zunftbuch lines with a mark · S-… summaries.
"""
from __future__ import annotations

import statistics
from collections import defaultdict
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session, joinedload

from app.models import (
    DayNote, FeuerprobeBooking, FeuerprobeOrder, ForgeProgressPhoto, ForgeSessionExercise, ForgeWorkoutSession,
    NutritionEntry, NutritionMealSlot,
)
from app.services.ai_service import _canonical_forge_muscle
from app.services.feuerprobe import rules
from app.services.feuerprobe.data import BERLIN, exercise_identity
from app.services.feuerprobe.engine import Body, MUSCLE_LABELS, Snapshot, d_for_day, goal_for, phase_for, session_flags

WEEKDAYS = ("Mo", "Di", "Mi", "Do", "Fr", "Sa", "So")
UTC = ZoneInfo("UTC")


def _local(moment: datetime | None) -> datetime | None:
    if moment is None:
        return None
    return (moment if moment.tzinfo else moment.replace(tzinfo=UTC)).astimezone(BERLIN)


def _clock(moment: datetime | None) -> str | None:
    local = _local(moment)
    return local.strftime("%H:%M") if local else None


def _mmdd(day: date) -> str:
    return f"{day.month:02d}{day.day:02d}"


def _n(value: float | None, digits: int = 1):
    if value is None:
        return None
    rounded = round(float(value), digits)
    return int(rounded) if rounded == int(rounded) else rounded


def _set_text(s) -> str:
    kind = "A" if (s.set_type or "working") == "warmup" else "S"
    actual = f"{_n(s.actual_weight_kg)}x{s.actual_reps}" if s.actual_reps is not None else "–"
    parts = [f"{kind} {actual}"]
    if s.target_reps is not None or s.target_weight_kg is not None:
        parts.append(f"Ziel {_n(s.target_weight_kg)}x{s.target_reps}")
    if s.coach_suggested_reps is not None or s.coach_suggested_weight_kg is not None:
        parts.append(f"Coach {_n(s.coach_suggested_weight_kg)}x{s.coach_suggested_reps}")
    if not s.completed:
        parts.append("nicht abgehakt")
    if s.note:
        parts.append(f"Notiz: {s.note[:120]}")
    return " · ".join(parts)


def build(db: Session, user_id, snapshot: Snapshot, start: date, end: date, *, foods: bool) -> tuple[dict, set[str]]:
    body = Body(snapshot.weights)
    flags = session_flags(snapshot)
    ids: set[str] = set()
    facts: dict = {"zeitraum": {"von": start.isoformat(), "bis": end.isoformat(), "tage": (end - start).days + 1}}

    # goals and difficulty
    goal = goal_for(snapshot.goals, end)
    kg_end = body.body_kg(end)
    days = [start + timedelta(days=k) for k in range((end - start).days + 1)]
    d_values = [d_for_day(snapshot, body, day) for day in days]
    wg = snapshot.weight_goal
    facts["ziele"] = {
        "kcal": _n(goal.kcal, 0) if goal else None, "protein_g": _n(goal.protein, 0) if goal else None,
        "zucker_limit_g": _n(goal.sugar, 0) if goal and goal.sugar else None,
        "ballaststoffe_min_g": _n(goal.fiber, 0) if goal and goal.fiber else None,
        "phase": phase_for(wg, kg_end), "zielgewicht_kg": wg.target_kg if wg else None,
        "zieldatum": wg.target_date.isoformat() if wg and wg.target_date else None,
        "schwierigkeit_D_mittel": round(sum(d_values) / len(d_values), 2) if d_values else 1.0,
    }

    # training sessions in detail (warm-ups, targets, coach suggestions, notes, unfinished sets)
    sessions = (db.query(ForgeWorkoutSession)
                .options(joinedload(ForgeWorkoutSession.exercises).joinedload(ForgeSessionExercise.sets))
                .filter(ForgeWorkoutSession.user_id == user_id, ForgeWorkoutSession.status == "completed")
                .order_by(ForgeWorkoutSession.started_at.asc()).all())
    rows = []
    for session in sessions:
        local = _local(session.started_at)
        if local is None or not start <= local.date() <= end:
            continue
        sid = f"T{len(rows) + 1}"
        ids.add(sid)
        duration = None
        if session.completed_at is not None:
            duration = round((_local(session.completed_at) - local).total_seconds() / 60)
        exercises = []
        for exercise in session.exercises:
            exercises.append({
                "name": exercise.name, "geraet": exercise.equipment,
                "muskel": MUSCLE_LABELS.get(_canonical_forge_muscle(exercise.primary_muscle_group, fallback=""), exercise.primary_muscle_group),
                "notiz": (exercise.session_note or "")[:300] or None,
                "saetze": [_set_text(s) for s in exercise.sets],
                "_identity": exercise_identity(exercise),
            })
        mark = flags.get(str(session.id), [])
        rows.append({"id": sid, "tag": local.date().isoformat(), "wochentag": WEEKDAYS[local.weekday()], "start": local.strftime("%H:%M"),
                     "dauer_min": duration, "name": session.name, "trainingsnotiz": (session.training_note or "")[:400] or None,
                     "nachgetragen": "nachgetragen" in mark, "doppelt": "doppelt" in mark, "uebungen": exercises})
    for row in rows:
        for exercise in row["uebungen"]:
            exercise.pop("_identity", None)
    facts["einheiten"] = rows
    facts["nicht_abgeschlossene_einheiten"] = (
        db.query(ForgeWorkoutSession).filter(ForgeWorkoutSession.user_id == user_id, ForgeWorkoutSession.status != "completed",
                                             ForgeWorkoutSession.started_at >= datetime.combine(start, datetime.min.time(), tzinfo=BERLIN),
                                             ForgeWorkoutSession.started_at < datetime.combine(end + timedelta(days=1), datetime.min.time(), tzinfo=BERLIN))
        .count())

    # nutrition per day
    slots = {s.id: s.name for s in db.query(NutritionMealSlot).filter(NutritionMealSlot.user_id == user_id).all()}
    entries = (db.query(NutritionEntry).filter(NutritionEntry.user_id == user_id, NutritionEntry.date >= start, NutritionEntry.date <= end)
               .order_by(NutritionEntry.logged_at.asc()).all())
    by_day: dict[date, list[NutritionEntry]] = defaultdict(list)
    for entry in entries:
        by_day[entry.date].append(entry)
    nutrition = []
    for day in days:
        items = by_day.get(day)
        if not items:
            continue
        nid = f"N{_mmdd(day)}"
        ids.add(nid)
        kcal = sum(e.kcal or 0 for e in items)
        day_goal = goal_for(snapshot.goals, day)
        meals: dict[str, dict] = {}
        for e in items:
            slot = slots.get(e.slot_id, "ohne Mahlzeit")
            meal = meals.setdefault(slot, {"mahlzeit": slot, "erster_eintrag": _clock(e.logged_at), "kcal": 0.0, "protein_g": 0.0})
            meal["kcal"] += e.kcal or 0
            meal["protein_g"] += e.protein or 0
        late = sum(1 for e in items if (_local(e.logged_at) or datetime.max.replace(tzinfo=BERLIN)).date() > day)
        sugar = [e.sugar for e in items if e.sugar is not None]
        fiber = [e.fiber for e in items if e.fiber is not None]
        row = {"id": nid, "tag": day.isoformat(), "wochentag": WEEKDAYS[day.weekday()], "kcal": _n(kcal, 0),
               "abweichung_zum_ziel_pct": _n((kcal / day_goal.kcal - 1) * 100, 1) if day_goal else None,
               "protein_g": _n(sum(e.protein or 0 for e in items), 0), "zucker_g": _n(sum(sugar), 0) if sugar else None,
               "ballaststoffe_g": _n(sum(fiber), 0) if fiber else None, "eintraege": len(items), "spaeter_nachgetragen": late,
               "letzter_eintrag": _clock(items[-1].logged_at),
               "mahlzeiten": [{**m, "kcal": _n(m["kcal"], 0), "protein_g": _n(m["protein_g"], 0)} for m in meals.values()]}
        if foods:
            row["lebensmittel"] = sorted({e.name[:60] for e in items})
        nutrition.append(row)
    facts["ernaehrung"] = nutrition

    # weigh-ins, photos, day notes
    weigh = []
    for day in days:
        if day not in snapshot.weights:
            continue
        wid = f"W{_mmdd(day)}"
        ids.add(wid)
        minute = snapshot.weigh_times.get(day)
        weigh.append({"id": wid, "tag": day.isoformat(), "kg": [round(v, 1) for v in snapshot.weights[day]],
                      "uhrzeit": f"{minute // 60:02d}:{minute % 60:02d}" if minute is not None else None,
                      "ausreisser": day in body.outliers})
    facts["wiegen"] = weigh
    photos: dict[date, list[str]] = defaultdict(list)
    for photo in db.query(ForgeProgressPhoto).filter(ForgeProgressPhoto.user_id == user_id, ForgeProgressPhoto.taken_on >= start,
                                                     ForgeProgressPhoto.taken_on <= end).all():
        photos[photo.taken_on].append(photo.view)
    facts["fotos"] = []
    for day, views in sorted(photos.items()):
        fid = f"F{_mmdd(day)}"
        ids.add(fid)
        facts["fotos"].append({"id": fid, "tag": day.isoformat(), "ansichten": sorted(set(views))})
    facts["tagesnotizen"] = []
    for note in db.query(DayNote).filter(DayNote.user_id == user_id, DayNote.date >= start, DayNote.date <= end).order_by(DayNote.date).all():
        did = f"D{_mmdd(note.date)}"
        ids.add(did)
        facts["tagesnotizen"].append({"id": did, "tag": note.date.isoformat(), "text": (note.text or "")[:400]})

    # Aufträge and marked Zunftbuch lines
    order_lines = {line.key: line for line in db.query(FeuerprobeBooking).filter(FeuerprobeBooking.user_id == user_id,
                                                                                 FeuerprobeBooking.rule == "R-AUFTRAG").all()}
    facts["auftraege"] = []
    for order in db.query(FeuerprobeOrder).filter(FeuerprobeOrder.user_id == user_id, FeuerprobeOrder.week_start >= start - timedelta(days=6),
                                                  FeuerprobeOrder.week_start <= end).order_by(FeuerprobeOrder.week_start).all():
        aid = f"A{_mmdd(order.week_start)}-{order.area}"
        ids.add(aid)
        line = order_lines.get(f"auftrag:{order.week_start.isoformat()}:{order.area}")
        facts["auftraege"].append({"id": aid, "woche_ab": order.week_start.isoformat(), "auftrag": order.text,
                                   "ergebnis": (line.calc if line else "noch offen")})
    marked = (db.query(FeuerprobeBooking).filter(FeuerprobeBooking.user_id == user_id, FeuerprobeBooking.day >= start,
                                                 FeuerprobeBooking.day <= end).order_by(FeuerprobeBooking.id).all())
    facts["auffaelligkeiten"] = []
    for line in marked:
        if not set(line.flags or []) & {"ausgesetzt", "nachgetragen", "nicht im Trend"}:
            continue
        zid = f"Z{line.id}"
        ids.add(zid)
        facts["auffaelligkeiten"].append({"id": zid, "tag": line.day.isoformat(), "regel": line.rule, "zeichen": line.flags,
                                          "begruendung": line.reason[:200]})

    facts["zusammenfassung"] = summaries(snapshot, body, flags, start, end)
    ids.update(facts["zusammenfassung"].keys())
    return facts, ids


def summaries(snapshot: Snapshot, body: Body, flags, start: date, end: date) -> dict:
    out: dict = {}
    # weekly sets per muscle against the zones
    weeks: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    strength: dict[str, list[tuple[date, float]]] = defaultdict(list)
    names: dict[str, str] = {}
    for session in snapshot.sessions:
        if not start <= session.day <= end or "doppelt" in flags.get(session.id, []):
            continue
        week = (session.day - timedelta(days=session.day.weekday())).isoformat()
        for exercise in session.exercises:
            names[exercise.identity] = exercise.name
            for _ in exercise.sets:
                if exercise.primary in rules.LANDMARKS:
                    weeks[week][exercise.primary] += 1
                for m in exercise.secondaries:
                    if m in rules.LANDMARKS and m != exercise.primary:
                        weeks[week][m] += rules.SECONDARY_WEIGHT
            values = [v for v in (rules.e1rm(s.weight, s.reps) for s in exercise.sets) if v]
            if values:
                strength[exercise.identity].append((session.day, max(values)))
    zones = {}
    for week, muscles in sorted(weeks.items()):
        zones[week] = {}
        for muscle, (mev, mav_low, mav_high, mrv) in rules.LANDMARKS.items():
            count = muscles.get(muscle, 0.0)
            zone = ("unter Minimum" if count < mev else "Erhaltung" if count < mav_low else "optimal" if count <= mav_high
                    else "über Optimum" if count <= mrv else "über Maximum")
            zones[week][MUSCLE_LABELS.get(muscle, muscle)] = f"{_n(count)} Sätze ({zone}; Minimum {mev}, optimal {mav_low}–{mav_high}, Maximum {mrv})"
    out["S-SAETZE"] = zones
    out["S-KRAFT"] = [
        {"uebung": names[i], "einheiten": len(v), "e1rm_erste": round(v[0][1], 1), "e1rm_beste": round(max(x for _, x in v), 1),
         "e1rm_letzte": round(v[-1][1], 1)}
        for i, v in sorted(strength.items(), key=lambda kv: names[kv[0]]) if len(v) >= 1
    ]
    trend_end, trend_start = body.trend(end), body.trend(start)
    wg = snapshot.weight_goal
    trend = {"trend_kg_start": round(trend_start["end_trend_kg"], 2) if trend_start else None,
             "trend_kg_ende": round(trend_end["end_trend_kg"], 2) if trend_end else None,
             "tempo_kg_pro_woche": round(trend_end["slope_per_day"] * 7, 2) if trend_end else None}
    if wg and wg.target_kg and wg.target_date and trend_end and wg.target_date > end:
        trend["soll_kg_pro_woche"] = round((wg.target_kg - trend_end["end_trend_kg"]) / ((wg.target_date - end).days / 7), 2)
    weigh_days = [d for d in snapshot.weights if start <= d <= end]
    times = [snapshot.weigh_times[d] for d in weigh_days if d in snapshot.weigh_times]
    trend["gewogen_an_tagen"] = len(weigh_days)
    trend["uhrzeit_streuung_min"] = round(statistics.pstdev(times)) if len(times) >= 2 else None
    out["S-TREND"] = trend
    return out
