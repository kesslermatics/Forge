"""
Migration: Ragnarök Phase 3 (gold, Eisen, extensions). New tables come from create_all; these add the new columns to
the tables Phase 1 and 2 created.

Runs on every startup (idempotent). Run once by hand:
  cd backend
  python migrate_add_ragnarok_economy.py
"""
from sqlalchemy import text
from app.database import engine

STATEMENTS = [
    "ALTER TABLE ragnarok_profiles ADD COLUMN IF NOT EXISTS gold INTEGER NOT NULL DEFAULT 0;",
    "ALTER TABLE ragnarok_profiles ADD COLUMN IF NOT EXISTS iron_spent INTEGER NOT NULL DEFAULT 0;",
    "ALTER TABLE ragnarok_gyms ADD COLUMN IF NOT EXISTS extension INTEGER NOT NULL DEFAULT 1;",
    "ALTER TABLE ragnarok_gyms ADD COLUMN IF NOT EXISTS gold_collected_at TIMESTAMP WITH TIME ZONE;",
    "ALTER TABLE ragnarok_gyms ADD COLUMN IF NOT EXISTS reviews_seen_at TIMESTAMP WITH TIME ZONE;",
    "ALTER TABLE ragnarok_gyms ADD COLUMN IF NOT EXISTS ruined_at TIMESTAMP WITH TIME ZONE;",              # Phase 5
    "ALTER TABLE ragnarok_profiles ADD COLUMN IF NOT EXISTS tutorials JSON NOT NULL DEFAULT '[]'::json;",  # Phase 7
    # The year 2027: one currency and Walhall.
    "ALTER TABLE ragnarok_profiles ADD COLUMN IF NOT EXISTS walhall INTEGER NOT NULL DEFAULT 0;",
    "ALTER TABLE ragnarok_profiles ADD COLUMN IF NOT EXISTS records_paid INTEGER NOT NULL DEFAULT 0;",
    "ALTER TABLE ragnarok_profiles ADD COLUMN IF NOT EXISTS trials_paid INTEGER NOT NULL DEFAULT 0;",
    "ALTER TABLE ragnarok_profiles ADD COLUMN IF NOT EXISTS deeds_synced BOOLEAN NOT NULL DEFAULT false;",
    # Gyms opened before Phase 3 start piling up gold from their opening.
    "UPDATE ragnarok_gyms SET gold_collected_at = opened_at WHERE gold_collected_at IS NULL AND opened_at IS NOT NULL;",
]


if __name__ == "__main__":
    with engine.begin() as conn:
        for statement in STATEMENTS:
            conn.execute(text(statement))
    print("Ragnarök economy columns added.")
