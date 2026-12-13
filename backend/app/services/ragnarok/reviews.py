"""Guest reviews (Phase 3): now and then a resident of the neighbourhood visits a gym and leaves a review.

Python picks the guest (from the neighbourhood's residents, weighted by how much each kind likes the gym), the
name and the stars (from the appeal for that kind and the care of the devices) and the facts: the Herzstücke with
their levels and care, the equipment, what this guest would miss, the bar. The LLM only writes a short, funny text
in the guest's voice; a text with the wrong length is replaced by a line of Python's own.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.config import settings
from app.models import RagnarokGym, RagnarokReview
from app.services.ragnarok import economy

log = logging.getLogger(__name__)

EVERY = timedelta(hours=10)         # at most one new review per gym in this time
KEEP = 30
REPUTATION_REVIEWS = 8
LLM_TIMEOUT_S = 20
MAX_CHARS = 260

NAMES = {
    "arbeiter": ["Bjarne", "Torvald", "Hilde", "Gunnar", "Ragna", "Ulf", "Solveig", "Arne"],
    "aeltere": ["Alte Sigrun", "Opa Halvar", "Tante Gudrun", "Meister Eirik", "Oma Thora", "Vater Sten"],
    "studenten": ["Liv", "Finn", "Ylva", "Leif", "Astrid", "Njal", "Freya", "Ivar"],
    "haendler": ["Händlerin Ingrid", "Krämer Olaf", "Kauffrau Runa", "Pelzhändler Knut", "Tuchhändlerin Asa"],
    "krieger": ["Schildmaid Brynja", "Hjalmar der Breite", "Sigurd", "Kriegerin Gyda", "Orm", "Kettil Eisenfaust"],
}
KIND_VOICE = {
    "arbeiter": "ein Hafenarbeiter oder Handwerker, bodenständig, will schwer heben und nicht lange reden",
    "aeltere": "ein älterer Mensch aus der Altstadt, freundlich und etwas umständlich, liebt Maschinen, Ruhe und Ordnung",
    "studenten": "ein junger Student, locker, eitel, will gut aussehen und schnell fertig werden",
    "haendler": "ein Händler vom Markt, rechnet alles nach, mag Abwechslung und ein gutes Gespräch",
    "krieger": "ein Krieger, stolz und laut, will Kraft, Kampf und Respekt",
}
SYSTEM_PROMPT = """Du schreibst Bewertungen von Gästen eines Gyms in Ragnarök, dem nordischen Aufbauspiel der Fitness-App Forge (wie eine kurze Online-Bewertung).
Regeln:
- Deutsch, aus Sicht des Gastes (er wird dir beschrieben), 1 bis 2 Sätze, höchstens 220 Zeichen. Witzig, mit Charakter, nie gemein.
- Die Sterne stehen fest. Der Ton passt dazu: 5 begeistert, 3 gemischt, 1 enttäuscht.
- Beziehe dich auf genau eine oder zwei konkrete Sachen aus den Fakten: ein Gerät (staubige Geräte darfst du bemängeln, hohe Stufen loben), die Ausstattung, etwas, das dem Gast fehlt (wishes), oder die Theke.
- Erfinde keine Geräte und keine Ausstattung, die nicht in den Fakten stehen. Keine Emojis, keine Hashtags.
Antworte nur mit JSON: {"text": "..."}"""


def due(gym: RagnarokGym, latest: RagnarokReview | None, now: datetime) -> bool:
    if gym.opened_at is None:
        return False
    since = latest.created_at if latest else gym.opened_at
    since = since if since.tzinfo else since.replace(tzinfo=timezone.utc)
    return now - since >= EVERY


def pick_guest(mix: dict[str, float], profile: str | None, items: list[str], seed: str) -> tuple[str, str]:
    """A resident who comes: the more a kind likes the gym, the likelier it comes."""
    rng = random.Random(seed)
    weights = {kind: share * max(0.05, economy.appeal(kind, profile, items)) for kind, share in mix.items()}
    pick = rng.random() * sum(weights.values())
    kind = next(iter(mix))
    for candidate, weight in weights.items():
        kind = candidate
        pick -= weight
        if pick <= 0:
            break
    return kind, rng.choice(NAMES[kind])


def facts(gym_view: dict, kind: str, items: list[str], bar_names: list[str]) -> dict:
    return {
        "gym": gym_view["name"],
        "neighbourhood": gym_view["district_name"],
        "devices": [{"name": h["name"], "level": h["level"], "care": h["care"]["state"]} for h in gym_view["hearts"]],
        "equipment": [economy.CATALOGUE[i].name for i in items if i in economy.CATALOGUE],
        "wishes": economy.wishes(kind, items),
        "bar": bar_names,
        "guest": KIND_VOICE[kind],
    }


def fallback(kind: str, stars: int, fact: dict) -> str:
    wish = fact["wishes"][0] if fact["wishes"] else None
    device = next((d for d in fact["devices"] if d["care"] != "staubig"), None)
    if stars >= 4:
        return f"Starkes Haus! {device['name']} ist genau mein Ding." if device else "Starkes Haus, ich komme wieder."
    if stars == 3:
        return f"Ganz ordentlich. {wish} würde mich öfter herlocken." if wish else "Ganz ordentlich, aber da geht noch was."
    dusty = next((d for d in fact["devices"] if d["care"] == "staubig"), None)
    if dusty:
        return f"{dusty['name']} ist verstaubt. Hier trainiert ja keiner mehr."
    return f"Nicht meins. Ohne {wish} komm ich nicht wieder." if wish else "Nicht meins, leider."


def valid(text: object) -> str | None:
    if not isinstance(text, str):
        return None
    text = " ".join(text.split())
    return text if 10 <= len(text) <= MAX_CHARS else None


async def write(fact: dict, guest: str, stars: int) -> str | None:
    try:
        from app.services.ai_service import _clean_json, _openai_client

        client = _openai_client()
        response = await asyncio.wait_for(client.chat.completions.create(
            model=settings.openai_model,
            messages=[{"role": "system", "content": SYSTEM_PROMPT},
                      {"role": "user", "content": json.dumps({"guest_name": guest, "stars": stars, "facts": fact}, ensure_ascii=False)}],
            response_format={"type": "json_object"}, extra_body={"reasoning": {"effort": "low"}},
        ), timeout=LLM_TIMEOUT_S)
        written = json.loads(_clean_json(response.choices[0].message.content or ""))
        return valid(written.get("text")) if isinstance(written, dict) else None
    except Exception:  # noqa: BLE001 - Python's own line stands in
        log.exception("Ragnarök review could not be written")
        return None


def plan(db: Session, gym: RagnarokGym, gym_view: dict, mix: dict[str, float], items: list[str], bar_names: list[str],
         now: datetime) -> dict:
    """Guest, stars and facts for the next review of a gym (pure but for reading nothing; the job writes it)."""
    seed = hashlib.sha256(f"{gym.id}:{now.isoformat()[:13]}".encode()).hexdigest()
    profile = gym_view["profile"]
    kind, guest = pick_guest(mix, profile, items, seed)
    care = economy.care_factor([h["care"]["state"] for h in gym_view["hearts"]])
    stars = economy.stars_for(economy.appeal(kind, profile, items), care)
    return {"gym_id": gym.id, "kind": kind, "guest": guest, "stars": stars, "facts": facts(gym_view, kind, items, bar_names),
            "at": now.isoformat()}


async def run(user_id, planned: dict) -> None:
    """Write and keep one review. Opens its own session: it runs after the response was sent."""
    from app.database import SessionLocal

    text = await write(planned["facts"], planned["guest"], planned["stars"])
    db = SessionLocal()
    try:
        latest = (db.query(RagnarokReview).filter(RagnarokReview.gym_id == planned["gym_id"])
                  .order_by(RagnarokReview.created_at.desc()).first())
        gym = db.get(RagnarokGym, planned["gym_id"])
        at = datetime.fromisoformat(planned["at"]) if planned.get("at") else datetime.now(timezone.utc)
        if gym is None or not due(gym, latest, at):
            return                                   # another request was quicker
        db.add(RagnarokReview(user_id=user_id, gym_id=gym.id, guest=planned["guest"], kind=planned["kind"], stars=planned["stars"],
                              text=text or fallback(planned["kind"], planned["stars"], planned["facts"]),
                              model=settings.openai_model if text else None, created_at=at))
        old = (db.query(RagnarokReview).filter(RagnarokReview.gym_id == gym.id).order_by(RagnarokReview.created_at.desc())
               .offset(KEEP).all())
        for row in old:
            db.delete(row)
        db.commit()
    finally:
        db.close()


def reputation(reviews: list[RagnarokReview]) -> float | None:
    recent = reviews[:REPUTATION_REVIEWS]
    return round(sum(r.stars for r in recent) / len(recent), 1) if recent else None


__all__ = ["due", "plan", "run", "reputation", "fallback"]
