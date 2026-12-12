"""Heid, the völva of the Schmiedestadt: her poses, her lines, and the LLM that writes her trial announcements.

The numbers of a trial always come from Python and stand on the Runenstein; Heid speaks without them. A text
with a digit in it is thrown away, and without the LLM she still speaks: every template has its own line.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re

from app.config import settings
from app.models import RagnarokTrial
from app.services.ai_service import _clean_json, _openai_client
from app.services.ragnarok import rules
from app.services.ragnarok.engine import MUSCLE_LABELS

log = logging.getLogger(__name__)

POSES = ("gruesst", "zeigt", "prophezeit", "jubelt", "mahnt", "gruebelt", "liest", "verneigt", "lacht", "wartet")
LLM_TIMEOUT_S = 12
REASONING_EFFORT = "low"
MAX_CHARS = 300

ANNOUNCE = {
    "saetze_gruppe": "Die Runen zeigen mir eine Lücke in deiner Rüstung: {group}. Schließ sie, ehe der Stein dich weiterlässt.",
    "trainingstage": "Ich sehe viele Wege zur Schmiede in den nächsten Tagen. Geh sie, Schmied. Nur wer oft am Amboss steht, steigt auf.",
    "trainingstage_hart": "Ein neuer Titel verlangt Beständigkeit. Steh Tag um Tag am Amboss, dann neigen sich die Runen vor dir.",
    "bestwert": "Der Stein verlangt einen neuen Bestwert: {exercise}. Heb, was du nie gehoben hast, und die Runen glühen.",
    "zielsatz": "Ein einziger Satz ist in den Stein geritzt, bei {exercise}. Bring ihn zu Ende, und die Schmiede wächst.",
    "protein_tage": "Muskeln wachsen nicht aus Rauch. Nähre dich, wie der Stein es verlangt, Tag für Tag.",
    "band_tage": "Maß halten ist die Kunst der Weisen. Bleib in deinem Band, und der Stein gibt nach.",
    "tracken_tage": "Was du nicht festhältst, sehen auch die Nornen nicht. Schreib deine Tage auf, vollständig.",
    "wiegen_tage": "Die Waage lügt nicht, wenn man sie oft genug fragt. Frag sie.",
    "protein_serie": "Eine Kette ohne Lücke verlangt der neue Titel, Glied um Glied beim Protein. Reißt sie, knüpfst du neu.",
    "band_serie": "Eine Kette ohne Lücke verlangt der neue Titel: Tag um Tag im Band. Reißt sie, knüpfst du neu.",
    "waage_serie": "Tag um Tag auf die Waage, ohne einen auszulassen. So prüft der neue Titel deine Treue.",
    "alle_gruppen": "Ein ganzer Krieger hat keinen vergessenen Muskel. Jede Gruppe soll in diesen Tagen den Hammer spüren.",
    "bestwerte_mehrere": "Nicht ein Bestwert soll fallen, sondern mehrere. Die Götter schauen zu, Schmied.",
}
RETRY = "Nichts ist verloren. Beim letzten Mal fehlte {missing}. Der Stein gibt dir eine neue Gelegenheit."
WAITING = (
    "Sammle Taten, Schmied. Wenn die Glut reicht, ritze ich dir die nächste Prüfung in den Stein.",
    "Jeder Satz, jede Mahlzeit, jeder Blick auf die Waage nährt die Glut. Der Stein wartet geduldig.",
    "Ich lese die Runen noch. Arbeite weiter, bald sprechen sie.",
)
PASSED = (
    "Der Stein hat sich geneigt. Deine Schmiede wächst, und mit ihr dein Name.",
    "So spricht, wer Taten sprechen lässt. Steig auf, Schmied.",
)
PENDING_RETRY = "Ruh dich aus. Bald ritze ich die Nachprüfung in den Stein."
WELCOME = ("Willkommen in der Schmiedestadt. Ich bin Heid, ich lese die Runen. Jede Tat von heute an nährt die Glut deiner "
           "Schmiede: Sätze, Bestwerte, Essen, die Waage.")

SYSTEM_PROMPT = """Du bist Heid, eine Völva (nordische Seherin) im Aufbauspiel Ragnarök der Fitness-App Forge. Der Spieler baut eine Schmiede aus, und für jeden Aufstieg ritzt du eine Prüfung in einen Runenstein. Du kündigst die Prüfung an, die du bekommst.
Regeln:
- Deutsch, du-Form, 2 bis 3 kurze Sätze, höchstens 260 Zeichen. Mystisch und warm, ein wenig rau, nie kitschig, keine Emojis.
- Keine Zahlen und keine Ziffern: Die genauen Zahlen stehen schon auf dem Runenstein. Sag „ein paar Tage“, „mehrere“ usw.
- Nenne die Tat in Worten (z. B. die Übung oder die Muskelgruppe), damit klar ist, worum es geht. Erfinde nichts über den Spieler.
- title_trial true: Es geht um einen neuen Titel, ein großer Schritt; sag den Titel.
- attempt > 1: Es ist eine Nachprüfung. Sag ohne Vorwurf, was beim letzten Mal fehlte (missing, in Worten), und dass nichts verloren ist.
Antworte nur mit JSON: {"text": "..."}"""


def _pick(options: tuple[str, ...], seed: str) -> str:
    return options[int(hashlib.sha256(seed.encode()).hexdigest()[:6], 16) % len(options)]


def _without_numbers(text: str) -> str:
    return re.sub(r"\s*\d[\d.,]*\s*", " ", text).strip()


def fallback(trial: RagnarokTrial) -> str:
    params = trial.params or {}
    line = ANNOUNCE.get(trial.template, "Der Stein verlangt eine Tat von dir.").format(
        group=MUSCLE_LABELS.get(params.get("group", ""), "ein Muskel"), exercise=params.get("exercise", "deiner Übung"))
    if trial.title_trial and trial.attempt == 1:
        line = f"Der Titel {rules.stage_title(trial.stage)} ruft. {line}"
    if trial.attempt > 1:
        missing = _without_numbers((trial.params or {}).get("missing_before") or "") or "nur wenig"
        line = f"{RETRY.format(missing=missing)} {line}"
    return line


def announce_pose(trial: RagnarokTrial) -> str:
    if trial.attempt > 1:
        return "mahnt"
    return "prophezeit" if trial.title_trial else "zeigt"


def _context(trial: RagnarokTrial, first_name: str | None, previous_missing: str | None) -> dict:
    params = trial.params or {}
    return {
        "task": trial.task,
        "area": trial.area,
        "exercise": params.get("exercise"),
        "muscle_group": MUSCLE_LABELS.get(params.get("group", "")) if params.get("group") else None,
        "title_trial": bool(trial.title_trial),
        "reaching_stage": rules.stage_name(trial.stage),
        "new_title": rules.stage_title(trial.stage) if trial.title_trial else None,
        "attempt": trial.attempt,
        "missing": _without_numbers(previous_missing or "") or None,
        "player": first_name or None,
    }


def valid(text: object) -> str | None:
    if not isinstance(text, str):
        return None
    text = " ".join(text.split())
    if not text or len(text) > MAX_CHARS or re.search(r"\d", text):
        return None
    return text


async def write_announcement(trial: RagnarokTrial, first_name: str | None, previous_missing: str | None) -> str | None:
    """Heid's announcement from the LLM, or ``None`` when it fails or breaks a rule."""
    try:
        client = _openai_client()
        response = await asyncio.wait_for(client.chat.completions.create(
            model=settings.openai_model,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": json.dumps(_context(trial, first_name, previous_missing), ensure_ascii=False)},
            ],
            response_format={"type": "json_object"},
            extra_body={"reasoning": {"effort": REASONING_EFFORT}},
        ), timeout=LLM_TIMEOUT_S)
        written = json.loads(_clean_json(response.choices[0].message.content or ""))
        return valid(written.get("text")) if isinstance(written, dict) else None
    except Exception:  # noqa: BLE001 - Heid still speaks with her own line
        log.exception("Heid's announcement could not be written")
        return None


def waiting_line(seed: str) -> str:
    return _pick(WAITING, seed)


def passed_line(seed: str) -> str:
    return _pick(PASSED, seed)
