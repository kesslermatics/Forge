"""Dictated meals: what goes to the speech model, what comes back, and what the user reads when it fails.

    cd backend && venv/bin/python tests/test_transcription.py
"""
from __future__ import annotations

import base64
import json
import os
import sys

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import httpx  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.dependencies import get_current_user  # noqa: E402
from app.routes import nutrition_tracking  # noqa: E402
from app.services import transcription  # noqa: E402

WEBM = b"\x1a\x45\xdf\xa3" + b"\0" * 400
MP4 = b"\0\0\0\x20ftypisom" + b"\0" * 400


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def post(data: bytes, answer=lambda request: httpx.Response(200, json={"text": " 50 Gramm\nHaferflocken "}), signed_in=True):
    """Send a recording through the real route; ``answer`` plays the speech model."""
    sent = []

    def handle(request):
        sent.append(json.loads(request.content))
        return answer(request)

    app = FastAPI()
    app.include_router(nutrition_tracking.router)
    if signed_in:
        app.dependency_overrides[get_current_user] = lambda: object()
    original = httpx.AsyncClient

    class Client(original):
        def __init__(self, **options):
            super().__init__(**options, transport=httpx.MockTransport(handle))

    transcription.httpx.AsyncClient = Client
    try:
        response = TestClient(app).post("/api/nutrition/transcribe", files={"audio": ("diktat", data, "application/octet-stream")})
    finally:
        transcription.httpx.AsyncClient = original
    return response, sent


def test_recordings_of_both_phones():
    for data, kind in ((WEBM, "webm"), (MP4, "m4a")):
        response, sent = post(data)
        check(response.status_code == 200 and response.json() == {"text": "50 Gramm Haferflocken"}, response.text)
        check(sent[0]["input_audio"] == {"data": base64.b64encode(data).decode(), "format": kind} and sent[0]["language"] == "de", sent)


def test_nothing_useful_is_not_sent():
    for data, status in ((b"", 422), (WEBM[:50], 422), (b"x" * 500, 415), (WEBM + b"\0" * transcription.MAX_AUDIO_BYTES, 413)):
        response, sent = post(data)
        check(response.status_code == status and not sent, (status, response.status_code, len(sent)))


def test_failures_are_readable():
    def offline(request):
        raise httpx.ConnectError("no route")
    for answer in (lambda request: httpx.Response(500, text="secret detail"), lambda request: httpx.Response(200, json={}),
                   lambda request: httpx.Response(200, json=[]), lambda request: httpx.Response(200, text="<html>"), offline):
        response, _ = post(WEBM, answer)
        check(response.status_code == 502 and response.json()["detail"].startswith("Das konnte ich gerade nicht umwandeln"), response.text)


def test_silence_is_an_empty_text():
    response, _ = post(WEBM, lambda request: httpx.Response(200, json={"text": ""}))
    check(response.status_code == 200 and response.json() == {"text": ""}, response.text)


def test_only_for_signed_in_users():
    response, sent = post(WEBM, signed_in=False)
    check(response.status_code in (401, 403) and not sent, response.status_code)


if __name__ == "__main__":
    failures = 0
    for name, fn in [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]:
        try:
            fn()
            print(f"ok    {name}")
        except Exception as error:  # noqa: BLE001
            import traceback
            traceback.print_exc()
            failures += 1
            print(f"FAIL  {name}: {error!r}")
    sys.exit(1 if failures else 0)
