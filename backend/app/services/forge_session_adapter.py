"""Provider-neutral projections of completed native Forge sessions."""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Optional
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session, defer, selectinload

from app.models import ForgeSessionExercise, ForgeTrainingPlan, ForgeWorkoutSession

# Forge assumes a single training timezone (see scheduler and weekly program logic).
LOCAL_TZ = ZoneInfo("Europe/Berlin")


def local_day_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    """Half-open [start 00:00, end+1 00:00) interval in the training timezone."""
    return (
        datetime.combine(start, time.min, tzinfo=LOCAL_TZ),
        datetime.combine(end + timedelta(days=1), time.min, tzinfo=LOCAL_TZ),
    )


def history_options() -> tuple:
    """Loader options for reading many sessions with their exercises and sets.

    Exercises and sets come in their own queries: in one joined query every set row would repeat the whole
    session. The coach's texts and the machine snapshots are large and no history reader uses them; they
    stay in the database (and are fetched on access, should someone need one).
    """
    return (
        defer(ForgeWorkoutSession.start_coaching),
        selectinload(ForgeWorkoutSession.exercises).options(
            defer(ForgeSessionExercise.machine_profile_snapshot),
            defer(ForgeSessionExercise.coach_guidance),
            defer(ForgeSessionExercise.addition_coaching),
            selectinload(ForgeSessionExercise.sets),
        ),
    )


def completed_forge_workouts(
    db: Session,
    user_id: UUID,
    limit: Optional[int] = None,
    *,
    since: Optional[date] = None,
    until: Optional[date] = None,
    offset: int = 0,
    newest_first: bool = True,
) -> list[dict]:
    """Return completed Forge sessions in the workout shape used by AI and analytics.

    Only completed sets are included. Target values are deliberately never mapped to
    actual values: a completed session with unlogged sets represents attendance, not
    fabricated performance.

    ``since`` / ``until`` are inclusive local dates (Europe/Berlin) on the session start.
    """
    query = (
        db.query(ForgeWorkoutSession)
        .options(*history_options())
        .filter(
            ForgeWorkoutSession.user_id == user_id,
            ForgeWorkoutSession.status == "completed",
        )
    )
    if since is not None:
        query = query.filter(ForgeWorkoutSession.started_at >= local_day_bounds(since, since)[0])
    if until is not None:
        query = query.filter(ForgeWorkoutSession.started_at < local_day_bounds(until, until)[1])
    if newest_first:
        query = query.order_by(ForgeWorkoutSession.completed_at.desc(), ForgeWorkoutSession.started_at.desc())
    else:
        query = query.order_by(ForgeWorkoutSession.started_at.asc())
    if offset:
        query = query.offset(offset)
    if limit is not None:
        query = query.limit(limit)

    sessions = query.all()
    source_plan_ids = {
        session.source_plan_id
        for session in sessions
        if session.source_plan_id is not None
    }
    plan_descriptions: dict[UUID, str | None] = {}
    if source_plan_ids:
        plan_descriptions = {
            plan.id: plan.description
            for plan in db.query(ForgeTrainingPlan).filter(
                ForgeTrainingPlan.user_id == user_id,
                ForgeTrainingPlan.id.in_(source_plan_ids),
            ).all()
        }

    return [
        _serialize_completed_session(
            session,
            plan_descriptions.get(session.source_plan_id),
        )
        for session in sessions
    ]


def completed_forge_workout_dates(db: Session, user_id: UUID) -> list[dict]:
    """Return the date projection expected by the activity heatmap."""
    return [
        {
            "date": (workout.get("start_time") or "")[:10],
            "title": workout["title"],
            "duration_min": workout.get("duration_min"),
        }
        for workout in completed_forge_workouts(db, user_id)
        if workout.get("start_time")
    ]


def forge_training_plan_context(db: Session, user_id: UUID) -> list[dict]:
    """Return native plan names, descriptions, and exercise names for the coach chat."""
    plans = (
        db.query(ForgeTrainingPlan)
        .filter(ForgeTrainingPlan.user_id == user_id)
        .order_by(ForgeTrainingPlan.position, ForgeTrainingPlan.name)
        .all()
    )
    return [
        {
            "name": plan.name,
            "description": plan.description or "",
            "exercises": [plan_exercise.exercise.name for plan_exercise in plan.exercises],
        }
        for plan in plans
    ]


def forge_plan_template(
    db: Session,
    user_id: UUID,
    workout_name: str,
    source_plan_id: UUID | str | None = None,
) -> list[dict] | None:
    """Project the originating native plan into the workout-tips template shape.

    Session plan IDs are authoritative. Name lookup is only a fallback when it has
    one unambiguous match, so two plans with the same display name cannot cross-wire
    targets.
    """
    plan_query = db.query(ForgeTrainingPlan).filter(ForgeTrainingPlan.user_id == user_id)
    if source_plan_id:
        try:
            source_plan_uuid = UUID(str(source_plan_id))
        except (TypeError, ValueError):
            source_plan_uuid = None
        if source_plan_uuid is not None:
            plan = plan_query.filter(ForgeTrainingPlan.id == source_plan_uuid).first()
            if plan is not None:
                return _serialize_plan_template(plan)

    matching_plans = (
        plan_query
        .filter(ForgeTrainingPlan.name.ilike(workout_name.strip()))
        .order_by(ForgeTrainingPlan.position)
        .all()
    )
    if len(matching_plans) != 1:
        return None
    return _serialize_plan_template(matching_plans[0])


def _serialize_plan_template(plan: ForgeTrainingPlan) -> list[dict]:
    return [
        {
            "title": plan_exercise.exercise.name,
            "muscle_group": plan_exercise.exercise.primary_muscle_group,
            "notes": plan_exercise.notes or "",
            "sets": [
                {
                    "type": plan_set.set_type,
                    "weight_kg": plan_set.current_weight_kg,
                    "reps": plan_set.current_reps,
                }
                for plan_set in plan_exercise.sets
            ],
        }
        for plan_exercise in plan.exercises
    ]


def _serialize_completed_session(
    session: ForgeWorkoutSession,
    plan_description: str | None = None,
) -> dict:
    completed_at = session.completed_at or session.started_at
    duration_min = None
    if session.started_at and completed_at:
        duration_min = round(max(0, (completed_at - session.started_at).total_seconds()) / 60, 1)
    working = [set_data for exercise in session.exercises for set_data in exercise.sets if set_data.set_type == "working"]

    return {
        "id": str(session.id),
        "source_plan_id": str(session.source_plan_id) if session.source_plan_id else None,
        "plan_description": plan_description or "",
        "title": session.name,
        "start_time": session.started_at.isoformat() if session.started_at else "",
        "end_time": completed_at.isoformat() if completed_at else "",
        # Calendar day and hour in the training timezone (start_time itself may be UTC).
        "local_date": session.started_at.astimezone(LOCAL_TZ).date().isoformat() if session.started_at else "",
        "local_hour": session.started_at.astimezone(LOCAL_TZ).hour if session.started_at else None,
        "duration_min": duration_min,
        # The user's closing note for the whole workout and whether cardio was part of it
        # (cardio often explains a longer duration).
        "training_note": session.training_note or "",
        "cardio_done": bool(session.cardio_done),
        "cardio_minutes": session.cardio_minutes,
        # Working sets done against the ones the session was started with. Older sessions did not store
        # that: there it is what the session held in the end. 0 planned = a course, there are no sets.
        "planned_sets": len(working) if session.planned_sets is None else session.planned_sets,
        "done_sets": sum(1 for set_data in working if set_data.completed),
        "exercises": [
            {
                "title": exercise.name,
                "exercise_id": str(exercise.source_exercise_id) if exercise.source_exercise_id else None,
                "muscle_group": exercise.primary_muscle_group or "other",
                "secondary_muscle_groups": list(exercise.secondary_muscle_groups or []),
                "notes": exercise.notes or "",
                # Written by the user during the workout (pain, form, machine occupied, ...).
                "session_note": exercise.session_note or "",
                "machine_profile": exercise.machine_profile_name or "",
                "machine_profile_id": str(exercise.source_machine_profile_id) if exercise.source_machine_profile_id else None,
                "equipment": exercise.equipment or "other",
                "sets": [
                    {
                        "type": set_data.set_type,
                        "weight_kg": set_data.actual_weight_kg,
                        "reps": set_data.actual_reps,
                        "note": set_data.note or "",
                    }
                    for set_data in exercise.sets
                    if set_data.completed
                ],
            }
            for exercise in session.exercises
        ],
    }
