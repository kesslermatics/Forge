"""
HevyCoach-AI Backend
Main FastAPI application entry point.
"""
import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.database import engine, Base
from app.routes import auth, user
from app.routes import coach_tools as coach_tools_router
from app.routes import briefing as briefing_router
from app.routes import forge as forge_router
from app.routes import nutrition_tracking as nutrition_tracking_router
from app.routes import goals as goals_router
from app.routes import home as home_router
from app.routes import recaps as recaps_router
from app.routes import preferences as preferences_router
from app.routes import ragnarok as ragnarok_router
from app.routes import admin as admin_router
from app.routes import crave_inbox as crave_inbox_router
from app.routes import ranks as ranks_router
from app.mcp_server import mcp, mcp_http_app
from app.config import settings
from app.services import session_ahead

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)

# Create database tables (new tables only — does not add columns to existing tables)
Base.metadata.create_all(bind=engine)

# Auto-migrate: add any missing legacy columns and the complete Google Health schema on every deploy.
# New ORM tables are also covered by create_all above; the explicit Google Health
# statements keep production constraints and indexes aligned without manual shell work.
from sqlalchemy import text as _sql_text
from migrate_add_google_health import STATEMENTS as _google_health_migrations
from migrate_add_api_keys import STATEMENTS as _api_key_migrations
from migrate_add_forge_course_plans import STATEMENTS as _forge_course_plan_migrations
from migrate_add_forge_plan_images import STATEMENTS as _forge_plan_image_migrations
from migrate_archive_forge_machine_profiles import STATEMENTS as _forge_machine_profile_archive_migrations
from migrate_fix_forge_decimal_weights import STATEMENTS as _forge_decimal_weight_migrations
from migrate_forge_central_machine_profiles import STATEMENTS as _forge_machine_profile_migrations
from migrate_normalize_forge_machine_profiles import STARTUP_STATEMENTS as _forge_machine_profile_normalization_migrations
from migrate_forge_rotation_repeatable_routines import STATEMENTS as _forge_rotation_migrations
from migrate_add_forge_session_notes import STATEMENTS as _forge_session_note_migrations
from migrate_add_forge_session_training_note import STATEMENTS as _forge_session_training_note_migrations
from migrate_add_forge_session_planned_sets import STATEMENTS as _forge_session_planned_sets_migrations
from migrate_add_weight_clothing_seeded import STATEMENTS as _weight_clothing_seeded_migrations
from migrate_drop_feuerprobe import STATEMENTS as _drop_feuerprobe_migrations
from migrate_add_ragnarok_economy import STATEMENTS as _ragnarok_economy_migrations
from migrate_add_user_approval import STATEMENTS as _user_approval_migrations
from migrate_add_exercise_ranks import STATEMENTS as _exercise_rank_migrations
from migrate_add_nutrition_inbox import STATEMENTS as _nutrition_inbox_migrations

with engine.connect() as _conn:
    _legacy_migrations = [
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS training_plan JSON;",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS height_cm DOUBLE PRECISION;",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS confirm_weight_increases BOOLEAN NOT NULL DEFAULT FALSE;",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS fixed_warmups BOOLEAN NOT NULL DEFAULT FALSE;",
        "ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS agent_details JSON;",
        # nutrition_goals existed before sugar/salt limits; create_all does not add columns.
        "ALTER TABLE nutrition_goals ADD COLUMN IF NOT EXISTS sugar DOUBLE PRECISION;",
        "ALTER TABLE nutrition_goals ADD COLUMN IF NOT EXISTS salt DOUBLE PRECISION;",
        "ALTER TABLE nutrition_goals ADD COLUMN IF NOT EXISTS fiber DOUBLE PRECISION;",
        # Yazio was removed completely; drop its stored credentials.
        "ALTER TABLE users DROP COLUMN IF EXISTS yazio_email;",
        "ALTER TABLE users DROP COLUMN IF EXISTS yazio_password;",
        # weight_entries and chat tables are created by create_all above (new tables)
        # Several weight measurements per day are allowed now.
        "ALTER TABLE weight_entries DROP CONSTRAINT IF EXISTS uq_user_weight_date;",
    ]
    for stmt in _legacy_migrations:
        try:
            _conn.execute(_sql_text(stmt))
        except Exception:
            pass  # Legacy migration compatibility for already-deployed databases.
    _conn.commit()

# The reusable machine-profile schema and repeatable rotation slots change
# existing Forge tables. Run them fail-closed on startup so an old production
# database can never be served by the new ORM before it is migrated.
with engine.begin() as _conn:
    for stmt in _forge_decimal_weight_migrations:
        _conn.execute(_sql_text(stmt))
    for stmt in _forge_machine_profile_migrations:
        _conn.execute(_sql_text(stmt))
    for stmt in _forge_machine_profile_archive_migrations:
        _conn.execute(_sql_text(stmt))
    for stmt in _forge_machine_profile_normalization_migrations:
        _conn.execute(_sql_text(stmt))
    for stmt in _forge_rotation_migrations:
        _conn.execute(_sql_text(stmt))
    for stmt in _forge_session_note_migrations:
        _conn.execute(_sql_text(stmt))
    # Every session response reads the training note and cardio flag: migrate before serving.
    for stmt in _forge_session_training_note_migrations:
        _conn.execute(_sql_text(stmt))
    for stmt in _forge_session_planned_sets_migrations:
        _conn.execute(_sql_text(stmt))
    # users.weight_clothing_seeded is read by every authenticated request: migrate before serving.
    for stmt in _weight_clothing_seeded_migrations:
        _conn.execute(_sql_text(stmt))
    # The Feuerprobe was removed completely; its tables go too (the backups keep the data).
    for stmt in _drop_feuerprobe_migrations:
        _conn.execute(_sql_text(stmt))
    for stmt in _ragnarok_economy_migrations:
        _conn.execute(_sql_text(stmt))
    # users.approved is read by every login and request: migrate before serving.
    for stmt in _user_approval_migrations:
        _conn.execute(_sql_text(stmt))
    # forge_exercises carries the rank reference: every exercise query reads it, migrate before serving.
    for stmt in _exercise_rank_migrations:
        _conn.execute(_sql_text(stmt))
    # users.crave_email is read with every user row: migrate before serving.
    for stmt in _nutrition_inbox_migrations:
        _conn.execute(_sql_text(stmt))

# Forge course plans and Google Health are production capabilities. Do not hide
# failed schema migrations: failing startup is safer than serving incompatible APIs.
with engine.connect() as _conn:
    for stmt in _forge_course_plan_migrations:
        _conn.execute(_sql_text(stmt))
    for stmt in _forge_plan_image_migrations:
        _conn.execute(_sql_text(stmt))
    for stmt in _google_health_migrations:
        _conn.execute(_sql_text(stmt))
    for stmt in _api_key_migrations:
        _conn.execute(_sql_text(stmt))
    _conn.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage the shared MCP transport and the nightly preparation of workouts."""
    async with mcp.session_manager.run():
        night = asyncio.create_task(session_ahead.every_night())
        try:
            yield
        finally:
            night.cancel()


# Initialize FastAPI app
app = FastAPI(
    title="HevyCoach-AI",
    description="AI-powered coaching wrapper for the Hevy fitness app",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Configure CORS for frontend communication
# Origins are built from the FRONTEND_URL env var plus EXTRA_CORS_ORIGINS plus local dev origins.
_production_origins: list[str] = []

def _add_origin(url: str) -> None:
    """Add an origin (and its http variant) to the allowed list."""
    url = url.strip()
    if not url:
        return
    _production_origins.append(url)
    if url.startswith("https://"):
        _production_origins.append(url.replace("https://", "http://", 1))

# Primary frontend URL
_add_origin(settings.frontend_url)

# Additional origins (comma-separated EXTRA_CORS_ORIGINS env var)
for _origin in settings.extra_cors_origins.split(","):
    _add_origin(_origin)

# De-duplicate while preserving order
_seen: set[str] = set()
_deduped: list[str] = []
for _o in _production_origins:
    if _o not in _seen:
        _seen.add(_o)
        _deduped.append(_o)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        # Local development
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3000",
        # Production (from FRONTEND_URL + EXTRA_CORS_ORIGINS env vars)
        *_deduped,
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Training plans and histories are large, repetitive JSON: about a tenth of the size on the way to the phone.
# Event streams (coach, recognition, session preparation) are left alone by the middleware.
app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)

# Remote Streamable HTTP MCP endpoint. The mounted app authenticates every
# request with a personal Forge API key sent as Authorization: Bearer <key>.
app.mount("/mcp", mcp_http_app, name="mcp")

# Include routers
app.include_router(auth.router)
app.include_router(user.router)
app.include_router(coach_tools_router.router)
app.include_router(briefing_router.router)
app.include_router(forge_router.router)
app.include_router(nutrition_tracking_router.router)
app.include_router(goals_router.router)
app.include_router(home_router.router)
app.include_router(recaps_router.router)
app.include_router(preferences_router.router)
app.include_router(ragnarok_router.router)
app.include_router(admin_router.router)
app.include_router(ranks_router.router)
app.include_router(crave_inbox_router.router)


@app.get("/", tags=["Health"])
async def root():
    """Health check endpoint."""
    return {"message": "HevyCoach-AI API is running", "status": "healthy"}


@app.get("/health", tags=["Health"])
async def health_check():
    """Detailed health check endpoint."""
    return {
        "status": "healthy",
        "version": "1.0.0",
        "service": "HevyCoach-AI Backend"
    }
