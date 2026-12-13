"""Set how the weight of exercises is entered (ranks: one side/dumbbell or both together), once, from what the users
said. Each argument is "First name:Exercise name=single|combined".

    cd backend && python tools/set_load_readings.py "Matti:Schrägbankdrücken=combined" "Robert:Cable Flys=combined"
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.database import SessionLocal  # noqa: E402
from app.models import ForgeExercise, User  # noqa: E402
from app.services import ranks  # noqa: E402


def main(pairs: list[str]) -> None:
    db = SessionLocal()
    missing = 0
    touched: set = set()
    try:
        for pair in pairs:
            who_what, reading = pair.rsplit("=", 1)
            first_name, name = who_what.split(":", 1)
            row = db.query(ForgeExercise).join(User, ForgeExercise.user_id == User.id) \
                .filter(User.first_name == first_name, ForgeExercise.name == name).first()
            if row is None or reading not in ("single", "combined"):
                missing += 1
                print(f"nicht gefunden: {pair}", flush=True)
                continue
            row.load_reading = reading
            touched.add(row.user_id)
            print(f"gesetzt: {pair}", flush=True)
        db.flush()
        for user_id in touched:
            ranks.refresh(db, db.get(User, user_id))
        db.commit()
    finally:
        db.close()
    if missing:
        raise SystemExit(f"{missing} nicht gefunden")


if __name__ == "__main__":
    main(sys.argv[1:])
