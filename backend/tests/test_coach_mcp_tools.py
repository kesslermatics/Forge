"""The in-app Coach has exactly the tools of the MCP server, writing ones included, and runs them for the
signed-in user without a bearer token; an MCP call without a user stays refused.

    cd backend && venv/bin/python -m pytest tests/test_coach_mcp_tools.py
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile

for _key, _value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "test"), ("ENCRYPTION_KEY", "test"), ("OPENROUTER_API_KEY", "test")):
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app import mcp_server  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import DayNote, ForgeExercise, User  # noqa: E402
from app.services import chat_agent  # noqa: E402


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def test_coach_offers_every_mcp_tool():
    tools = asyncio.run(chat_agent.coach_tools())
    names = [tool["function"]["name"] for tool in tools]
    mcp_names = {tool.name for tool in asyncio.run(mcp_server.mcp.list_tools())}
    check(len(names) == len(set(names)), f"no tool twice: {names}")
    check(mcp_names <= set(names), f"missing in the Coach: {mcp_names - set(names)}")
    for name in ("set_goals", "set_day_note", "log_weight", "create_plan", "update_plan", "delete_plan",
                 "update_training_program", "create_exercise", "update_exercise"):
        check(name in names, f"{name} is a Coach tool")
    dump = json.dumps(tools)
    for leftover in ('"$ref"', '"$defs"', '"null"', '"title"', '"format"'):
        check(leftover not in dump, f"{leftover} is cleaned out of the schemas")
    program = next(tool for tool in tools if tool["function"]["name"] == "update_training_program")["function"]["parameters"]
    routine = program["properties"]["routines"]["items"]
    check(routine["properties"]["weekdays"]["items"] == {"type": "string"}, routine)
    check("UUID" in routine["properties"]["plan_id"]["description"], routine)


def test_coach_writes_for_the_signed_in_user():
    folder = tempfile.mkdtemp()
    engine = create_engine(f"sqlite:///{folder}/c.db")
    Base.metadata.create_all(engine, tables=[t for name, t in Base.metadata.tables.items() if name != "api_keys"])
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    original = mcp_server.SessionLocal
    mcp_server.SessionLocal = Session
    try:
        db = Session()
        robert, matti = User(username="r", hashed_password="x", first_name="Robert"), User(username="m", hashed_password="x", first_name="Matti")
        db.add_all([robert, matti])
        db.commit()

        note = asyncio.run(chat_agent._run_tool("set_day_note", {"text": "Schlecht geschlafen", "date": "2026-12-10"}, robert, db))
        check(note == {"date": "2026-12-10", "text": "Schlecht geschlafen"}, note)
        rows = db.query(DayNote).all()
        check([(row.user_id, row.text) for row in rows] == [(robert.id, "Schlecht geschlafen")], "the note belongs to Robert only")

        created = asyncio.run(chat_agent._run_tool("create_exercise", {"name": "Butterfly", "primary_muscle_group": "Chest", "equipment": "machine"}, robert, db))
        check("error" not in created, created)
        check([(row.user_id, row.name) for row in db.query(ForgeExercise).all()] == [(robert.id, "Butterfly")], "created in Robert's library")
        listed = asyncio.run(chat_agent._run_tool("list_exercises", {}, matti, db))
        check(all(item.get("name") != "Butterfly" for item in listed.get("exercises", [])), "Matti does not see it")

        refused = asyncio.run(chat_agent._run_tool("delete_plan", {"plan_id": "00000000-0000-0000-0000-000000000000"}, robert, db))
        check("confirm" in refused.get("error", ""), refused)
        invalid = asyncio.run(chat_agent._run_tool("log_weight", {"weight_kg": 5}, robert, db))
        check("error" in invalid, invalid)
    finally:
        mcp_server.SessionLocal = original

    async def without_user():
        try:
            await mcp_server.mcp.call_tool("set_day_note", {"text": "x"})
        except Exception as exc:  # noqa: BLE001
            return str(exc)
        return "ran"
    check("Authentication required" in asyncio.run(without_user()), "no token and no in-app user: refused")


if __name__ == "__main__":
    test_coach_offers_every_mcp_tool()
    test_coach_writes_for_the_signed_in_user()
    print("ok")
