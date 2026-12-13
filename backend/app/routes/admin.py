"""Approving new accounts (13.12.2026). Only the usernames in ADMIN_USERS see and use these routes."""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user, is_admin
from app.models import User

router = APIRouter(prefix="/api/admin", tags=["Admin"])


def _admin(current_user: User = Depends(get_current_user)) -> User:
    if not is_admin(current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Nur für Admins.")
    return current_user


def _pending(db: Session, user_id: UUID) -> User:
    user = db.get(User, user_id)
    if user is None or user.approved:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kein wartendes Konto.")
    return user


def delete_waiting(db: Session, user: User) -> None:
    """A waiting account goes with everything it created (the foreign keys cascade)."""
    db.delete(user)
    db.flush()


@router.get("/pending-users")
def pending_users(_: User = Depends(_admin), db: Session = Depends(get_db)):
    users = db.query(User).filter(User.approved.is_(False)).order_by(User.created_at.desc()).all()
    return [{"id": u.id, "username": u.username, "first_name": u.first_name,
             "created_at": u.created_at.isoformat() if u.created_at else None} for u in users]


@router.post("/users/{user_id}/approve")
def approve_user(user_id: UUID, _: User = Depends(_admin), db: Session = Depends(get_db)):
    _pending(db, user_id).approved = True
    db.commit()
    return {"ok": True}


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: UUID, _: User = Depends(_admin), db: Session = Depends(get_db)):
    delete_waiting(db, _pending(db, user_id))
    db.commit()
