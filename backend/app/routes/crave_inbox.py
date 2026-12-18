"""Recipes from Crave (14.12.2026): Crave's backend drops a recipe into the inbox of the Forge account with the same
e-mail, Forge offers it in a banner, and the meal page turns it into the list to check (text tracking).

Accounts match by e-mail: the Forge username, or ``users.crave_email`` when the username is something else. Both apps
approve new accounts by hand, so nobody can claim someone else's e-mail unnoticed. The shared secret lets Crave put
recipes into an inbox, have a recipe's nutrition calculated (16.12.2026, recipe_nutrition) and, since 18.12.2026, read
what is still open of today's targets (for suggestions that fit them). It reads nothing else of an account.
"""
from __future__ import annotations

import hmac
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models import NutritionInbox, NutritionMealSlot, User
from app.services import nutrition_native, recipe_nutrition

router = APIRouter(tags=["Crave"])

MAX_WAITING = 10


class CraveIngredient(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    amount: float | None = Field(default=None, ge=0, le=100000)
    unit: str = Field(default="", max_length=30)


class CraveAccount(BaseModel):
    email: str = Field(min_length=3, max_length=320)


class CraveRecipe(CraveAccount):
    title: str = Field(min_length=1, max_length=200)
    servings: float = Field(gt=0, le=100)
    portions: float = Field(gt=0, le=100)
    ingredients: list[CraveIngredient] = Field(min_length=1, max_length=60)
    image: str | None = Field(default=None, max_length=200_000, pattern=r"^data:image/(jpeg|png|webp);base64,")


class CraveNutrition(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    ingredients: list[CraveIngredient] = Field(min_length=1, max_length=60)
    steps: list[str] = Field(default_factory=list, max_length=100)


def _from_crave(x_crave_secret: str | None = Header(default=None)) -> None:
    expected = settings.crave_shared_secret
    if not expected:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Die Verbindung zu Crave ist nicht eingerichtet.")
    if not x_crave_secret or not hmac.compare_digest(x_crave_secret.encode(), expected.encode()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Falsches Geheimnis.")


def normalized_email(value: str | None) -> str:
    return (value or "").strip().lower()


def forge_user_for(db: Session, email: str) -> User | None:
    """The approved Forge account of this Crave e-mail: an explicit link first, then a username that is the e-mail."""
    email = normalized_email(email)
    if not email:
        return None
    approved = db.query(User).filter(User.approved.is_(True))
    return (approved.filter(func.lower(User.crave_email) == email).first()
            or approved.filter(func.lower(User.username) == email).first())


def _serialize(item: NutritionInbox) -> dict:
    return {
        "id": str(item.id), "source": item.source, "title": item.title, "servings": item.servings,
        "portions": item.portions, "ingredients": item.ingredients or [], "image": item.image,
        "created_at": item.created_at.isoformat() if item.created_at else None,
    }


@router.post("/api/integrations/crave/account", dependencies=[Depends(_from_crave)])
def crave_account(data: CraveAccount, db: Session = Depends(get_db)):
    """Whether Crave may offer "An Forge senden" to this e-mail."""
    return {"exists": forge_user_for(db, data.email) is not None}


@router.post("/api/integrations/crave/inbox", status_code=status.HTTP_201_CREATED, dependencies=[Depends(_from_crave)])
def crave_inbox(data: CraveRecipe, db: Session = Depends(get_db)):
    user = forge_user_for(db, data.email)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kein Forge-Konto mit dieser E-Mail.")
    item = NutritionInbox(
        user_id=user.id, source="crave", title=" ".join(data.title.split()), servings=data.servings, portions=data.portions,
        ingredients=[{"name": " ".join(ingredient.name.split()), "amount": ingredient.amount, "unit": ingredient.unit.strip()}
                     for ingredient in data.ingredients],
        image=data.image,
    )
    db.add(item)
    db.flush()
    item_id = item.id
    # A forgotten inbox does not grow forever: the new recipe and the newest before it wait.
    stale = db.query(NutritionInbox.id).filter(NutritionInbox.user_id == user.id, NutritionInbox.id != item_id).order_by(
        NutritionInbox.created_at.desc()).offset(MAX_WAITING - 1).all()
    if stale:
        db.query(NutritionInbox).filter(NutritionInbox.id.in_([row.id for row in stale])).delete(synchronize_session=False)
    db.commit()
    return {"id": str(item_id)}


@router.post("/api/integrations/crave/remaining", dependencies=[Depends(_from_crave)])
def crave_remaining(data: CraveAccount, db: Session = Depends(get_db)):
    """What is still open of today's targets (Europe/Berlin), and which meals are tracked already: Crave suggests a dish
    that fits. Negative numbers mean the target is already passed. ``goals`` is null while no targets are set."""
    user = forge_user_for(db, data.email)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kein Forge-Konto mit dieser E-Mail.")
    today = nutrition_native.berlin_today()
    summary = nutrition_native.day_summary(db, user, today)
    keys = (("kcal", "calories"), ("protein", "protein"), ("carbs", "carbs"), ("fat", "fat"))
    goal, totals = summary["goals"], summary["totals"]
    eaten = {key: round(totals[source]) for key, source in keys}
    slots = db.query(NutritionMealSlot.name).filter(NutritionMealSlot.user_id == user.id).order_by(
        NutritionMealSlot.position, NutritionMealSlot.created_at).all()
    result = {
        "date": today.isoformat(),
        "time": datetime.now(nutrition_native.BERLIN).strftime("%H:%M"),
        "eaten": eaten,
        "meals": [{"name": slot.name, "tracked": slot.name in summary["meals"]} for slot in slots],
        "goals": None, "remaining": None,
    }
    if goal and goal["calories"] > 0:
        result["goals"] = {key: round(goal[source]) for key, source in keys}
        result["remaining"] = {key: result["goals"][key] - eaten[key] for key, _ in keys}
    return result


@router.post("/api/integrations/crave/nutrition", dependencies=[Depends(_from_crave)])
async def crave_nutrition(data: CraveNutrition):
    """Energy and nutrients of a whole recipe, ingredient by ingredient. For no account; nothing is stored."""
    try:
        return await recipe_nutrition.calculate(data.title, [item.model_dump() for item in data.ingredients], data.steps)
    except recipe_nutrition.RecipeNutritionError as error:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(error)) from None


@router.get("/api/nutrition/inbox")
def list_inbox(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = db.query(NutritionInbox).filter(NutritionInbox.user_id == current_user.id).order_by(
        NutritionInbox.created_at.desc()).all()
    return {"items": [_serialize(item) for item in items]}


@router.delete("/api/nutrition/inbox/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_inbox(item_id: UUID, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Used (in the list) or dismissed; gone either way."""
    db.query(NutritionInbox).filter(NutritionInbox.id == item_id, NutritionInbox.user_id == current_user.id).delete()
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
