"""The session preparation outlives a dropped stream: a phone that leaves the tab loses the connection, the
preparation goes on and a reconnecting client gets the steps so far replayed and then the finished session.

    cd backend && venv/bin/python -m pytest tests/test_start_coaching_resume.py
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
from datetime import datetime, timezone

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine, event  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.database import Base  # noqa: E402
from app.models import ForgeWorkoutSession, User  # noqa: E402
from app.routes import forge as route  # noqa: E402


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def _events(body: str) -> list[dict]:
    return [json.loads(line[6:]) for line in body.splitlines() if line.startswith("data: ")]


def test_preparation_survives_a_dropped_stream():
    folder = tempfile.mkdtemp(prefix="coaching-")
    engine = create_engine(f"sqlite:///{folder}/c.db")

    @event.listens_for(engine, "connect")
    def _btrim(connection, _record):
        connection.create_function("btrim", 1, lambda value: value.strip() if isinstance(value, str) else value)

    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with Session() as db:
        user = User(username="resume", hashed_password="x", approved=True)
        db.add(user)
        db.flush()
        session = ForgeWorkoutSession(user_id=user.id, name="Push", status="active", started_at=datetime.now(timezone.utc))
        db.add(session)
        db.commit()
        user_id, session_id = user.id, session.id

    runs: list[int] = []
    gate: asyncio.Event | None = None

    async def fake_run(db, user, session, *, force=False, on_event=None):
        runs.append(1)
        await on_event({"type": "step", "id": "profiles", "status": "active"})
        await on_event({"type": "step", "id": "profiles", "status": "done"})
        if session.start_coaching is not None:
            return
        await on_event({"type": "step", "id": "ai", "status": "active"})
        await gate.wait()
        session.start_coaching = {"coaching_source": "ai", "headline": "Heute schwer", "session_focus": "Drücken", "exercise_decisions": []}
        db.commit()
        await on_event({"type": "step", "id": "ai", "status": "done"})

    class Request:
        async def is_disconnected(self):
            return False

    def endpoint(stream=True):
        db = Session()
        user = db.get(User, user_id)
        if stream:
            return route.stream_session_start_coaching(session_id, Request(), False, user, db)
        return route.generate_session_start_coaching(session_id, False, user, db)

    async def read(body, until=None):
        events = []
        async for chunk in body:
            text = chunk if isinstance(chunk, str) else chunk.decode()
            events.extend(_events(text))
            if until is not None and events and events[-1] == until:
                break
        return events

    async def scenario():
        nonlocal gate
        gate = asyncio.Event()
        ai_active = {"type": "step", "id": "ai", "status": "active"}
        # First connection: read until the AI step is at work, then the phone leaves the tab.
        first = (await endpoint()).body_iterator
        seen = await read(first, until=ai_active)
        await first.aclose()
        await asyncio.sleep(0.05)
        job = route._start_coaching_jobs.get(session_id)
        check(job is not None and not job.task.done() and not job.listeners, "the preparation keeps running without a listener")

        # Back in the tab: reconnect, get the steps so far replayed, then the finish.
        pending = asyncio.create_task(read((await endpoint()).body_iterator))
        await asyncio.sleep(0.05)
        gate.set()
        events = await pending
        check(events[:len(seen)] == seen, f"replayed: {events} vs {seen}")
        check(events[-1]["type"] == "completed" and events[-1]["session"]["start_coaching"]["headline"] == "Heute schwer", events[-1])
        check(len(runs) == 1, "one preparation for both connections")
        check(session_id not in route._start_coaching_jobs, "the finished job is gone")

        # Coming back only after it finished: a fresh connection returns the saved briefing at once.
        again = await read((await endpoint()).body_iterator)
        check(again[-1]["type"] == "completed" and again[-1]["session"]["start_coaching"]["headline"] == "Heute schwer", again[-1])

    async def joined():
        # The plain request waits for a running streamed preparation instead of starting a second one.
        with Session() as db:
            db.get(ForgeWorkoutSession, session_id).start_coaching = None
            db.commit()
        runs.clear()
        gate.clear()
        first = (await endpoint()).body_iterator
        await read(first, until={"type": "step", "id": "ai", "status": "active"})
        await first.aclose()
        plain = asyncio.create_task(endpoint(stream=False))
        await asyncio.sleep(0.05)
        gate.set()
        result = await plain
        check(result["start_coaching"]["headline"] == "Heute schwer" and len(runs) == 1, (result.get("start_coaching"), runs))

    original = route._run_start_coaching
    route._run_start_coaching = fake_run
    try:
        async def both():
            await scenario()
            await joined()
        asyncio.run(both())
    finally:
        route._run_start_coaching = original
