"""Compare runs of run.py with the known contents: ``score.py old.json new.json`` (same set), ``--list`` for every case.

A case is wrong when the energy of what lands in the meal's list is off by more than 25 % (and more than 25 kcal). What the
app does not put into the list (nothing found, no pick) counts as 0 kcal, as it does in the diary.
"""
from __future__ import annotations

import argparse
import json
import statistics
from pathlib import Path

HERE = Path(__file__).resolve().parent
SETS = {"text": "text_cases.json", "photo": "photo_cases.json", "text-dev": "text_cases_dev.json", "photo-dev": "photo_cases_dev.json"}
LIMIT, MIN_KCAL = 0.25, 25.0
LISTED = ("found", "unsure", "estimate")
FIELDS = ("kcal", "protein", "carbs", "fat")


def judge(case: dict, result: dict) -> dict:
    listed = [item for item in result["items"] if item["status"] in LISTED and not item["skipped"] and item["food"]]
    total = {field: sum((item["food"][field] or 0) * item["amount"] / 100 for item in listed) for field in FIELDS}
    mass = sum(item["amount"] for item in listed)
    truth = case["truth"]
    off = total["kcal"] - truth["kcal"]
    density = 100 * total["kcal"] / mass if mass else 0.0
    true_density = 100 * truth["kcal"] / truth["mass"]
    wrong = abs(off) > LIMIT * truth["kcal"] and abs(off) > MIN_KCAL
    asked = any(item["status"] not in ("found", "estimate") for item in result["items"]) or not result["items"]
    return {"id": case["id"], "group": case["group"], "kcal": total["kcal"], "truth": truth["kcal"], "error": abs(off) / truth["kcal"], "signed": off / truth["kcal"],
            "wrong": wrong, "silent": wrong and not asked, "protein_off": abs(total["protein"] - truth["protein"]), "mass": mass,
            "values_wrong": abs(density - true_density) > LIMIT * true_density and abs(density - true_density) > 15,
            "mass_wrong": abs(mass - truth["mass"]) > LIMIT * truth["mass"],
            "lost": sum(item["status"] not in LISTED for item in result["items"]), "seconds": result["seconds"]}


def report(path: str) -> tuple[list[dict], dict]:
    run = json.loads(Path(path).read_text())
    cases = {case["id"]: case for case in json.loads((HERE / SETS[run["set"]]).read_text())}
    judged = [judge(cases[result["id"]], result) for result in run["results"]]
    n = len(judged)
    share = lambda key, rows=judged: f"{sum(row[key] for row in rows)}/{len(rows)}"  # noqa: E731
    print(f"\n== {path} ({run['set']}, {n} cases, {run['calls']} calls, ${run['cost']:.3f}, cut off {run['cut_off']})")
    print(f"wrong {share('wrong')}  of these silent {share('silent')}  values wrong {share('values_wrong')}  amount wrong {share('mass_wrong')}  lost items {sum(r['lost'] for r in judged)}")
    print(f"kcal error: median {statistics.median(r['error'] for r in judged):.0%}, mean {statistics.mean(r['error'] for r in judged):.0%}, "
          f"bias {statistics.median(r['signed'] for r in judged):+.0%}; protein off by {statistics.mean(r['protein_off'] for r in judged):.1f} g; "
          f"{statistics.median(r['seconds'] for r in judged):.1f} s")
    for group in dict.fromkeys(r["group"] for r in judged):
        rows = [r for r in judged if r["group"] == group]
        print(f"   {group:26} wrong {share('wrong', rows):>6}  median error {statistics.median(r['error'] for r in rows):.0%}")
    return judged, {result["id"]: result for result in run["results"]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("runs", nargs="+")
    parser.add_argument("--list", action="store_true")
    args = parser.parse_args()
    for path in args.runs:
        judged, results = report(path)
        for row in judged if args.list else []:
            items = "; ".join(f"{i['seen']}→{(i['food'] or {}).get('name', '–')[:34]}[{i['status'][0]}{(i['food'] or {}).get('source', '')[:3]}] {i['amount']:.0f}×{(i['food'] or {}).get('kcal') or 0:.0f}"
                              for i in results[row["id"]]["items"])
            print(f"{'✗' if row['wrong'] else ' '} {row['id']:18} {row['truth']:5.0f} → {row['kcal']:5.0f} ({row['signed']:+.0%}) {items[:330]}")
