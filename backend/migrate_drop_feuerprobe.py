"""
Migration: the Feuerprobe duel was removed completely (docs/spiel-konzept.md, Phase 0). Its tables go with it;
the daily database backups keep the old data. user_ui_preferences (the Home switches) stays.

Runs on every startup (idempotent). Run once by hand:
  cd backend
  python migrate_drop_feuerprobe.py
"""
from sqlalchemy import text
from app.database import engine

STATEMENTS = [
    "DROP TABLE IF EXISTS feuerprobe_months, feuerprobe_courts, feuerprobe_lanes, feuerprobe_orders, feuerprobe_zunder, "
    "feuerprobe_lead_days, feuerprobe_bookings, feuerprobe_invites, feuerprobe_duels, feuerprobe_members CASCADE;",
]


if __name__ == "__main__":
    with engine.begin() as conn:
        for statement in STATEMENTS:
            conn.execute(text(statement))
    print("Feuerprobe tables dropped.")
