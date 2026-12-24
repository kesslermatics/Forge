"""Authenticated Streamable HTTP MCP server mounted by the FastAPI backend."""
import json
import logging
from contextvars import ContextVar
from typing import Annotated, Any, Literal
from datetime import date as date_type
from uuid import UUID

from collections.abc import Callable

from mcp.server import MCPServer
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import AccessToken, TokenVerifier
from mcp.server.auth.settings import AuthSettings
from mcp.server.mcpserver.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations
from pydantic import BaseModel, Field

from app.config import settings
from app.database import SessionLocal
from app.dependencies import resolve_api_key_user
from app.models import User
from app.security import api_key_id
from app.services import day_notes, forge_plan_tools, profile_goals
from app.services.nutrition_native import berlin_today
from app.services.profile_goals import GoalError
from app.services.chat_agent import execute_coach_tool
from app.services.forge_plan_tools import ForgePlanToolError, PlanExerciseSpec, ProgramRoutineSpec
from starlette.concurrency import run_in_threadpool

logger = logging.getLogger(__name__)
COACH_SCOPE = "coach:read"


def _csv(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


class ForgeApiKeyVerifier(TokenVerifier):
    """Validate non-expiring Forge personal keys presented as MCP bearer tokens."""

    async def verify_token(self, token: str) -> AccessToken | None:
        db = SessionLocal()
        try:
            user = resolve_api_key_user(token, db)
            lookup_id = api_key_id(token)
            if lookup_id is None:
                return None
            return AccessToken(
                token=token,
                client_id=f"forge-api-key:{lookup_id}",
                scopes=[COACH_SCOPE],
                expires_at=None,
                resource=settings.mcp_server_url,
                subject=str(user.id),
                claims={"iss": settings.mcp_issuer_url},
            )
        except Exception:
            db.rollback()
            return None
        finally:
            db.close()


mcp = MCPServer(
    "Forge Coach",
    instructions=(
        "Access to the authenticated user's Forge training, nutrition, activity, and coaching context. "
        "Read tools accept date ranges; long ranges are aggregated or paged, so prefer summaries first and drill down. "
        "Write tools can change training plans, the training split (program), the exercise library, the user's goals "
        "(weight goal with dates, daily kcal/macro/sugar/salt targets, free-text nutrition rules), the free-text note of a day and the body weight. "
        "Day notes (day_note) are delivered with workouts and nutrition data of that day. "
        "Workout tracking itself happens in the Forge app and cannot be changed here. "
        "Call list_plans / list_exercises / get_training_program first to obtain IDs, and only modify what the user asked for."
    ),
    token_verifier=ForgeApiKeyVerifier(),
    auth=AuthSettings(
        issuer_url=settings.mcp_issuer_url,
        resource_server_url=settings.mcp_server_url,
        required_scopes=[COACH_SCOPE],
        validate_token_resource=True,
    ),
)

# The in-app Coach runs these same tools for the signed-in user, who has no bearer token there.
# Only `run_tool_for_user` sets it, for the duration of one call.
_in_app_user: ContextVar[str | None] = ContextVar("forge_in_app_user", default=None)


def _subject() -> UUID:
    """The Forge user a tool call acts for: the token owner, or the in-app Coach's signed-in user."""
    access_token = get_access_token()
    subject = access_token.subject if access_token is not None and access_token.subject else _in_app_user.get()
    if not subject:
        raise ToolError("Authentication required")
    return UUID(subject)


# Without annotations MCP clients must assume a tool writes (readOnlyHint defaults to false, destructiveHint
# to true) and ask before every call. The pure read tools say so; write tools keep the cautious default.
READ_ONLY = ToolAnnotations(read_only_hint=True, destructive_hint=False, idempotent_hint=True, open_world_hint=False)


async def _call(name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
    subject = _subject()
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == subject).first()
        if user is None:
            raise ToolError("Forge account not found")
        return await execute_coach_tool(name, arguments or {}, user, db)
    except ToolError:
        raise
    except Exception as exc:
        logger.exception("MCP Coach tool %s failed", name)
        raise ToolError("Forge could not load this tool's data") from exc
    finally:
        db.close()


@mcp.tool(annotations=READ_ONLY)
async def get_user_profile() -> dict[str, Any]:
    """Read the user's profile, daily calorie/macro targets (nutrition_targets) and the goals (weight goal, nutrition rules)."""
    return await _call("get_user_profile")


@mcp.tool(annotations=READ_ONLY)
async def get_training_plan() -> dict[str, Any]:
    """Read native Forge training plans, descriptions, and exercises."""
    return await _call("get_training_plan")


@mcp.tool(annotations=READ_ONLY)
async def get_latest_workout() -> dict[str, Any]:
    """Read the most recently completed workout with notes, in-workout exercise notes (session_note), the closing training_note, cardio_done/cardio_minutes and completed sets."""
    return await _call("get_latest_workout")


async def _call_sync(function: Callable[..., dict[str, Any]], **kwargs: Any) -> dict[str, Any]:
    """Run a synchronous plan/program/exercise function for the token owner in a worker thread."""
    subject = _subject()

    def run() -> dict[str, Any]:
        db = SessionLocal()
        try:
            user = db.query(User).filter(User.id == subject).first()
            if user is None:
                raise ToolError("Forge account not found")
            return function(db, user, **kwargs)
        finally:
            db.close()

    try:
        return await run_in_threadpool(run)
    except ToolError:
        raise
    except (ForgePlanToolError, GoalError) as exc:
        raise ToolError(str(exc)) from exc
    except Exception as exc:
        logger.exception("MCP tool %s failed", getattr(function, "__name__", "?"))
        raise ToolError("Forge could not complete this request") from exc


def _range_args(**values: Any) -> dict[str, Any]:
    return {key: value for key, value in values.items() if value is not None}


@mcp.tool(annotations=READ_ONLY)
async def get_workouts(
    start_date: Annotated[str | None, Field(description="YYYY-MM-DD, inclusive")] = None,
    end_date: Annotated[str | None, Field(description="YYYY-MM-DD, inclusive; default today")] = None,
    days: Annotated[int | None, Field(ge=1, le=730, description="Last N days when start_date is omitted (default 365)")] = None,
    limit: Annotated[int, Field(ge=1, le=60)] = 20,
    offset: Annotated[int, Field(ge=0)] = 0,
    detail: Annotated[Literal["auto", "summary", "full"], Field(description="summary = one compact line per exercise (best for long ranges); full = every set with notes (max 15 workouts per call); auto = full for up to 10 workouts")] = "auto",
) -> dict[str, Any]:
    """Read completed Forge workouts for a date range (up to 730 days), newest first.

    The response reports total_matching, has_more and next_offset so you can page through
    long ranges. Prefer detail='summary' for ranges longer than a few weeks.
    Each workout may carry the user's training_note and cardio_done/cardio_minutes:
    cardio done in the same session, which explains a longer duration. In full detail planned_sets and done_sets
    tell how many working sets the workout was started with and how many were done (0 planned = a course).
    """
    return await _call("get_workouts", _range_args(
        start_date=start_date, end_date=end_date, days=days, limit=limit, offset=offset, detail=detail,
    ))


@mcp.tool(annotations=READ_ONLY)
async def list_ranks() -> dict[str, Any]:
    """All exercises with their strength rank (Eisen I … Meister III, Legende) and "stronger than X %" from the
    Strength Level standards at the user's sex and bodyweight; for exercises without a rank the reason."""
    return await _call("list_ranks")


@mcp.tool(annotations=READ_ONLY)
async def get_exercise_rank(exercise_name: Annotated[str, Field(min_length=1, max_length=120)]) -> dict[str, Any]:
    """Why the user has a rank in one exercise: best estimated 1RM with set and date, bodyweight, the limits of every
    step at their bodyweight and what is missing for the next step. Explain from these numbers, never estimate."""
    return await _call("get_exercise_rank", {"exercise_name": exercise_name})


@mcp.tool(annotations=READ_ONLY)
async def get_strength_standards(
    reference: Annotated[str, Field(min_length=1, max_length=60, description="Reference key or name, e.g. bench-press")],
    sex: Annotated[str | None, Field(description="m or w; default the user's setting")] = None,
    bodyweight: Annotated[float | None, Field(ge=30, le=250, description="kg; default the user's 7-day average")] = None,
) -> dict[str, Any]:
    """The Strength Level table of one reference exercise: five levels with their percentiles and the derived rank
    steps, plus who the comparison group is (self-reported lifters, not the general population)."""
    return await _call("get_strength_standards", {"reference": reference, "sex": sex, "bodyweight": bodyweight})


@mcp.tool(annotations=READ_ONLY)
async def get_rank_history(exercise_name: Annotated[str, Field(min_length=1, max_length=120)]) -> dict[str, Any]:
    """Rank promotions and demotions of one exercise with dates."""
    return await _call("get_rank_history", {"exercise_name": exercise_name})


@mcp.tool(annotations=READ_ONLY)
async def get_exercise_history(
    exercise_name: Annotated[str, Field(min_length=1, max_length=120)],
    start_date: Annotated[str | None, Field(description="YYYY-MM-DD, inclusive")] = None,
    end_date: Annotated[str | None, Field(description="YYYY-MM-DD, inclusive; default today")] = None,
    days: Annotated[int | None, Field(ge=1, le=730, description="Last N days when start_date is omitted (default 365)")] = None,
    limit: Annotated[int, Field(ge=1, le=60, description="Most recent sessions to list")] = 20,
) -> dict[str, Any]:
    """Read completed-set history for an exercise by its exact name within a date range.

    Includes in-workout notes, the best estimated 1RM per session, and a summary of the whole range.
    """
    return await _call("get_exercise_history", _range_args(
        exercise_name=exercise_name, start_date=start_date, end_date=end_date, days=days, limit=limit,
    ))


@mcp.tool(annotations=READ_ONLY)
async def get_nutrition_day(
    date: str | None = None,
    include_food_items: bool = False,
) -> dict[str, Any]:
    """Read what was tracked in Forge on YYYY-MM-DD (omit for today): calorie/macro totals, daily targets,
    the split by the user's own meals (e.g. Frühstück, Pre-Workout) and, with include_food_items, every food with amount and time."""
    arguments: dict[str, Any] = {"include_food_items": include_food_items}
    if date is not None:
        arguments["date"] = date
    return await _call("get_nutrition_day", arguments)


@mcp.tool(annotations=READ_ONLY)
async def get_nutrition_range(
    start_date: Annotated[str | None, Field(description="YYYY-MM-DD, inclusive")] = None,
    end_date: Annotated[str | None, Field(description="YYYY-MM-DD, inclusive; default today")] = None,
    days: Annotated[int | None, Field(ge=1, le=180, description="Last N days when start_date is omitted (default 7)")] = None,
    granularity: Annotated[Literal["auto", "day", "week", "month"], Field(description="day = one row per day (max 31 days); week/month = averaged periods; auto picks by range length")] = "auto",
) -> dict[str, Any]:
    """Read nutrition for a date range (up to 180 days).

    Always returns a summary with averages and target attainment over logged days, plus either
    daily rows or weekly/monthly periods. Data comes from Forge's own food tracking.
    """
    return await _call("get_nutrition_range", _range_args(
        start_date=start_date, end_date=end_date, days=days, granularity=granularity,
    ))


@mcp.tool(annotations=READ_ONLY)
async def get_steps(date: str | None = None) -> dict[str, Any]:
    """Read step count for YYYY-MM-DD; omit date for today.

    Requires a Google Health connection with the activity read scope.
    Returns: available, source, date, steps.
    """
    return await _call("get_steps", {"date": date} if date is not None else {})


@mcp.tool(annotations=READ_ONLY)
async def get_sleep(date: str | None = None) -> dict[str, Any]:
    """Read sleep duration and stage breakdown (light, deep, REM, awake) for the night ending on YYYY-MM-DD.

    Omit date for last night. Requires Google Health connection with sleep read scope.
    Returns total_sleep_min and a list of stages with start/end times and duration_min.
    """
    return await _call("get_sleep", {"date": date} if date is not None else {})


@mcp.tool(annotations=READ_ONLY)
async def get_weight_history(
    days: Annotated[int, Field(ge=7, le=365)] = 90,
) -> dict[str, Any]:
    """Read locally collected weight history for the recent period."""
    return await _call("get_weight_history", {"days": days})


@mcp.tool(annotations=READ_ONLY)
async def get_weekly_recaps(
    limit: Annotated[int, Field(ge=1, le=26)] = 6,
) -> dict[str, Any]:
    """The last weekly recaps with key numbers, coach insights, proposals and the user's decisions, plus the long-term coach dossier."""
    return await _call("get_weekly_recaps", {"limit": limit})


# ── Analytics ────────────────────────────────────────────────────────────────────

class GoalScenario(BaseModel):
    name: str | None = Field(None, max_length=60)
    calorie_change_per_day: float = Field(0, ge=-2000, le=2000, description="Negative = eat less, positive = eat more")
    extra_steps_per_day: float = Field(0, ge=0, le=40000)


@mcp.tool(annotations=READ_ONLY)
async def get_volume_and_frequency_analysis(
    weeks: Annotated[int, Field(ge=1, le=26, description="Complete weeks to analyse (default 8)")] = 8,
    end_date: Annotated[str | None, Field(description="YYYY-MM-DD; default today")] = None,
) -> dict[str, Any]:
    """Weekly effective hard sets and frequency per muscle group, with the parts trained and the volume curve.

    Sets count per group (primary 1, each other group named as secondary 0.5, never more than 1 per set). Each group sits
    on a curve with diminishing returns (share = 1 − e^(−sets/8)): zones wenig < 4, wirksam < 10, stark < 16, gesättigt.
    """
    return await _call("get_volume_and_frequency_analysis", _range_args(weeks=weeks, end_date=end_date))


@mcp.tool(annotations=READ_ONLY)
async def get_strength_progression_analytics(
    exercise_name: Annotated[str | None, Field(max_length=120, description="Exact name for one lift with a timeline; omit for a summary of the most-trained lifts")] = None,
    start_date: str | None = None,
    end_date: str | None = None,
    days: Annotated[int | None, Field(ge=1, le=730, description="Default 90")] = None,
    top_n: Annotated[int, Field(ge=1, le=15)] = 8,
    plateau_weeks: Annotated[int, Field(ge=2, le=12, description="Window used to detect plateaus")] = 4,
) -> dict[str, Any]:
    """Estimated 1RM (Epley/Brzycki), tonnage and plateau detection, e.g. 'stalled for 5 weeks at 95-97.5 kg'."""
    return await _call("get_strength_progression_analytics", _range_args(
        exercise_name=exercise_name, start_date=start_date, end_date=end_date, days=days, top_n=top_n, plateau_weeks=plateau_weeks,
    ))


@mcp.tool(annotations=READ_ONLY)
async def get_metabolic_trend_analysis(
    windows: Annotated[list[Annotated[int, Field(ge=7, le=120)]] | None, Field(max_length=4, description="Window lengths in days; default [30, 60, 90]")] = None,
) -> dict[str, Any]:
    """Estimate real TDEE from tracked intake (Forge food tracking) and the morning-weight trend: smoothed current value with uncertainty, windows, 12-week history and a metabolic-adaptation check. Days under 1000 kcal count as incompletely tracked and are left out."""
    return await _call("get_metabolic_trend_analysis", _range_args(windows=windows))


@mcp.tool(annotations=READ_ONLY)
async def get_macro_adherence_score(
    start_date: str | None = None,
    end_date: str | None = None,
    days: Annotated[int | None, Field(ge=1, le=120, description="Default 30")] = None,
    tolerance_pct: Annotated[int, Field(ge=1, le=30)] = 5,
) -> dict[str, Any]:
    """Share of days within calorie/protein goals, Mon-Thu vs Fri-Sun deviation, per-weekday averages and macro split."""
    return await _call("get_macro_adherence_score", _range_args(
        start_date=start_date, end_date=end_date, days=days, tolerance_pct=tolerance_pct,
    ))


@mcp.tool(annotations=READ_ONLY)
async def get_sleep_and_performance_correlation(
    start_date: str | None = None,
    end_date: str | None = None,
    days: Annotated[int | None, Field(ge=1, le=60, description="Default 45")] = None,
    sleep_target_hours: Annotated[int, Field(ge=5, le=10)] = 8,
) -> dict[str, Any]:
    """Correlate the previous night's sleep with trend-adjusted workout performance; includes 7-night sleep debt."""
    return await _call("get_sleep_and_performance_correlation", _range_args(
        start_date=start_date, end_date=end_date, days=days, sleep_target_hours=sleep_target_hours,
    ))


@mcp.tool(annotations=READ_ONLY)
async def get_performance_correlations(
    start_date: str | None = None,
    end_date: str | None = None,
    days: Annotated[int | None, Field(ge=1, le=120, description="Default 90")] = None,
) -> dict[str, Any]:
    """Personal performance patterns: morning vs evening training and previous-day step count."""
    return await _call("get_performance_correlations", _range_args(start_date=start_date, end_date=end_date, days=days))


@mcp.tool(annotations=READ_ONLY)
async def project_goal_timeline(
    target_weight_kg: Annotated[float | None, Field(ge=30, le=300, description="Default: the target weight from the profile goals")] = None,
    scenarios: Annotated[list[GoalScenario] | None, Field(max_length=6, description="What-if cases; defaults to -200 kcal/day and +3000 steps/day when losing")] = None,
) -> dict[str, Any]:
    """Project when a target weight is reached from the current trend (earliest-latest corridor) and simulate scenarios.

    Without target_weight_kg the profile goal is used, and the result compares the current rate with the rate the goal date requires.
    """
    return await _call("project_goal_timeline", _range_args(
        target_weight_kg=target_weight_kg,
        scenarios=[item.model_dump(exclude_none=True) for item in scenarios] if scenarios else None,
    ))


# ── Goals, day note, weight ─────────────────────────────────────────────────────

@mcp.tool(annotations=READ_ONLY)
async def get_goals() -> dict[str, Any]:
    """Read the goals: weight goal (start/target weight and date, current weight, kg to go, days left, required kg/week),
    the daily targets (kcal, protein, carbs, fat, sugar and salt limits) and the free-text nutrition rules."""
    return await _call("get_goals")


def _parse_day(value: str | None, field: str) -> date_type | None:
    if value is None:
        return None
    try:
        return date_type.fromisoformat(value)
    except ValueError as exc:
        raise ToolError(f"{field}: bitte ein Datum im Format YYYY-MM-DD angeben.") from exc


def _apply_goals(db: Any, user: User, *, fields: dict[str, Any]) -> dict[str, Any]:
    return profile_goals.set_goals(db, user, fields)


@mcp.tool()
async def set_goals(
    start_weight_kg: Annotated[float | None, Field(description="Weight on the start date; also stored as that day's weight entry")] = None,
    start_date: Annotated[str | None, Field(description="YYYY-MM-DD; start of the weight chart")] = None,
    target_weight_kg: float | None = None,
    target_date: Annotated[str | None, Field(description="YYYY-MM-DD; must be after start_date")] = None,
    kcal: float | None = None,
    protein: Annotated[float | None, Field(description="grams per day")] = None,
    carbs: Annotated[float | None, Field(description="grams per day")] = None,
    fat: Annotated[float | None, Field(description="grams per day")] = None,
    sugar: Annotated[float | None, Field(description="upper limit, grams per day")] = None,
    salt: Annotated[float | None, Field(description="upper limit, grams per day")] = None,
    fiber: Annotated[float | None, Field(description="minimum, grams per day")] = None,
    nutrition_rules: Annotated[str | None, Field(max_length=2000, description="Free text; empty string clears it")] = None,
) -> dict[str, Any]:
    """Set or overwrite goals. Only the fields you pass change; omitted fields stay as they are.

    Daily targets apply from today on (earlier days keep their targets). The first time targets are set,
    kcal, protein, carbs and fat are needed together. Returns the goals after the change.
    """
    fields: dict[str, Any] = {
        "start_weight_kg": start_weight_kg, "start_date": _parse_day(start_date, "start_date"),
        "target_weight_kg": target_weight_kg, "target_date": _parse_day(target_date, "target_date"),
        "kcal": kcal, "protein": protein, "carbs": carbs, "fat": fat, "sugar": sugar, "salt": salt, "fiber": fiber,
        "nutrition_rules": nutrition_rules,
    }
    return await _call_sync(_apply_goals, fields={key: value for key, value in fields.items() if value is not None})


def _apply_day_note(db: Any, user: User, *, day: date_type, text: str) -> dict[str, Any]:
    return {"date": day.isoformat(), "text": day_notes.set_note(db, user.id, day, text)}


@mcp.tool()
async def set_day_note(
    text: Annotated[str, Field(max_length=2000, description="Free text; empty string deletes the note")],
    date: Annotated[str | None, Field(description="YYYY-MM-DD; default today")] = None,
) -> dict[str, Any]:
    """Write (overwrite) the free-text note of one day, e.g. illness, bad sleep or a restaurant visit.

    The note is returned with that day's nutrition and workouts.
    """
    return await _call_sync(_apply_day_note, day=_parse_day(date, "date") or berlin_today(), text=text)


def _apply_weight(db: Any, user: User, *, weight_kg: float, day: date_type | None) -> dict[str, Any]:
    return profile_goals.save_weight(db, user, weight_kg, day)


@mcp.tool()
async def log_weight(
    weight_kg: Annotated[float, Field(ge=20, le=400)],
    date: Annotated[str | None, Field(description="YYYY-MM-DD; default today")] = None,
) -> dict[str, Any]:
    """Add a body weight measurement (a day can have several; identical values within minutes count once)."""
    return await _call_sync(_apply_weight, weight_kg=weight_kg, day=_parse_day(date, "date"))


# ── Training plans, split and exercise library ──────────────────────────────────

@mcp.tool(annotations=READ_ONLY)
async def list_plans() -> dict[str, Any]:
    """List all training plans (routines) with IDs, ordered exercises and their set structure.

    Each exercise shows warmup_sets, working_sets and the individual sets with target reps/weight,
    the last performed values and the coach's current suggestion.
    """
    return await _call_sync(forge_plan_tools.list_plans)


@mcp.tool()
async def create_plan(
    name: Annotated[str, Field(min_length=1, max_length=255)],
    exercises: Annotated[list[PlanExerciseSpec], Field(max_length=30, description="Ordered exercises. Per exercise give warmup_sets and working_sets (e.g. 1 and 2), or explicit sets.")],
    description: Annotated[str | None, Field(max_length=500)] = None,
    plan_type: Literal["workout", "course"] = "workout",
    default_duration_minutes: Annotated[int | None, Field(ge=1, le=720, description="Courses only")] = None,
    position: Annotated[int | None, Field(ge=0, le=100, description="Display order; default: appended")] = None,
) -> dict[str, Any]:
    """Create a training plan. Exercises must already exist (see list_exercises / create_exercise).

    A plan without warmup_sets/working_sets/sets for an exercise gets 3 working sets by default.
    Courses (plan_type='course') hold no exercises and need default_duration_minutes.
    """
    return await _call_sync(
        forge_plan_tools.create_plan,
        name=name, description=description, plan_type=plan_type,
        default_duration_minutes=default_duration_minutes, position=position, exercises=exercises,
    )


@mcp.tool()
async def update_plan(
    plan_id: UUID,
    name: Annotated[str | None, Field(min_length=1, max_length=255)] = None,
    description: Annotated[str | None, Field(max_length=500, description="Empty string clears it")] = None,
    default_duration_minutes: Annotated[int | None, Field(ge=1, le=720)] = None,
    position: Annotated[int | None, Field(ge=0, le=100)] = None,
    exercises: Annotated[list[PlanExerciseSpec] | None, Field(max_length=30, description="The COMPLETE desired exercise list in the desired order. Omit to leave exercises untouched. Exercises already in the plan keep their sets, notes and machine profile unless you override them; omitted exercises are removed.")] = None,
) -> dict[str, Any]:
    """Edit a plan: rename it, reorder/add/remove exercises, or change warm-up and working sets.

    Only the fields you pass change. To change one exercise's sets, pass the full exercise list
    and set warmup_sets/working_sets (or sets) on that entry.
    """
    return await _call_sync(
        forge_plan_tools.update_plan,
        plan_id=plan_id, name=name, description=description,
        default_duration_minutes=default_duration_minutes, position=position, exercises=exercises,
    )


@mcp.tool()
async def delete_plan(
    plan_id: UUID,
    confirm: Annotated[bool, Field(description="Must be true. Ask the user before deleting.")] = False,
) -> dict[str, Any]:
    """Permanently delete a plan. It is also removed from the training split; workout history is kept."""
    return await _call_sync(forge_plan_tools.delete_plan, plan_id=plan_id, confirm=confirm)


@mcp.tool(annotations=READ_ONLY)
async def get_training_program() -> dict[str, Any]:
    """Read the training split (rhythm): mode, ordered routine slots, weekdays and the next routine."""
    return await _call_sync(forge_plan_tools.get_training_program)


@mcp.tool()
async def update_training_program(
    program_id: Annotated[UUID | None, Field(description="Default: the active program")] = None,
    name: Annotated[str | None, Field(min_length=1, max_length=255)] = None,
    mode: Annotated[Literal["rotation", "weekly"] | None, Field(description="rotation = routines run in slot order and repeat; weekly = routines are bound to weekdays")] = None,
    is_active: bool | None = None,
    routines: Annotated[list[ProgramRoutineSpec] | None, Field(max_length=30, description="The COMPLETE ordered slot list. In rotation mode a plan may repeat (A-B-A). In weekly mode every plan appears once with its weekdays.")] = None,
) -> dict[str, Any]:
    """Change the split: switch between rotation and weekly, reorder slots, or assign weekdays.

    Only the fields you pass change. This does not move the rotation pointer; the result shows the next routine.
    """
    return await _call_sync(
        forge_plan_tools.update_training_program,
        program_id=program_id, name=name, mode=mode, is_active=is_active, routines=routines,
    )


@mcp.tool(annotations=READ_ONLY)
async def list_exercises() -> dict[str, Any]:
    """List all exercises with IDs, equipment, muscle groups and machine profiles, plus the allowed option values."""
    return await _call_sync(forge_plan_tools.list_exercises)


@mcp.tool()
async def create_exercise(
    name: Annotated[str, Field(min_length=1, max_length=255)],
    primary_muscle_group: Annotated[str, Field(description="One of the muscle_groups from list_exercises options, preferably the precise part (e.g. Upper Chest, Lats, Triceps Long Head); follow muscle_rules")],
    equipment: Literal["none", "barbell", "dumbbell", "kettlebell", "cable", "machine", "other"] = "other",
    icon: Annotated[str, Field(description="One of the icons from list_exercises options")] = "Dumbbell",
    secondary_muscle_groups: Annotated[list[str], Field(max_length=3, description="At most 3 textbook synergists, see muscle_rules")] = [],
    machine_profile_ids: Annotated[list[UUID] | None, Field(max_length=20, description="Machine/cable exercises only")] = None,
) -> dict[str, Any]:
    """Create a new exercise in the library."""
    return await _call_sync(
        forge_plan_tools.create_exercise,
        name=name, primary_muscle_group=primary_muscle_group, equipment=equipment, icon=icon,
        secondary_muscle_groups=list(secondary_muscle_groups), machine_profile_ids=machine_profile_ids,
    )


@mcp.tool()
async def update_exercise(
    exercise_id: UUID,
    name: Annotated[str | None, Field(min_length=1, max_length=255)] = None,
    primary_muscle_group: str | None = None,
    equipment: Literal["none", "barbell", "dumbbell", "kettlebell", "cable", "machine", "other"] | None = None,
    icon: str | None = None,
    secondary_muscle_groups: Annotated[list[str] | None, Field(max_length=3, description="Replaces the whole list; at most 3 textbook synergists, see muscle_rules")] = None,
    machine_profile_ids: Annotated[list[UUID] | None, Field(max_length=20, description="Replaces the linked profiles")] = None,
) -> dict[str, Any]:
    """Edit an exercise. Only the fields you pass change. Past workouts keep their original snapshot."""
    return await _call_sync(
        forge_plan_tools.update_exercise,
        exercise_id=exercise_id, name=name, primary_muscle_group=primary_muscle_group, equipment=equipment,
        icon=icon, secondary_muscle_groups=secondary_muscle_groups, machine_profile_ids=machine_profile_ids,
    )


mcp_http_app = mcp.streamable_http_app(
    streamable_http_path="/",
    json_response=True,
    stateless_http=True,
    max_request_body_size=256 * 1024,
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=_csv(settings.mcp_allowed_hosts),
        allowed_origins=_csv(settings.mcp_allowed_origins),
    ),
)


# ── The in-app Coach ─────────────────────────────────────────────────────────────
# The Coach chat in the app offers every tool of this server, so it can do exactly what an MCP client can.

def _openai_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """Turn a tool's Pydantic input schema into the plain JSON Schema subset every chat model accepts.

    References are inlined, optional values lose their null branch (leaving them out means "unchanged"),
    and titles, defaults and string formats go (a UUID is named in the description instead).
    """
    definitions = schema.get("$defs", {})

    def clean(node: Any) -> Any:
        if isinstance(node, list):
            return [clean(item) for item in node]
        if not isinstance(node, dict):
            return node
        node = dict(node)
        reference = node.pop("$ref", None)
        if isinstance(reference, str):
            return clean({**definitions.get(reference.rsplit("/", 1)[-1], {}), **node})
        options = node.pop("anyOf", None)
        if isinstance(options, list):
            options = [option for option in options if option.get("type") != "null"]
            if len(options) == 1:
                return clean({**options[0], **node})
            if options and all(set(option) == {"type"} for option in options) and {"type": "string"} in options:
                node["type"] = "string"  # e.g. a weekday as 0-6 or a name: text carries both, the tool parses digits
            elif options:
                node["anyOf"] = clean(options)
        if node.pop("format", None) == "uuid":
            node["description"] = f"{node.get('description', '')} (UUID)".strip()
        for key in ("$defs", "title", "default"):
            node.pop(key, None)
        if isinstance(node.get("properties"), dict):
            node["properties"] = {name: clean(value) for name, value in node["properties"].items()}
        if "items" in node:
            node["items"] = clean(node["items"])
        return node

    cleaned = clean(schema)
    cleaned.setdefault("type", "object")
    cleaned.setdefault("properties", {})
    return cleaned


async def coach_tool_declarations() -> list[dict[str, Any]]:
    """Every tool of this server as an OpenAI function declaration, in the server's order."""
    return [
        {"type": "function", "function": {"name": tool.name, "description": tool.description or "", "parameters": _openai_schema(tool.input_schema)}}
        for tool in await mcp.list_tools()
    ]


async def run_tool_for_user(user_id: Any, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    """Run one tool of this server for a signed-in Forge user: same validation, same code, same result.

    A refused call (unknown tool, invalid arguments, a rule of the tool) comes back as {"error": ...}
    with the tool's own message, so the Coach can correct itself.
    """
    token = _in_app_user.set(str(user_id))
    try:
        result = await mcp.call_tool(name, arguments)
    except ToolError as exc:
        return {"error": str(exc)}
    finally:
        _in_app_user.reset(token)
    text = "".join(getattr(item, "text", "") for item in getattr(result, "content", None) or [])
    if getattr(result, "is_error", False):
        return {"error": text or "Das Tool ist fehlgeschlagen."}
    structured = getattr(result, "structured_content", None)
    if isinstance(structured, dict):
        return structured["result"] if set(structured) == {"result"} and isinstance(structured["result"], dict) else structured
    try:
        parsed = json.loads(text)
    except ValueError:
        return {"result": text}
    return parsed if isinstance(parsed, dict) else {"result": parsed}
