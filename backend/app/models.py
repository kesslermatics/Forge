"""
SQLAlchemy database models.
"""
import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Float, Boolean, Date, DateTime, ForeignKey, Integer, JSON, UniqueConstraint, Index, Table, CheckConstraint, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


forge_exercise_machine_profiles = Table(
    "forge_exercise_machine_profiles",
    Base.metadata,
    Column(
        "exercise_id",
        UUID(as_uuid=True),
        ForeignKey("forge_exercises.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "machine_profile_id",
        UUID(as_uuid=True),
        ForeignKey("forge_machine_profiles.id", ondelete="CASCADE"),
        primary_key=True,
    ),
)


class User(Base):
    """User model for authentication and API key storage."""

    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String(50), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    hevy_api_key = Column(String(512), nullable=True)       # Encrypted with Fernet
    first_name = Column(String(100), nullable=True)          # User-managed profile data
    height_cm = Column(Float, nullable=True)                 # User-managed profile data
    # True: the coach suggests heavier weights, the user confirms them after warming up.
    confirm_weight_increases = Column(Boolean, nullable=False, server_default="false", default=False)
    # True: warm-up sets keep last time's weight and reps; the coach never changes them.
    fixed_warmups = Column(Boolean, nullable=False, server_default="false", default=False)
    language = Column(String(5), nullable=False, server_default="de")  # "de" or "en"
    approved = Column(Boolean, nullable=False, default=False, server_default="false")  # new accounts wait for an admin
    # E-mail of the user's Crave account when the username is not that e-mail; Crave sends recipes to it.
    crave_email = Column(String(320), nullable=True, index=True)
    weight_clothing_seeded = Column(Boolean, nullable=False, server_default="false")  # default clothing list was created once
    training_plan = Column(JSON, nullable=True)                          # List of workout names in current plan
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    weight_entries = relationship("WeightEntry", back_populates="user", cascade="all, delete-orphan")
    nutrition_meal_slots = relationship("NutritionMealSlot", back_populates="user", cascade="all, delete-orphan")
    nutrition_entries = relationship("NutritionEntry", back_populates="user", cascade="all, delete-orphan")
    nutrition_goals = relationship("NutritionGoal", back_populates="user", cascade="all, delete-orphan")
    profile_goal = relationship("ProfileGoal", back_populates="user", cascade="all, delete-orphan", uselist=False)
    day_notes = relationship("DayNote", back_populates="user", cascade="all, delete-orphan")
    weekly_recaps = relationship("WeeklyRecap", back_populates="user", cascade="all, delete-orphan")
    coach_dossier = relationship("CoachDossier", back_populates="user", cascade="all, delete-orphan", uselist=False)
    monthly_recaps = relationship("MonthlyRecap", back_populates="user", cascade="all, delete-orphan")
    weight_clothing_items = relationship("WeightClothingItem", back_populates="user", cascade="all, delete-orphan")
    forge_exercises = relationship("ForgeExercise", back_populates="user", cascade="all, delete-orphan")
    forge_machine_profiles = relationship("ForgeMachineProfile", back_populates="user", cascade="all, delete-orphan")
    forge_plans = relationship("ForgeTrainingPlan", back_populates="user", cascade="all, delete-orphan")
    forge_programs = relationship("ForgeTrainingProgram", back_populates="user", cascade="all, delete-orphan")
    forge_sessions = relationship("ForgeWorkoutSession", back_populates="user", cascade="all, delete-orphan")
    forge_progress_photos = relationship("ForgeProgressPhoto", back_populates="user", cascade="all, delete-orphan")
    chat_conversations = relationship("ChatConversation", back_populates="user", cascade="all, delete-orphan")
    google_health_connection = relationship("GoogleHealthConnection", back_populates="user", cascade="all, delete-orphan", uselist=False)
    google_health_exports = relationship("GoogleHealthWorkoutExport", back_populates="user", cascade="all, delete-orphan")
    google_health_oauth_states = relationship("GoogleHealthOAuthState", back_populates="user", cascade="all, delete-orphan")
    api_keys = relationship("ApiKey", back_populates="user", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<User(id={self.id}, username={self.username})>"


class ApiKey(Base):
    """Non-expiring personal API key metadata; only the secret hash is persisted."""

    __tablename__ = "api_keys"
    __table_args__ = (
        CheckConstraint("length(btrim(name)) > 0", name="ck_api_keys_name_not_blank"),
        CheckConstraint("length(secret_hash) = 64", name="ck_api_keys_hash_length"),
        CheckConstraint("revoked_at IS NULL OR revoked_at >= created_at", name="ck_api_keys_revoked_after_creation"),
        Index("ix_api_keys_user_created", "user_id", "created_at"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    key_id = Column(String(16), nullable=False, unique=True, index=True)
    secret_hash = Column(String(64), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    last_used_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="api_keys")


class ChatConversation(Base):
    """A user-owned global Coach conversation."""

    __tablename__ = "chat_conversations"
    __table_args__ = (
        Index("ix_chat_conversations_user_updated", "user_id", "updated_at"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(160), nullable=False, server_default="Neuer Chat")
    summary = Column(String(12000), nullable=True)
    summary_until_sequence = Column(Integer, nullable=True)
    next_sequence = Column(Integer, nullable=False, server_default="0")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="chat_conversations")
    messages = relationship(
        "ChatMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="ChatMessage.sequence",
    )


class ChatMessage(Base):
    """A persisted user or assistant message in a global Coach conversation."""

    __tablename__ = "chat_messages"
    __table_args__ = (
        UniqueConstraint("conversation_id", "sequence", name="uq_chat_message_sequence"),
        Index("ix_chat_messages_conversation_sequence", "conversation_id", "sequence"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    conversation_id = Column(UUID(as_uuid=True), ForeignKey("chat_conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    sequence = Column(Integer, nullable=False)
    role = Column(String(16), nullable=False)
    content = Column(String(16000), nullable=False)
    status = Column(String(16), nullable=False, server_default="completed")
    agent_details = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    conversation = relationship("ChatConversation", back_populates="messages")


class WeightEntry(Base):
    """
    Body weight measurement, entered by the user in the app (PUT /api/briefing/weight).
    Several per user per date are allowed; ``created_at`` is the time of day of the measurement.
    Everything that needs one value per day uses the mean of that day.
    """

    __tablename__ = "weight_entries"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    date = Column(Date, nullable=False, index=True)
    weight_kg = Column(Float, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="weight_entries")

    def __repr__(self):
        return f"<WeightEntry(user_id={self.user_id}, date={self.date}, weight={self.weight_kg})>"


class NutritionMealSlot(Base):
    """A user-defined tracking slot such as "Frühstück" or "Pre-Workout"."""

    __tablename__ = "nutrition_meal_slots"
    __table_args__ = (
        UniqueConstraint("user_id", "name", name="uq_nutrition_slot_user_name"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(60), nullable=False)
    position = Column(Integer, nullable=False, server_default="0")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="nutrition_meal_slots")


class NutritionEntry(Base):
    """One tracked food with an immutable nutrient snapshot.

    The catalog lives in a separate, rebuildable database, so entries keep everything they
    need (name, per-100 values, totals) and reference the catalog only loosely.
    """

    __tablename__ = "nutrition_entries"
    __table_args__ = (
        Index("ix_nutrition_entries_user_date", "user_id", "date"),
        Index("ix_nutrition_entries_user_food", "user_id", "source", "source_id"),
        CheckConstraint("amount > 0 AND amount <= 10000", name="ck_nutrition_entry_amount"),
        CheckConstraint("unit IN ('g', 'ml')", name="ck_nutrition_entry_unit"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    slot_id = Column(UUID(as_uuid=True), ForeignKey("nutrition_meal_slots.id", ondelete="SET NULL"), nullable=True, index=True)
    date = Column(Date, nullable=False)
    source = Column(String(16), nullable=False)          # bls | off | estimate
    source_id = Column(String(64), nullable=False)       # BLS code, barcode or a hash of the estimated name
    name = Column(String(300), nullable=False)
    brand = Column(String(120), nullable=True)
    unit = Column(String(2), nullable=False, server_default="g")
    amount = Column(Float, nullable=False)               # grams or millilitres
    kcal = Column(Float, nullable=False, server_default="0")
    protein = Column(Float, nullable=False, server_default="0")
    carbs = Column(Float, nullable=False, server_default="0")
    fat = Column(Float, nullable=False, server_default="0")
    sugar = Column(Float, nullable=True)
    fiber = Column(Float, nullable=True)
    saturated = Column(Float, nullable=True)
    salt = Column(Float, nullable=True)
    per_100 = Column(JSON, nullable=False)               # core values per 100 g/ml at tracking time
    nutrients_per_100 = Column(JSON, nullable=True)      # extra nutrient list snapshot
    logged_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User", back_populates="nutrition_entries")
    slot = relationship("NutritionMealSlot")


class NutritionFoodOverride(Base):
    """User-edited name and brand of a catalog food.

    The catalog is rebuilt and delta-synced from Open Food Facts, so edits live here and are
    applied on top of the catalog rows; a sync can never overwrite them.
    """

    __tablename__ = "nutrition_food_overrides"
    __table_args__ = (
        UniqueConstraint("user_id", "source", "source_id", name="uq_nutrition_food_override"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    source = Column(String(16), nullable=False)
    source_id = Column(String(64), nullable=False)
    name = Column(String(300), nullable=False)
    brand = Column(String(120), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class NutritionTrackSettings(Base):
    """Per-user preferences for free-text tracking (e.g. whether stated weights are raw or cooked).

    Stored as one JSON document so new preferences need no schema migration; the API validates it.
    """

    __tablename__ = "nutrition_track_settings"

    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    preferences = Column(JSON, nullable=False, default=dict)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class NutritionInbox(Base):
    """A recipe sent from Crave, waiting to be tracked: Forge offers it in a banner until it is used or dismissed.

    ``ingredients`` are the recipe's lines for ``servings`` portions (``[{name, amount, unit}]``, amount may be
    null); ``portions`` is what the user had chosen in Crave and preselects the banner.
    """

    __tablename__ = "nutrition_inbox"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    source = Column(String(20), nullable=False, default="crave")
    title = Column(String(200), nullable=False)
    servings = Column(Float, nullable=False, default=1)
    portions = Column(Float, nullable=False, default=1)
    ingredients = Column(JSON, nullable=False, default=list)
    image = Column(Text, nullable=True)  # small JPEG data URL
    # Set in Python (microseconds everywhere), so recipes sent in the same second keep their order.
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), server_default=func.now())


class NutritionGoal(Base):
    """Daily calorie, macro, sugar and salt targets, valid from a date until the next entry.

    Changing the targets adds (or overwrites today's) row, so past days keep being measured
    against the targets that applied back then. The oldest row also covers earlier days.
    Sugar and salt are upper limits and optional; fiber is an optional minimum.
    """

    __tablename__ = "nutrition_goals"
    __table_args__ = (
        UniqueConstraint("user_id", "valid_from", name="uq_nutrition_goal_user_from"),
        CheckConstraint("kcal > 0", name="ck_nutrition_goal_kcal"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    valid_from = Column(Date, nullable=False)
    kcal = Column(Float, nullable=False)
    protein = Column(Float, nullable=False)
    carbs = Column(Float, nullable=False)
    fat = Column(Float, nullable=False)
    sugar = Column(Float, nullable=True)
    salt = Column(Float, nullable=True)
    fiber = Column(Float, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="nutrition_goals")


class ProfileGoal(Base):
    """The user's body-weight goal and free-text nutrition rules (one row per user).

    ``start_*`` is the weight at ``start_date``; the weight chart begins on that date.
    All fields are optional so a goal can be built up step by step.
    """

    __tablename__ = "profile_goals"

    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    start_weight_kg = Column(Float, nullable=True)
    start_date = Column(Date, nullable=True)
    target_weight_kg = Column(Float, nullable=True)
    target_date = Column(Date, nullable=True)
    nutrition_rules = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="profile_goal")


class WeightClothingItem(Base):
    """Something worn while weighing (shorts, phone, ...). The weight card subtracts it on tap."""

    __tablename__ = "weight_clothing_items"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(24), nullable=False)
    weight_g = Column(Integer, nullable=False)
    icon = Column(String(16), nullable=False)
    position = Column(Integer, nullable=False, default=0)

    user = relationship("User", back_populates="weight_clothing_items")


class DayNote(Base):
    """Free text for one calendar day. Delivered with the day's nutrition and training to the Coach."""

    __tablename__ = "day_notes"
    __table_args__ = (UniqueConstraint("user_id", "date", name="uq_day_note_user_date"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    date = Column(Date, nullable=False)
    text = Column(Text, nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="day_notes")


class WeeklyRecap(Base):
    """The story of one training week (Monday to Sunday), generated once in the night to Monday.

    ``payload`` is exactly what the app plays (see frontend recap/types.ts). ``facts`` keeps the
    extra numbers and the allowed proposals the LLM worked from, so later recaps and the Coach can
    look back. ``decisions`` holds what the user did with each proposal.
    """

    __tablename__ = "weekly_recaps"
    __table_args__ = (UniqueConstraint("user_id", "week_start", name="uq_weekly_recap_user_week"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    week_start = Column(Date, nullable=False)
    payload = Column(JSON, nullable=False)
    facts = Column(JSON, nullable=False, default=dict)
    decisions = Column(JSON, nullable=False, default=dict)
    model = Column(String(120), nullable=True)
    seen_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="weekly_recaps")


class MonthlyRecap(Base):
    """The story of one calendar month: the long view (strength curves, body, metabolism, patterns) and strategic proposals.

    Same structure as ``WeeklyRecap``; kept in its own table so the two never collide.
    """

    __tablename__ = "monthly_recaps"
    __table_args__ = (UniqueConstraint("user_id", "month_start", name="uq_monthly_recap_user_month"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    month_start = Column(Date, nullable=False)
    payload = Column(JSON, nullable=False)
    facts = Column(JSON, nullable=False, default=dict)
    decisions = Column(JSON, nullable=False, default=dict)
    model = Column(String(120), nullable=True)
    seen_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="monthly_recaps")


class ForgeSessionStory(Base):
    """The texts of the short story played after a workout.

    Numbers are recomputed from the session on every request; only what the LLM wrote is kept here,
    together with a signature of the logged sets, so editing the session afterwards rewrites the texts.
    """

    __tablename__ = "forge_session_stories"

    session_id = Column(UUID(as_uuid=True), ForeignKey("forge_workout_sessions.id", ondelete="CASCADE"), primary_key=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    signature = Column(String(64), nullable=False)
    texts = Column(JSON, nullable=False, default=dict)
    model = Column(String(120), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class CoachDossier(Base):
    """Long-term memory the weekly recap rewrites every week: patterns, what worked, what the user declined."""

    __tablename__ = "coach_dossiers"

    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    text = Column(Text, nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="coach_dossier")


class ForgeExercise(Base):
    """A user-owned canonical exercise linked to reusable machine profiles."""

    __tablename__ = "forge_exercises"
    __table_args__ = (UniqueConstraint("user_id", "name", name="uq_forge_exercise_user_name"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    icon = Column(String(64), nullable=False, server_default="Dumbbell")
    equipment = Column(String(16), nullable=False, server_default="other")
    primary_muscle_group = Column(String(64), nullable=False)
    secondary_muscle_groups = Column(JSON, nullable=False, default=list)
    # Ranks (docs/raenge-konzept.md): the reference exercise of the strength standards, chosen once by the LLM.
    rank_reference = Column(String(40), nullable=True)
    rank_approximate = Column(Boolean, nullable=False, default=False, server_default="false")
    rank_confidence = Column(String(8), nullable=True)                 # high | medium | low
    rank_mapped_at = Column(DateTime(timezone=True), nullable=True)    # empty: not looked at yet
    load_reading = Column(String(10), nullable=True)                   # single (one side/dumbbell) | combined | empty
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", back_populates="forge_exercises")
    machine_profiles = relationship(
        "ForgeMachineProfile",
        secondary=forge_exercise_machine_profiles,
        back_populates="exercises",
        order_by="ForgeMachineProfile.name",
    )
    plan_exercises = relationship("ForgePlanExercise", back_populates="exercise")


class ForgeMachineProfile(Base):
    """A reusable, user-owned loading profile assignable to several exercises."""

    __tablename__ = "forge_machine_profiles"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    model = Column(String(100), nullable=True)
    notes = Column(String(500), nullable=True)
    loading_system = Column(String(16), nullable=False, default="unknown", server_default="unknown")
    load_basis = Column(String(16), nullable=False, default="unknown", server_default="unknown")
    available_weights_kg = Column(JSON, nullable=False, default=list, server_default="[]")
    # Historical sessions retain this profile's ID; archived profiles are hidden from new selections.
    is_archived = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", back_populates="forge_machine_profiles")
    exercises = relationship(
        "ForgeExercise",
        secondary=forge_exercise_machine_profiles,
        back_populates="machine_profiles",
    )
    plan_exercises = relationship("ForgePlanExercise", back_populates="machine_profile")
    session_exercises = relationship("ForgeSessionExercise", back_populates="machine_profile")


class ForgeTrainingPlan(Base):
    """A named, user-owned training day/plan with ordered exercises."""

    __tablename__ = "forge_training_plans"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(String(500), nullable=True)
    plan_type = Column(String(16), nullable=False, server_default="workout")
    default_duration_minutes = Column(Integer, nullable=True)
    position = Column(Integer, nullable=False, server_default="0")
    # A plan may have one optional private, normalized image stored outside the database.
    image_storage_key = Column(String(512), nullable=True)
    image_content_type = Column(String(100), nullable=True)
    image_byte_size = Column(Integer, nullable=True)
    image_width = Column(Integer, nullable=True)
    image_height = Column(Integer, nullable=True)
    image_sha256 = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", back_populates="forge_plans")
    exercises = relationship(
        "ForgePlanExercise",
        back_populates="plan",
        cascade="all, delete-orphan",
        order_by="ForgePlanExercise.position",
    )


class ForgePlanExercise(Base):
    """One selected canonical exercise (and optional machine profile) within a plan."""

    __tablename__ = "forge_plan_exercises"
    __table_args__ = (UniqueConstraint("plan_id", "position", name="uq_forge_plan_exercise_position"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    plan_id = Column(UUID(as_uuid=True), ForeignKey("forge_training_plans.id", ondelete="CASCADE"), nullable=False, index=True)
    exercise_id = Column(UUID(as_uuid=True), ForeignKey("forge_exercises.id", ondelete="RESTRICT"), nullable=False, index=True)
    machine_profile_id = Column(UUID(as_uuid=True), ForeignKey("forge_machine_profiles.id", ondelete="SET NULL"), nullable=True)
    position = Column(Integer, nullable=False)
    notes = Column(String(500), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    plan = relationship("ForgeTrainingPlan", back_populates="exercises")
    exercise = relationship("ForgeExercise", back_populates="plan_exercises")
    machine_profile = relationship("ForgeMachineProfile", back_populates="plan_exercises")
    sets = relationship(
        "ForgePlanSet",
        back_populates="plan_exercise",
        cascade="all, delete-orphan",
        order_by="ForgePlanSet.position",
    )


class ForgePlanSet(Base):
    """A prescribed set with history, editable target, and coach recommendation."""

    __tablename__ = "forge_plan_sets"
    __table_args__ = (UniqueConstraint("plan_exercise_id", "position", name="uq_forge_plan_set_position"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    plan_exercise_id = Column(UUID(as_uuid=True), ForeignKey("forge_plan_exercises.id", ondelete="CASCADE"), nullable=False, index=True)
    position = Column(Integer, nullable=False)
    set_type = Column(String(16), nullable=False, server_default="working")
    previous_weight_kg = Column(Float, nullable=True)
    previous_reps = Column(Integer, nullable=True)
    current_weight_kg = Column(Float, nullable=True)
    current_reps = Column(Integer, nullable=True)
    coach_suggested_weight_kg = Column(Float, nullable=True)
    coach_suggested_reps = Column(Integer, nullable=True)
    note = Column(String(300), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    plan_exercise = relationship("ForgePlanExercise", back_populates="sets")


class ForgeTrainingProgram(Base):
    """An active program that orders native routines by rotation or weekday schedule."""

    __tablename__ = "forge_training_programs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    mode = Column(String(16), nullable=False, server_default="rotation")
    is_active = Column(Boolean, nullable=False, server_default="true")
    rotation_cursor = Column(Integer, nullable=False, server_default="0")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", back_populates="forge_programs")
    routines = relationship(
        "ForgeProgramRoutine",
        back_populates="program",
        cascade="all, delete-orphan",
        order_by="ForgeProgramRoutine.position",
    )
    sessions = relationship("ForgeWorkoutSession", back_populates="program")


class ForgeProgramRoutine(Base):
    """Links one routine template to a program slot and optionally its weekdays.

    A rotation may deliberately repeat the same routine in several slots (for example
    A-B-A), so identity is the ordered slot rather than the routine itself.
    """

    __tablename__ = "forge_program_routines"
    __table_args__ = (UniqueConstraint("program_id", "position", name="uq_forge_program_routine_position"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    program_id = Column(UUID(as_uuid=True), ForeignKey("forge_training_programs.id", ondelete="CASCADE"), nullable=False, index=True)
    plan_id = Column(UUID(as_uuid=True), ForeignKey("forge_training_plans.id", ondelete="CASCADE"), nullable=False, index=True)
    position = Column(Integer, nullable=False)
    weekdays = Column(JSON, nullable=False, default=list)  # Monday=0 through Sunday=6
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    program = relationship("ForgeTrainingProgram", back_populates="routines")
    plan = relationship("ForgeTrainingPlan")


class ForgeWorkoutSession(Base):
    """An editable snapshot of a routine at the moment a user starts training."""

    __tablename__ = "forge_workout_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    program_id = Column(UUID(as_uuid=True), ForeignKey("forge_training_programs.id", ondelete="SET NULL"), nullable=True, index=True)
    source_plan_id = Column(UUID(as_uuid=True), ForeignKey("forge_training_plans.id", ondelete="SET NULL"), nullable=True, index=True)
    name = Column(String(255), nullable=False)
    status = Column(String(16), nullable=False, server_default="active")
    started_at = Column(DateTime(timezone=True), server_default=func.now())
    completed_at = Column(DateTime(timezone=True), nullable=True)
    # One immutable, server-validated Gemini briefing for this session snapshot.
    start_coaching = Column(JSON, nullable=True)
    # Free-text wish behind an ad-hoc session (e.g. "Rücken, 30 Minuten"), shown to the coach.
    user_request = Column(Text, nullable=True)
    # Short description: copied from the routine, or written by the AI for composed sessions.
    description = Column(Text, nullable=True)
    # Written on the closing page of a session: context for the whole workout (e.g. why it took longer).
    training_note = Column(Text, nullable=True)
    cardio_done = Column(Boolean, nullable=False, server_default="false")
    cardio_minutes = Column(Integer, nullable=True)
    # Working sets the session was started with. Later edits do not change it, so what was done can be
    # measured against the plan. NULL for courses and for sessions from before this was stored.
    planned_sets = Column(Integer, nullable=True)

    user = relationship("User", back_populates="forge_sessions")
    program = relationship("ForgeTrainingProgram", back_populates="sessions")
    exercises = relationship(
        "ForgeSessionExercise",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="ForgeSessionExercise.position",
    )
    messages = relationship(
        "ForgeSessionMessage",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="ForgeSessionMessage.created_at",
    )


class ForgePreparedSession(Base):
    """The next workout of an account, prepared at night (services/session_ahead.py). One per account; a copy goes into
    the session when it is started, as long as `basis` still describes what the preparation was made from."""

    __tablename__ = "forge_prepared_sessions"

    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    plan_id = Column(UUID(as_uuid=True), ForeignKey("forge_training_plans.id", ondelete="CASCADE"), nullable=False)
    basis = Column(String(64), nullable=False)
    exercises = Column(JSON, nullable=False)  # ids and targets in the order of the workout
    coaching = Column(JSON, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False)


class ForgeSessionExercise(Base):
    """A session-local exercise snapshot, allowing live deviation from the routine."""

    __tablename__ = "forge_session_exercises"
    __table_args__ = (UniqueConstraint("session_id", "position", name="uq_forge_session_exercise_position"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id = Column(UUID(as_uuid=True), ForeignKey("forge_workout_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    source_exercise_id = Column(UUID(as_uuid=True), ForeignKey("forge_exercises.id", ondelete="SET NULL"), nullable=True)
    source_plan_exercise_id = Column(UUID(as_uuid=True), ForeignKey("forge_plan_exercises.id", ondelete="SET NULL"), nullable=True)
    source_machine_profile_id = Column(UUID(as_uuid=True), ForeignKey("forge_machine_profiles.id", ondelete="RESTRICT"), nullable=True, index=True)
    name = Column(String(255), nullable=False)
    icon = Column(String(64), nullable=False, server_default="Dumbbell")
    equipment = Column(String(16), nullable=False, server_default="other")
    primary_muscle_group = Column(String(64), nullable=False)
    secondary_muscle_groups = Column(JSON, nullable=False, default=list)
    machine_profile_name = Column(String(100), nullable=True)
    machine_profile_snapshot = Column(JSON, nullable=True)
    notes = Column(String(500), nullable=True)
    coach_guidance = Column(JSON, nullable=True)
    # Free-text note the user writes during the workout (pain, form, machine occupied, ...).
    session_note = Column(Text, nullable=True)
    # Coaching generated after this exercise was deliberately added live.
    addition_coaching = Column(JSON, nullable=True)
    position = Column(Integer, nullable=False)

    session = relationship("ForgeWorkoutSession", back_populates="exercises")
    machine_profile = relationship("ForgeMachineProfile", back_populates="session_exercises")
    sets = relationship(
        "ForgeSessionSet",
        back_populates="session_exercise",
        cascade="all, delete-orphan",
        order_by="ForgeSessionSet.position",
    )


class ForgeSessionSet(Base):
    """A live set with planned, actual, and coach-proposed values."""

    __tablename__ = "forge_session_sets"
    __table_args__ = (UniqueConstraint("session_exercise_id", "position", name="uq_forge_session_set_position"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_exercise_id = Column(UUID(as_uuid=True), ForeignKey("forge_session_exercises.id", ondelete="CASCADE"), nullable=False, index=True)
    position = Column(Integer, nullable=False)
    set_type = Column(String(16), nullable=False, server_default="working")
    target_weight_kg = Column(Float, nullable=True)
    target_reps = Column(Integer, nullable=True)
    actual_weight_kg = Column(Float, nullable=True)
    actual_reps = Column(Integer, nullable=True)
    coach_suggested_weight_kg = Column(Float, nullable=True)
    coach_suggested_reps = Column(Integer, nullable=True)
    completed = Column(Boolean, nullable=False, server_default="false")
    note = Column(String(300), nullable=True)

    session_exercise = relationship("ForgeSessionExercise", back_populates="sets")


class ForgeSessionMessage(Base):
    """Persisted, session-scoped coaching chat with an optional pending action."""

    __tablename__ = "forge_session_messages"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id = Column(UUID(as_uuid=True), ForeignKey("forge_workout_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(16), nullable=False)
    content = Column(String(4000), nullable=False)
    proposed_action = Column(JSON, nullable=True)
    action_status = Column(String(16), nullable=True)  # pending, applied, dismissed
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    session = relationship("ForgeWorkoutSession", back_populates="messages")


class ForgeProgressPhoto(Base):
    """Private, user-owned figure snapshot metadata; image bytes stay in backend-only storage."""

    __tablename__ = "forge_progress_photos"
    __table_args__ = (
        Index("ix_forge_progress_photos_user_taken_created", "user_id", "taken_on", "created_at"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    taken_on = Column(Date, nullable=False)
    view = Column(String(16), nullable=False, server_default="front")
    note = Column(String(500), nullable=True)
    storage_key = Column(String(512), nullable=False)
    content_type = Column(String(100), nullable=False, server_default="image/webp")
    byte_size = Column(Integer, nullable=False)
    width = Column(Integer, nullable=False)
    height = Column(Integer, nullable=False)
    sha256 = Column(String(64), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", back_populates="forge_progress_photos")


class GoogleHealthConnection(Base):
    """Encrypted OAuth credentials and connection state for one Google Health account."""

    __tablename__ = "google_health_connections"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    refresh_token = Column(String(4096), nullable=False)
    access_token = Column(String(4096), nullable=True)
    token_expires_at = Column(DateTime(timezone=True), nullable=True)
    scope = Column(String(2000), nullable=False)
    status = Column(String(32), nullable=False, server_default="connected")
    last_error = Column(String(1000), nullable=True)
    connected_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", back_populates="google_health_connection")


class GoogleHealthWorkoutExport(Base):
    """One durable, idempotent export attempt per completed Forge session."""

    __tablename__ = "google_health_workout_exports"
    __table_args__ = (UniqueConstraint("session_id", name="uq_google_health_export_session"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id = Column(UUID(as_uuid=True), ForeignKey("forge_workout_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(32), nullable=False, server_default="pending")
    external_data_point_name = Column(String(512), nullable=True)
    last_error = Column(String(1000), nullable=True)
    attempt_count = Column(Integer, nullable=False, server_default="0")
    attempted_at = Column(DateTime(timezone=True), nullable=True)
    exported_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", back_populates="google_health_exports")
    session = relationship("ForgeWorkoutSession")


class GoogleHealthOAuthState(Base):
    """Short-lived, single-use OAuth CSRF state bound to one local account."""

    __tablename__ = "google_health_oauth_states"

    state = Column(String(128), primary_key=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="google_health_oauth_states")


# ── App surface ───────────────────────────────────────────────────────────────────────

class UserUiPreference(Base):
    """Small per-user switches for the app surface (e.g. Home ordering). Never used for scoring."""

    __tablename__ = "user_ui_preferences"

    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    data = Column(JSON, nullable=False, default=dict)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


# ── Ragnarök (docs/spiel-konzept.md) ──────────────────────────────────────────────────

class RagnarokProfile(Base):
    """A player's city: when it was founded and how far the Schmiede has been raised.

    XP themselves are never stored here; they are the sum of the Spielprotokoll (``ragnarok_bookings``).
    """

    __tablename__ = "ragnarok_profiles"

    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    started_on = Column(Date, nullable=False)                       # first day that earns XP
    stage = Column(Integer, nullable=False, default=1)              # Schmiede stage reached by passed trials (1–24)
    seen_booking_id = Column(Integer, nullable=False, default=0)    # the city has shown every booking up to this one
    seen_stage = Column(Integer, nullable=False, default=1)         # the last stage-up ceremony shown
    welcomed = Column(Boolean, nullable=False, default=False)       # Heid's greeting on the first visit
    gold = Column(Integer, nullable=False, default=0, server_default="0")        # collected from the gyms, not yet spent
    iron_spent = Column(Integer, nullable=False, default=0, server_default="0")  # Eisen is earned by deeds (counted), only spending is stored
    tutorials = Column(JSON, nullable=False, default=list, server_default="[]")  # Heid's explanations already shown (Phase 7)
    walhall = Column(Integer, nullable=False, default=0, server_default="0")      # built stages of Walhall (0–8), the goal of 2027
    records_paid = Column(Integer, nullable=False, default=0, server_default="0")  # record days already paid out in gold
    trials_paid = Column(Integer, nullable=False, default=0, server_default="0")   # passed trials already paid out in gold
    deeds_synced = Column(Boolean, nullable=False, default=False, server_default="false")  # old Eisen changed into gold
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class RagnarokBooking(Base):
    """One line of the Spielprotokoll. Append-only: corrections are new lines that point to the one they correct.

    ``key`` identifies what a line is about (rule + source + period); the sum of all lines with the same key
    is what that source is currently worth.
    """

    __tablename__ = "ragnarok_bookings"
    __table_args__ = (
        Index("ix_ragnarok_bookings_user_key", "user_id", "key"),
        Index("ix_ragnarok_bookings_user_day", "user_id", "day"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    key = Column(String(240), nullable=False)
    rule = Column(String(16), nullable=False)
    version = Column(Integer, nullable=False, default=1)
    day = Column(Date, nullable=False)
    xp = Column(Float, nullable=False, default=0.0)
    kind = Column(String(16), nullable=False, default="regel")     # regel | korrektur | storno | info
    source_type = Column(String(24), nullable=True)
    source_id = Column(String(120), nullable=True)
    title = Column(String(200), nullable=False, default="")
    inputs = Column(JSON, nullable=False, default=dict)
    calc = Column(Text, nullable=False, default="")
    reason = Column(Text, nullable=False, default="")
    flags = Column(JSON, nullable=False, default=list)
    corrects_id = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class RagnarokTrial(Base):
    """The task on the Runenstein that opens the next Schmiede stage. Python sets template and numbers; Heid
    (the LLM) only writes the announcement."""

    __tablename__ = "ragnarok_trials"
    __table_args__ = (Index("ix_ragnarok_trials_user_status", "user_id", "status"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    stage = Column(Integer, nullable=False)                         # the stage this trial opens
    title_trial = Column(Boolean, nullable=False, default=False)    # the harder trial at a title boundary
    attempt = Column(Integer, nullable=False, default=1)
    retry_of = Column(Integer, nullable=True)
    area = Column(String(16), nullable=False)                       # training | ernaehrung | waage
    template = Column(String(32), nullable=False)
    params = Column(JSON, nullable=False, default=dict)
    task = Column(Text, nullable=False)                             # the task with its numbers, written by Python
    heid = Column(JSON, nullable=True)                              # {"text", "pose", "model"}: Heid's announcement
    starts_at = Column(DateTime(timezone=True), nullable=False)     # only deeds from here on count
    due_on = Column(Date, nullable=False)                           # last day of the window
    status = Column(String(16), nullable=False, default="offen")    # offen | bestanden | verfehlt
    progress = Column(JSON, nullable=False, default=dict)           # the last evaluation
    decided_on = Column(Date, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class RagnarokGym(Base):
    """A gym (Phase 2): founded on a plot of a neighbourhood, opened with its third Herzstück. It has no level of its
    own; its look comes from the neighbourhood and the profile of its Herzstücke."""

    __tablename__ = "ragnarok_gyms"
    __table_args__ = (UniqueConstraint("user_id", "district", "plot", name="uq_ragnarok_gym_plot"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    district = Column(String(16), nullable=False)
    plot = Column(Integer, nullable=False)
    opened_at = Column(DateTime(timezone=True), nullable=True)        # the third Herzstück was placed
    profile = Column(String(16), nullable=True)                       # the profile the picture was made for
    image_key = Column(String(200), nullable=True)
    image_status = Column(String(12), nullable=False, default="none")  # none | pending | ready | failed
    image_attempts = Column(Integer, nullable=False, default=0)
    image_requested_at = Column(DateTime(timezone=True), nullable=True)
    extension = Column(Integer, nullable=False, default=1, server_default="1")   # Ausbaustufe I–V
    gold_collected_at = Column(DateTime(timezone=True), nullable=True)            # gold piles up from here (opening or last tap)
    reviews_seen_at = Column(DateTime(timezone=True), nullable=True)
    ruined_at = Column(DateTime(timezone=True), nullable=True)                    # lost to a creature (Phase 5), until a Herzstück is trained
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class RagnarokHeart(Base):
    """A Herzstück: a favourite exercise set up as a device in a gym. Its level is counted, never stored: the
    training days with a new best since the city was founded."""

    __tablename__ = "ragnarok_hearts"
    __table_args__ = (UniqueConstraint("user_id", "exercise_key", name="uq_ragnarok_heart_exercise"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    gym_id = Column(Integer, ForeignKey("ragnarok_gyms.id", ondelete="CASCADE"), nullable=False, index=True)
    exercise_key = Column(String(120), nullable=False)                 # records.identity()[0]: exercise id or "name:…"
    name = Column(String(255), nullable=False)                         # the exercise name when it was set up
    image_key = Column(String(200), nullable=True)
    image_status = Column(String(12), nullable=False, default="none")
    image_attempts = Column(Integer, nullable=False, default=0)
    image_requested_at = Column(DateTime(timezone=True), nullable=True)
    placed_at = Column(DateTime(timezone=True), server_default=func.now())


class RagnarokEquipment(Base):
    """Bought equipment of a gym (Phase 3): it never grows, it opens the gym to more kinds of guests."""

    __tablename__ = "ragnarok_equipment"
    __table_args__ = (UniqueConstraint("gym_id", "item", name="uq_ragnarok_equipment_item"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    gym_id = Column(Integer, ForeignKey("ragnarok_gyms.id", ondelete="CASCADE"), nullable=False, index=True)
    item = Column(String(24), nullable=False)
    bought_at = Column(DateTime(timezone=True), server_default=func.now())


class RagnarokReview(Base):
    """A guest's review of a gym (Phase 3). Python sets the guest and the stars, the LLM writes the text."""

    __tablename__ = "ragnarok_reviews"
    __table_args__ = (Index("ix_ragnarok_reviews_gym", "gym_id", "created_at"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    gym_id = Column(Integer, ForeignKey("ragnarok_gyms.id", ondelete="CASCADE"), nullable=False)
    guest = Column(String(60), nullable=False)
    kind = Column(String(16), nullable=False)                       # resident type
    stars = Column(Integer, nullable=False)
    text = Column(Text, nullable=False)
    model = Column(String(80), nullable=True)                       # None: Python's own line
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class RagnarokBarItem(Base):
    """A product on a gym's bar (Phase 4): one of the player's staples, a food tracked on at least three days."""

    __tablename__ = "ragnarok_bar"
    __table_args__ = (UniqueConstraint("gym_id", "staple_key", name="uq_ragnarok_bar_item"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    gym_id = Column(Integer, ForeignKey("ragnarok_gyms.id", ondelete="CASCADE"), nullable=False, index=True)
    staple_key = Column(String(100), nullable=False)                # source:source_id of the food
    name = Column(String(300), nullable=False)
    placed_at = Column(DateTime(timezone=True), server_default=func.now())


class RagnarokProductImage(Base):
    """The picture of one of the player's products, drawn when it first goes on a bar and kept for every gym."""

    __tablename__ = "ragnarok_product_images"
    __table_args__ = (UniqueConstraint("user_id", "staple_key", name="uq_ragnarok_product_image"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    staple_key = Column(String(100), nullable=False)
    name = Column(String(300), nullable=False)
    brand = Column(String(200), nullable=True)
    image_key = Column(String(200), nullable=True)
    image_status = Column(String(12), nullable=False, default="none")
    image_attempts = Column(Integer, nullable=False, default=0)
    image_requested_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class RagnarokBeast(Base):
    """The creature of the week (Phase 5): one for every player, chosen by the LLM on the first visit of the week."""

    __tablename__ = "ragnarok_beasts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    week_start = Column(Date, nullable=False, unique=True)          # Monday of its week
    name = Column(String(80), nullable=True)                        # empty until the LLM has chosen
    mythology = Column(String(80), nullable=True)
    epithet = Column(String(120), nullable=True)
    lore = Column(Text, nullable=True)
    look = Column(Text, nullable=True)                              # English, for the image model
    image_key = Column(String(200), nullable=True)
    image_status = Column(String(12), nullable=False, default="none")
    image_attempts = Column(Integer, nullable=False, default=0)
    image_requested_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class RagnarokFight(Base):
    """One player's fight against a creature: its life from their own past weeks, its target a random district."""

    __tablename__ = "ragnarok_fights"
    __table_args__ = (UniqueConstraint("user_id", "beast_id", name="uq_ragnarok_fight"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    beast_id = Column(Integer, ForeignKey("ragnarok_beasts.id", ondelete="CASCADE"), nullable=False)
    district = Column(String(16), nullable=False)
    starts_on = Column(Date, nullable=False)
    ends_on = Column(Date, nullable=False)                          # the last day that counts
    hp = Column(Integer, nullable=False)
    seen_damage = Column(Float, nullable=False, default=0.0)        # the hits up to here were already played on the map
    outcome = Column(String(12), nullable=False, default="offen")   # offen | gewonnen | verloren | verschont (ended in a pause)
    decided_at = Column(DateTime(timezone=True), nullable=True)
    loot_gold = Column(Integer, nullable=False, default=0)
    loot_iron = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class RagnarokPause(Base):
    """Phase 8: a pause of one player's city (illness, holiday). Its days freeze the creature, the care and the trial."""

    __tablename__ = "ragnarok_pauses"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    starts_on = Column(Date, nullable=False)
    ends_on = Column(Date, nullable=True)                           # the last paused day; empty while it lasts
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class ForgeExerciseRank(Base):
    """The rank a user holds in one exercise: promoted at once, demoted only after 7 days below the line."""

    __tablename__ = "forge_exercise_ranks"

    exercise_id = Column(UUID(as_uuid=True), ForeignKey("forge_exercises.id", ondelete="CASCADE"), primary_key=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    division = Column(Integer, nullable=False)                       # 0 Eisen I … 20 Meister III, 21 Legende
    percent = Column(Float, nullable=False)
    e1rm = Column(Float, nullable=True)
    bodyweight = Column(Float, nullable=True)
    below_since = Column(Date, nullable=True)                        # first day under the held division
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ForgeRankEvent(Base):
    """A rank change, for the story after training, the history and the coach."""

    __tablename__ = "forge_rank_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    exercise_id = Column(UUID(as_uuid=True), ForeignKey("forge_exercises.id", ondelete="CASCADE"), nullable=False, index=True)
    from_division = Column(Integer, nullable=True)
    to_division = Column(Integer, nullable=False)
    percent = Column(Float, nullable=False)
    session_id = Column(UUID(as_uuid=True), nullable=True, index=True)
    reason = Column(String(16), nullable=True)                        # kraft | koerpergewicht | pause
    created_at = Column(DateTime(timezone=True), server_default=func.now())
