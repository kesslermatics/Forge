"""Delete every account that waits for approval and was created before a given day, with all its data.

After the approval migration the test accounts of 20.11.2026 (and an unused account from February) wait, while the
accounts in real use were approved. Once:

    cd backend && python tools/delete_waiting_users.py 2026-12-14          # shows what would be deleted
    cd backend && python tools/delete_waiting_users.py 2026-12-14 --yes    # deletes it
"""
from __future__ import annotations

import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.database import SessionLocal  # noqa: E402
from app.models import User  # noqa: E402
from app.routes.admin import delete_waiting  # noqa: E402


def main(before: date, apply: bool) -> None:
    db = SessionLocal()
    try:
        waiting = db.query(User).filter(User.approved.is_(False), User.created_at < before).all()
        print(f"{len(waiting)} wartende Konten vor {before}", flush=True)
        failed = 0
        for user in waiting:
            try:
                with db.begin_nested():
                    delete_waiting(db, user) if apply else None
                print(f"  {'gelöscht' if apply else 'würde gelöscht'}: {user.id}", flush=True)
            except Exception as error:  # one stuck account must not stop the others
                failed += 1
                print(f"  FEHLER {user.id}: {error}", flush=True)
        if apply:
            db.commit()
        if failed:
            raise SystemExit(f"{failed} Konten nicht gelöscht")
        if not apply:
            raise SystemExit("Nichts gelöscht. Mit --yes ausführen.")
    finally:
        db.close()


if __name__ == "__main__":
    main(date.fromisoformat(sys.argv[1]), "--yes" in sys.argv[2:])
