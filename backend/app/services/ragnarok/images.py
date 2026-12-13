"""Pictures made while playing: the house of a gym at its opening and at every extension, the device of every Herzstück
and every product the player puts on a bar.

The image model draws on a plain light-grey background, rembg cuts the picture out, the WebP goes to the
private object storage (R2). The app gets signed links that work in an <img> tag without a login header and
stay valid for a week, so the browser can cache them. A run that failed or got lost (the container
restarted) is retried on a later visit, at most three times. Costs: about 3.5 US cents per picture.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import io
import logging
import os
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.config import settings
from app.models import RagnarokBeast, RagnarokGym, RagnarokHeart, RagnarokProductImage
from app.services import muscles
from app.services.ragnarok import city

log = logging.getLogger(__name__)

MAX_ATTEMPTS = 3
STALE_AFTER = timedelta(minutes=10)
LINK_DAYS = 7
PLOT_REFERENCE = Path(__file__).parent / "assets" / "bauplatz.webp"

STYLE = ("Style: stylised hand-painted 3D art of a premium mobile base-building strategy game: chunky readable shapes, slightly "
         "exaggerated proportions, crisp silhouettes, painterly textures; night-time palette of deep blue-black and cold moonlight with "
         "glowing ember orange and gold highlights.")
CUTOUT = ("Centred, with a wide empty margin on every side so nothing is cut off. Plain flat solid light grey background, no sky, no "
          "scenery, no cast shadow on the background. Square 1:1. Absolutely no text, letters, numbers or logos anywhere.")
HOUSES = {
    "hafen": "a converted timber harbour warehouse with a small loading crane and big wooden doors",
    "altstadt": "a sturdy old stone townhouse with a slate roof, arched windows and a carved wooden door",
    "gelehrte": "a tall half-timbered house with a small tower and many bright windows",
    "markt": "a lively market hall with striped awnings and an open ground floor",
    "krieger": "a fortified longhouse with round shields on the walls and a carved dragon gable",
    "bauern": "a big converted barn with a thatched roof and wide open barn doors",
}
FLAVOUR = {
    "eisenkeller": "Inside, through the big doors, heavy barbells, iron plates and power racks; an iron anvil sign over the door. Dark, raw, strong.",
    "formen": "Inside, through the windows, polished dumbbell racks and cable machines, a bronze statue of a sculpted athlete by the door.",
    "zirkel": "Inside, rows of training machines arranged in a circle, warm calm light, a tidy and friendly look, potted plants at the door.",
    "freiluft": "Beside it an open courtyard with pull-up bars, gymnastic rings and parallel bars made of timber and iron.",
    "allround": "Through doors and windows a bit of everything: barbells, machines and pull-up bars.",
}
EQUIPMENT_WORDS = {"barbell": "barbell", "dumbbell": "dumbbells", "kettlebell": "kettlebells", "cable": "cable machine",
                   "machine": "training machine", "none": "bodyweight station", "other": "training station"}


# ── prompts ──────────────────────────────────────────────────────────────────────

def gym_prompt(district: str, profile_key: str, heart_names: list[str]) -> str:
    devices = ", ".join(heart_names[:5])
    return ("Use the attached picture as the building plot: the very same diamond-shaped plot, same isometric camera angle, same size and "
            f"position in the picture. A proud, finished building now fills the whole plot; the stakes, the string and the timber stack are "
            f"gone. An isometric gym building for a Norse medieval town: {HOUSES[district]}. "
            f"{FLAVOUR[profile_key]} It is known for these exercises: {devices}. A sign with a dumbbell emblem, warm forge light in the "
            f"windows. {STYLE} {CUTOUT}")


EXTENSIONS = {
    2: "a second wing has been added on one side, with its own door and windows",
    3: "a second storey with a wooden balcony and a terrace has been added",
    4: "a tall tower with a lookout and a large hall annex have been added",
    5: "it has become a grand complex: a courtyard, banners on every roof, golden roof ridges and torches at the gate",
}


def extension_prompt(stage: int) -> str:
    return ("Use the attached picture as the template: the very same gym building, same isometric camera angle, same style, lighting and "
            f"colours, same position in the picture. Keep everything that is there and extend it: {EXTENSIONS.get(stage, EXTENSIONS[5])}. "
            f"It now looks bigger and prouder, still clearly the same house. {STYLE} {CUTOUT}")


def heart_prompt(name: str, equipment: str, area_label: str, description: str | None = None) -> str:
    kind = EQUIPMENT_WORDS.get(equipment, "training station")
    what = description or f"the {kind} for the exercise \"{name}\" ({area_label})"
    return (f"A single piece of gym equipment as a game item: {what}. It stands as it would in a "
            "Norse forge gym: dark iron, brass fittings, carved wood and faintly glowing rune engravings. Seen from an isometric camera angle "
            f"from the front, slightly from above, standing alone on a small round stone base. {STYLE} {CUTOUT}")


def product_prompt(description: str) -> str:
    return ("A single food item as a game icon for a gym bar in a Norse-themed strategy game, seen slightly from above, on a small round "
            f"wooden board: {description}. Appetising, clearly recognisable, no packaging text, brand names or logos. The background must "
            f"be a plain, flat, LIGHT grey (#d8d8d8) everywhere around the board, never dark. {STYLE} {CUTOUT}")


# ── generation, cut-out, storage (replaceable in tests) ─────────────────────────

DESCRIBE_PROMPT = ("Describe in one short English sentence (max 30 words) the complete gym equipment station on which this exercise is "
                   "performed, as an illustrator would need it: the machine, bench, rack, bar or frame, with its typical parts. Only the "
                   "equipment, no person. Exercise: \"{name}\", equipment type: {equipment}. Answer only with the sentence.")


FOOD_PROMPT = ("Describe in one short English sentence (max 30 words) how one portion of this food looks, as an illustrator would need "
               "it: the food itself with its colour and texture, in or on a fitting bowl, glass, plate, cup or wrapper. No brand names, no "
               "text on it. Food: \"{name}\"{brand}. Answer only with the sentence.")


async def _sentence(prompt: str, what: str) -> str | None:
    from openai import AsyncOpenAI

    try:
        client = AsyncOpenAI(api_key=settings.openai_api_key, base_url=settings.openai_base_url)
        response = await asyncio.wait_for(client.chat.completions.create(
            model=settings.openai_model, messages=[{"role": "user", "content": prompt}],
            extra_body={"reasoning": {"effort": "low"}},
        ), timeout=20)
        text = " ".join((response.choices[0].message.content or "").split())
        return text[:300] if 10 <= len(text) else None
    except Exception:  # noqa: BLE001 - the name alone still works
        log.exception("Could not describe %s", what)
        return None


async def describe(name: str, equipment: str) -> str | None:
    """The equipment behind an exercise name in English words, so the image model draws a bench for "Bankdrücken"
    and not a barbell on a pillar. A cheap text call; without it the prompt falls back to the name."""
    return await _sentence(DESCRIBE_PROMPT.format(name=name, equipment=equipment), f"the equipment of {name}")


async def describe_food(name: str, brand: str | None) -> str | None:
    """What a tracked food looks like, in English words: "Skyr Natur" becomes a bowl of thick white skyr."""
    return await _sentence(FOOD_PROMPT.format(name=name, brand=f" (brand: {brand})" if brand else ""), f"the food {name}")


async def generate(prompt: str, reference: bytes | None = None) -> bytes:
    from openai import AsyncOpenAI

    client = AsyncOpenAI(api_key=settings.openai_api_key, base_url=settings.openai_base_url)
    content: list[dict] = [{"type": "text", "text": prompt}]
    if reference:
        content.append({"type": "image_url", "image_url": {"url": "data:image/webp;base64," + base64.b64encode(reference).decode()}})
    for attempt in range(2):
        response = await asyncio.wait_for(client.chat.completions.create(
            model=settings.ragnarok_image_model, messages=[{"role": "user", "content": content}],
            extra_body={"modalities": ["image", "text"]},
        ), timeout=120)
        message = response.choices[0].message if response.choices else None
        images = (message.model_extra or {}).get("images") if message is not None else None
        url = (images[0].get("image_url") or {}).get("url") if isinstance(images, list) and images and isinstance(images[0], dict) else None
        if isinstance(url, str) and url.startswith("data:image/"):
            return base64.b64decode(url.split(",", 1)[1])
        log.warning("Image model returned no picture (attempt %s)", attempt + 1)
    raise RuntimeError("no picture")


_session = None
# One cut-out at a time: loading the model twice in parallel breaks, and one run needs a few hundred MB.
_lock = threading.Lock()


def cutout(raw: bytes, max_side: int) -> bytes:
    """Cut the picture out (rembg, isnet), trim it to its content and return a WebP with transparency."""
    global _session
    if not os.environ.get("U2NET_HOME") and Path("/data").is_dir():
        os.environ["U2NET_HOME"] = "/data/rembg"        # the model (170 MB) is downloaded once onto the volume
    from PIL import Image
    from rembg import new_session, remove

    with Image.open(io.BytesIO(raw)) as source:
        image = source.convert("RGB")
    with _lock:
        if _session is None:
            _session = new_session("isnet-general-use")
        cut = remove(image, session=_session, post_process_mask=True)
    box = cut.getchannel("A").point(lambda value: 255 if value > 12 else 0).getbbox()
    if box:
        cut = cut.crop((max(0, box[0] - 8), max(0, box[1] - 8), min(cut.width, box[2] + 8), min(cut.height, box[3] + 8)))
    cut.thumbnail((max_side, max_side))
    out = io.BytesIO()
    cut.save(out, format="WEBP", quality=86, method=6)
    return out.getvalue()


def store(key: str, content: bytes) -> None:
    from app.services.progress_photo_storage import write_progress_photo

    write_progress_photo(key, content)


def load(key: str) -> bytes:
    from app.services.progress_photo_storage import read_progress_photo

    return read_progress_photo(key)


# ── jobs ─────────────────────────────────────────────────────────────────────────

Row = RagnarokGym | RagnarokHeart | RagnarokProductImage | RagnarokBeast
KINDS = {"gym": RagnarokGym, "heart": RagnarokHeart, "product": RagnarokProductImage, "beast": RagnarokBeast}


def request(row: Row, now: datetime) -> None:
    row.image_status = "pending"
    row.image_requested_at = now


def _aware(moment: datetime | None) -> datetime | None:
    return moment if moment is None or moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def stale(rows: list[Row], now: datetime) -> list[Row]:
    """Runs that failed or got lost and may be tried again."""
    out = []
    for row in rows:
        requested = _aware(row.image_requested_at)
        if row.image_attempts >= MAX_ATTEMPTS:
            continue
        if row.image_status == "failed" or (row.image_status == "pending" and requested is not None and now - requested > STALE_AFTER):
            out.append(row)
    return out


def kind_of(row: Row) -> str:
    return next(kind for kind, model in KINDS.items() if isinstance(row, model))


async def run(kind: str, row_id: int) -> None:
    """Make one picture and store it. Opens its own database session: it runs after the response was sent."""
    from app.database import SessionLocal

    db = SessionLocal()
    try:
        row = db.get(KINDS[kind], row_id)
        if row is None or row.image_status == "ready" or row.image_attempts >= MAX_ATTEMPTS:
            return
        row.image_attempts += 1
        row.image_status = "pending"
        row.image_requested_at = datetime.now(timezone.utc)
        db.commit()
        try:
            if kind == "gym":
                hearts = db.query(RagnarokHeart).filter(RagnarokHeart.gym_id == row.id).order_by(RagnarokHeart.id).all()
                if (row.extension or 1) > 1 and row.image_key:
                    previous = await asyncio.to_thread(load, row.image_key)
                    raw = await generate(extension_prompt(row.extension), previous)
                else:
                    prompt = gym_prompt(row.district, row.profile or "allround", [heart.name for heart in hearts])
                    raw = await generate(prompt, PLOT_REFERENCE.read_bytes())
                picture = await asyncio.to_thread(cutout, raw, 900)
            elif kind == "beast":
                from app.services.ragnarok import beasts

                if not row.name:
                    await beasts.fill(db, row)
                raw = await generate(beasts.picture_prompt(row))
                picture = await asyncio.to_thread(cutout, raw, 900)
            elif kind == "product":
                description = await describe_food(row.name, row.brand) or f'a portion of "{row.name}"'
                raw = await generate(product_prompt(description))
                picture = await asyncio.to_thread(cutout, raw, 400)
            else:
                info = _heart_facts(db, row)
                description = await describe(row.name, info["equipment"])
                raw = await generate(heart_prompt(row.name, info["equipment"], info["area"], description))
                picture = await asyncio.to_thread(cutout, raw, 520)
            # A new name for every version: the links are cached for a week.
            version = f"e{row.extension or 1}-" if kind == "gym" else ""
            owner = getattr(row, "user_id", None) or "welt"
            key = f"ragnarok/{owner}/{kind}-{row.id}-{version}{row.image_attempts}.webp"
            await asyncio.to_thread(store, key, picture)
            row.image_key = key
            row.image_status = "ready"
        except Exception:  # noqa: BLE001 - a failed picture is retried on a later visit
            log.exception("Ragnarök picture %s %s failed", kind, row_id)
            row.image_status = "failed"
        db.commit()
    finally:
        db.close()


def _heart_facts(db, heart: RagnarokHeart) -> dict:
    """Equipment and area of the exercise behind a Herzstück, from its latest session."""
    from app.models import ForgeExercise, ForgeSessionExercise, ForgeWorkoutSession

    query = (db.query(ForgeSessionExercise).join(ForgeWorkoutSession, ForgeSessionExercise.session_id == ForgeWorkoutSession.id)
             .filter(ForgeWorkoutSession.user_id == heart.user_id))
    if heart.exercise_key.startswith("name:"):
        query = query.filter(ForgeSessionExercise.name == heart.name)
    else:
        query = query.filter(ForgeSessionExercise.source_exercise_id == uuid.UUID(heart.exercise_key))
    row = query.order_by(ForgeWorkoutSession.started_at.desc()).first()
    if row is None and not heart.exercise_key.startswith("name:"):
        row = db.get(ForgeExercise, uuid.UUID(heart.exercise_key))
    equipment = getattr(row, "equipment", None) or "other"
    primary = getattr(row, "primary_muscle_group", None) or ""
    return {"equipment": equipment, "area": city.area_of(muscles.canonical(primary, fallback=""))[1]}


# ── signed links ─────────────────────────────────────────────────────────────────

def _signature(key: str, expires: int) -> str:
    return hmac.new(settings.jwt_secret_key.encode(), f"ragnarok:{key}:{expires}".encode(), hashlib.sha256).hexdigest()[:32]


def link(key: str | None, now: float | None = None) -> str | None:
    """A signed path for an <img> tag. The expiry is rounded to whole days, so the link stays the same for a day."""
    if not key:
        return None
    day = 86400
    expires = (int((now or time.time()) // day) + LINK_DAYS) * day
    token = base64.urlsafe_b64encode(key.encode()).decode().rstrip("=")
    return f"/api/ragnarok/media/{token}.{expires}.{_signature(key, expires)}"


def resolve(token: str, now: float | None = None) -> str | None:
    """The storage key of a signed link, or None when it is forged or expired."""
    try:
        encoded, expires_text, signature = token.split(".")
        key = base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4)).decode()
        expires = int(expires_text)
    except (ValueError, UnicodeDecodeError):
        return None
    if expires < (now or time.time()) or not hmac.compare_digest(signature, _signature(key, expires)):
        return None
    if not key.startswith("ragnarok/"):
        return None
    return key
