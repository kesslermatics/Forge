"""Measure text and photo tracking against meals with known contents.

    cd backend && FOOD_CATALOG_DATABASE_URL=... OPENROUTER_API_KEY=... venv/bin/python evals/smart_track/run.py text --out new.json
    venv/bin/python evals/smart_track/score.py old.json new.json

``--backend`` points at another checkout, so an older version runs through exactly the same harness. Needs a food catalog
(tools/food_catalog_import.py) and costs real model calls (about 0.3 ct per case). Nothing is written to a database.
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import contextvars
import json
import os
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
SETS = {"text": "text_cases.json", "photo": "photo_cases.json", "text-dev": "text_cases_dev.json", "photo-dev": "photo_cases_dev.json"}


# Calls of the current case that never got an answer (connection, timeout): that is the network, not the app.
unanswered: contextvars.ContextVar[list] = contextvars.ContextVar("unanswered")
ATTEMPTS = 4


async def run_case(smart, case: dict) -> dict:
    for attempt in range(ATTEMPTS):
        lost: list = []
        unanswered.set(lost)
        result = await run_once(smart, case)
        if not lost:
            break
        await asyncio.sleep(3 * (attempt + 1))
    return {**result, "attempts": attempt + 1, "network_failure": bool(lost)}


async def run_once(smart, case: dict) -> dict:
    image = None
    if case.get("photo"):
        image = "data:image/jpeg;base64," + base64.b64encode((HERE / "photos" / case["photo"]).read_bytes()).decode()
    started, events, parsed_after = time.monotonic(), [], None
    async for event in smart.smart_track_events(case.get("input"), image, smart.UserContext()):
        if event["type"] == "parsed":
            parsed_after = time.monotonic() - started
        events.append(event)
    parsed = next((event["items"] for event in events if event["type"] == "parsed"), [])
    results = {event["index"]: event for event in events if event["type"] == "item"}
    items = []
    for item in parsed:
        result = results.get(item["index"], {})
        options = result.get("alternatives") or []
        first = options[0] if options else None
        estimate = next((option for option in options if option["source"] == "estimate"), None)
        items.append({"seen": item["name"], "brand": item.get("brand"), "kind": item.get("kind"), "estimate": estimate and estimate["kcal"], "status": result.get("status", "lost"), "skipped": result.get("skipped", False),
                      "amount": result.get("amount"), "unit": item["unit"], "food": first and {key: first.get(key) for key in (
                          "source", "source_id", "name", "brand", "unit", "kcal", "protein", "carbs", "fat")}})
    return {"id": case["id"], "items": items, "error": next((e["message"] for e in events if e["type"] == "error"), None),
            "seconds": round(time.monotonic() - started, 2), "parsed_after": parsed_after and round(parsed_after, 2)}


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("set", choices=SETS)
    parser.add_argument("--out", required=True)
    parser.add_argument("--backend", default=str(HERE.parents[1]))
    parser.add_argument("--only", nargs="*", help="case ids")
    parser.add_argument("--parallel", type=int, default=6)
    parser.add_argument("--weighed", action="store_true", help="tell the app the total weight of each plate, as a user with a kitchen scale would")
    args = parser.parse_args()
    for key, value in (("DATABASE_URL", "sqlite://"), ("JWT_SECRET_KEY", "eval"), ("ENCRYPTION_KEY", "eval")):
        os.environ.setdefault(key, value)
    sys.path.insert(0, args.backend)
    from openai import APIConnectionError, APIStatusError

    from app.services import food_catalog, food_smart_track as smart

    usage: list[dict] = []
    make_client = smart._client

    def counting_client():
        client = make_client()
        create = client.chat.completions.create

        async def counted(**kwargs):
            try:
                response = await asyncio.wait_for(create(**kwargs), 45)
            except (APIConnectionError, APIStatusError, TimeoutError) as exc:
                unanswered.get().append(repr(exc))
                raise
            used = response.usage
            usage.append({"model": kwargs["model"], "in": used.prompt_tokens, "out": used.completion_tokens,
                          "cost": (used.model_extra or {}).get("cost"), "finish": response.choices[0].finish_reason})
            return response
        client.chat.completions.create = counted
        return client
    smart._client = counting_client
    food_catalog._load_words()  # loaded in the background in production; here every case should see it

    cases = json.loads((HERE / SETS[args.set]).read_text())
    if args.only:
        cases = [case for case in cases if case["id"] in args.only]
    if args.weighed:
        cases = [{**case, "input": f"zusammen {case['truth']['mass']:.0f} g"} for case in cases if case["group"] != "Verpackung"]
    gate = asyncio.Semaphore(args.parallel)

    # Every finished case is stored at once, and a second start continues with the missing ones.
    out = Path(args.out)
    stored = json.loads(out.read_text()) if out.exists() else {"set": args.set, "results": [], "calls": 0, "cost": 0.0, "cut_off": 0}
    done = {result["id"]: result for result in stored["results"] if not result["network_failure"]}

    def store():
        out.write_text(json.dumps({
            "set": args.set, "results": [done[case["id"]] for case in cases if case["id"] in done], "calls": stored["calls"] + len(usage),
            "cost": round(stored["cost"] + sum(entry["cost"] or 0 for entry in usage), 5),
            "cut_off": stored["cut_off"] + sum(entry["finish"] == "length" for entry in usage)}, ensure_ascii=False, indent=1))

    async def guarded(case):
        async with gate:
            done[case["id"]] = await run_case(smart, case)
            store()
    await asyncio.gather(*(guarded(case) for case in cases if case["id"] not in done))
    failed = [case_id for case_id, result in done.items() if result["network_failure"]]
    print(f"{args.set}: {len(done)}/{len(cases)} cases, {len(usage)} calls, ${sum(entry['cost'] or 0 for entry in usage):.4f} -> {out}"
          + (f"; network failures, start again: {failed}" if failed else ""))


if __name__ == "__main__":
    asyncio.run(main())
