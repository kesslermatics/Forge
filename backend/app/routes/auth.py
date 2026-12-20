"""
Authentication routes for user registration and login.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User
from app.schemas import UserCreate, UserLogin, UserResponse, Token, MessageResponse
from app.config import settings
from app.dependencies import WAITING
from app.security import hash_password, verify_password, create_access_token

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
async def register(user_data: UserCreate, db: Session = Depends(get_db)):
    """
    Register a new user.

    - **username**: Unique username (3-50 characters)
    - **password**: Password (minimum 8 characters)
    """
    # Check if username already exists
    existing_user = db.query(User).filter(User.username == user_data.username).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Diesen Benutzernamen gibt es schon."
        )

    # Create new user with hashed password
    hashed_pwd = hash_password(user_data.password)
    admins = {name.strip().casefold() for name in (settings.admin_users or "").split(",") if name.strip()}
    new_user = User(
        username=user_data.username,
        hashed_password=hashed_pwd,
        approved=user_data.username.casefold() in admins,     # everyone else waits for an admin
    )

    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    if not new_user.approved:
        return MessageResponse(message="Konto angelegt. Es wird freigeschaltet, bevor du dich einloggen kannst.")
    return MessageResponse(message="User registered successfully")


@router.post("/login", response_model=Token)
async def login(user_data: UserLogin, db: Session = Depends(get_db)):
    """
    Authenticate user and return JWT token.

    - **username**: User's username
    - **password**: User's password
    """
    # Find user by username
    user = db.query(User).filter(User.username == user_data.username).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Benutzername oder Passwort stimmt nicht.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Verify password
    if not verify_password(user_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Benutzername oder Passwort stimmt nicht.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.approved:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=WAITING)
    # Create access token
    access_token = create_access_token(data={"sub": str(user.id)})

    return Token(access_token=access_token, token_type="bearer")
