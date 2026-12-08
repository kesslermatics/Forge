"""The Zunftmeister's only door to the LLM: one JSON call with validation and retries.

Every call records model and prompt version, so each court line can say who judged it and with
which rules. A model change only takes effect for courts that have not been judged yet.
"""
from __future__ import annotations

import json
import logging
import time
from typing import Any, Callable

from app.config import settings

log = logging.getLogger(__name__)

PROMPT_VERSION = "zm-1"


class JudgeUnavailable(RuntimeError):
    """No API key or the model did not return a usable answer."""


def model_name() -> str:
    return settings.feuerprobe_model or settings.recap_model or settings.openai_model


async def ask_json(system: str, payload: dict, *, validate: Callable[[dict], dict], attempts: int = 3,
                   temperature: float = 0.2, max_tokens: int = 6000) -> tuple[dict, dict]:
    """Ask once (with up to ``attempts`` repairs); ``validate`` returns the cleaned answer or raises ValueError.

    Returns (answer, run) where ``run`` = model, prompt version, duration and attempt count.
    """
    if not settings.openai_api_key:
        raise JudgeUnavailable("Kein OpenRouter-Schlüssel konfiguriert.")
    from app.services.ai_service import _clean_json, _openai_client

    model = model_name()
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), default=str)
    last_error: Exception | None = None
    started = time.monotonic()
    for attempt in range(attempts):
        messages = [{"role": "system", "content": system}, {"role": "user", "content": body}]
        if last_error is not None:
            messages.append({"role": "user", "content": f"Die letzte Antwort war ungültig: {last_error}. Gib das korrigierte JSON zurück."})
        try:
            response = await _openai_client().chat.completions.create(
                model=model, messages=messages, max_tokens=max_tokens, temperature=temperature,
                response_format={"type": "json_object"},
            )
            parsed = json.loads(_clean_json(response.choices[0].message.content or ""))
            if not isinstance(parsed, dict):
                raise ValueError("Erwartet wird ein JSON-Objekt.")
            answer = validate(parsed)
            run = {"model": model, "prompt_version": PROMPT_VERSION, "seconds": round(time.monotonic() - started, 1),
                   "attempts": attempt + 1}
            return answer, run
        except (ValueError, KeyError, TypeError) as error:
            last_error = error
            log.warning("Feuerprobe judge attempt %s rejected: %s", attempt + 1, error)
        except Exception as error:  # noqa: BLE001 - network/API errors: retry, then give up
            last_error = error
            log.warning("Feuerprobe judge attempt %s failed: %s", attempt + 1, error)
    raise JudgeUnavailable(str(last_error) if last_error else "keine Antwort")


__all__ = ["ask_json", "model_name", "PROMPT_VERSION", "JudgeUnavailable"]


def clean_text(value: Any, limit: int) -> str:
    text = " ".join(str(value or "").split())
    return text[:limit]
