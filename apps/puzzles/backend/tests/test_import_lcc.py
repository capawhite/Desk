"""Smoke tests for Illescas LCC PGN → seed import."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "backend" / "scripts"
SEED = ROOT / "data" / "seed" / "lcc_interactive.json"
PGN = ROOT.parents[1] / "data" / "interactive test LCC 101-212.pgn"

sys.path.insert(0, str(SCRIPTS))
import import_lcc_pgn as lcc  # noqa: E402


@pytest.mark.skipif(not PGN.is_file(), reason="LCC PGN not checked in at expected path")
def test_convert_pgn_preserves_black_to_move_and_alts():
    text = PGN.read_text(encoding="utf-8-sig")
    puzzles = lcc.convert_pgn(text)
    assert len(puzzles) == 112
    assert all(p.get("rating") for p in puzzles)
    assert all("illescas" in p["themes"] and "lcc" not in p["themes"] for p in puzzles)
    assert all("lead_in_move" not in p for p in puzzles)

    black = [p for p in puzzles if p["start_fen"].split()[1] == "b"]
    assert len(black) == 32
    first = black[0]
    assert first["start_fen"] == first["original_fen"]
    assert first["tree"][0]["san"] == "f6+"
    assert first["tree"][0]["is_solution"] is True

    kas = next(p for p in puzzles if "Kasparov" in p["id"] and "Timman" in p["id"])
    root = {n["san"]: n["is_solution"] for n in kas["tree"]}
    assert root.get("Kxc4") is True
    assert root.get("Rxc4") is False


@pytest.mark.skipif(not SEED.is_file(), reason="seed pack not generated yet")
def test_seed_file_matches_convert():
    text = PGN.read_text(encoding="utf-8-sig")
    expected = lcc.convert_pgn(text)
    on_disk = json.loads(SEED.read_text(encoding="utf-8"))
    assert len(on_disk) == len(expected)
    assert on_disk[0]["id"] == expected[0]["id"]
    assert on_disk[0]["tree"] == expected[0]["tree"]
