"""Start Ragnarök afresh for every player: cities, gyms, Spielprotokoll, trials, fights and pauses are deleted, so the
next visit founds a new city with today as its first day and Heid explains everything again.

Kept: the creatures of the weeks and the pictures of the bar products (shared by all players, drawn once).

    cd backend && python tools/reset_ragnarok.py          # shows what would be deleted
    cd backend && python tools/reset_ragnarok.py --yes    # deletes it
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import text  # noqa: E402

from app.database import engine  # noqa: E402

# Children before their parents.
TABLES = ("ragnarok_reviews", "ragnarok_bar", "ragnarok_equipment", "ragnarok_hearts", "ragnarok_gyms", "ragnarok_fights",
          "ragnarok_pauses", "ragnarok_trials", "ragnarok_bookings", "ragnarok_profiles")


def main(apply: bool) -> None:
    with engine.begin() as connection:
        for table in TABLES:
            count = connection.execute(text(f"SELECT count(*) FROM {table}")).scalar()
            if apply:
                connection.execute(text(f"DELETE FROM {table}"))
            print(f"{table}: {count} {'gelöscht' if apply else 'würden gelöscht'}", flush=True)
        if not apply:
            raise SystemExit("Nichts gelöscht. Mit --yes ausführen.")


if __name__ == "__main__":
    main("--yes" in sys.argv[1:])
