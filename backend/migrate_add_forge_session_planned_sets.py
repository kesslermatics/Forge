"""Add how many working sets a session was started with.

Runs automatically on startup (idempotent). Manual run from backend:
  python migrate_add_forge_session_planned_sets.py
"""
from sqlalchemy import text

from app.database import engine


STATEMENTS = [
    "ALTER TABLE forge_workout_sessions ADD COLUMN IF NOT EXISTS planned_sets INTEGER;",
]


def migrate():
    with engine.connect() as conn:
        for statement in STATEMENTS:
            print(f"  ▸ Running: {statement.strip()[:70]}…")
            conn.execute(text(statement))
        conn.commit()
    print("\nForge session planned-sets migration complete.")


if __name__ == "__main__":
    migrate()
