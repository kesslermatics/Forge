"""Speech to text for dictated meals (OpenRouter, /audio/transcriptions). Recordings are only passed on, never stored.

Browsers record webm/opus (Chrome) or mp4/aac (iPhone); both are accepted as they are, so nothing is converted here.
"""
from __future__ import annotations

import base64
import logging

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

MAX_AUDIO_BYTES = 6 * 1024 * 1024  # a minute at the app's 32 kbit/s is 0.25 MB
MIN_AUDIO_BYTES = 200              # a container without any sound in it


class TranscriptionError(RuntimeError):
    pass


def audio_format(data: bytes) -> str | None:
    """The recording's format by its first bytes; what the browser calls it is not reliable."""
    if data[:4] == b"\x1a\x45\xdf\xa3":
        return "webm"
    if data[:4] == b"OggS":
        return "ogg"
    if data[4:8] == b"ftyp":
        return "m4a"
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "wav"
    return None


async def transcribe(data: bytes) -> str:
    """The spoken German text, empty when nothing was said."""
    kind = audio_format(data)
    if kind is None:
        raise TranscriptionError("unknown audio format")
    try:
        async with httpx.AsyncClient(timeout=40.0) as client:
            response = await client.post(
                settings.openai_base_url.rstrip("/") + "/audio/transcriptions",
                headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                json={"model": settings.transcribe_model, "language": "de",
                      "input_audio": {"data": base64.b64encode(data).decode("ascii"), "format": kind}},
            )
        if response.status_code != 200:
            raise TranscriptionError(f"HTTP {response.status_code}: {response.text[:300]}")
        text = response.json().get("text")
    except (httpx.HTTPError, ValueError, AttributeError) as exc:
        raise TranscriptionError(str(exc) or type(exc).__name__) from exc
    if not isinstance(text, str):
        raise TranscriptionError("answer without text")
    return " ".join(text.split())
