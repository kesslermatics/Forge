"""Muscle catalogue: tokens, groups, counting and the volume curve (app/services/muscles.py)."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.services import muscles  # noqa: E402


def test_every_part_has_a_counted_group_and_tokens_are_unique():
    assert all(muscles.counted(group) for group, _ in muscles.PARTS.values())
    assert len(set(muscles.TOKENS)) == len(muscles.TOKENS)
    assert set(muscles.PARTS) | set(muscles.GROUPS) <= set(muscles.TOKENS)


def test_canonical_spellings_and_old_tokens():
    assert muscles.canonical("lats") == "Lats" and muscles.group_of("Lats") == "Back"
    assert muscles.canonical("Trapez") == "Traps" and muscles.group_of("Traps") == "Back"
    assert muscles.canonical("Back") == "Back" and muscles.group_of("Back") == "Back"     # old data: group, no part
    assert muscles.canonical("hintere schulter") == "Rear Delts"
    assert muscles.canonical("  Triceps   long head ") == "Triceps Long Head"
    assert muscles.canonical("Quatsch") == "Other" and muscles.canonical("Quatsch", fallback="") == ""


def test_labels():
    assert muscles.label("Triceps Long Head") == "Trizeps · langer Kopf"
    assert muscles.label("Back") == "Rücken" and muscles.part_label("Back") == "allgemein"


def test_a_group_counts_at_most_once_per_set():
    assert muscles.group_contributions("Lats", ["Upper Back", "Biceps Short Head"]) == {"Back": 1.0, "Biceps": 0.5}
    assert muscles.group_contributions("Upper Chest", ["Front Delts", "Side Delts"]) == {"Chest": 1.0, "Shoulders": 0.5}
    assert muscles.group_contributions("Forearms", ["Biceps"]) == {"Biceps": 0.5}            # forearms are never counted
    assert muscles.group_contributions("Other") == {}


def test_tally_breakdown_shows_parts():
    tally = muscles.Tally()
    tally.add("Upper Chest", ["Front Delts"], 4)
    tally.add("Side Delts", [], 3)
    tally.add("Shoulders", [], 2)                       # old exercise without a part
    assert tally.groups["Shoulders"] == 2 + 3 + 2
    parts = {row["label"]: row["sets"] for row in tally.breakdown("Shoulders")}
    assert parts == {"seitlich": 3.0, "vorne": 2.0, "allgemein": 2.0}
    assert tally.breakdown("Shoulders")[-1]["part"] == "Shoulders"


def test_curve_zones_and_gain():
    assert muscles.volume_share(0) == 0 and round(muscles.volume_share(8), 3) == 0.632
    assert muscles.zone(3.5) == "wenig" and muscles.zone(4) == "wirksam" and muscles.zone(12) == "stark" and muscles.zone(16) == "gesättigt"
    assert muscles.next_set_gain(2) > muscles.next_set_gain(12) > 0


def test_group_rows_in_display_order():
    tally = muscles.Tally()
    tally.add("Lats", ["Biceps Short Head"], 10)
    rows = muscles.group_rows(tally, 2)
    assert [row["group"] for row in rows] == list(muscles.GROUPS)
    back = next(row for row in rows if row["group"] == "Back")
    assert back["sets"] == 5 and back["zone"] == "wirksam" and back["parts"][0]["label"] == "Latissimus"
