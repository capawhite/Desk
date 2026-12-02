"""In-process seed cache keyed by file mtime."""

from __future__ import annotations

import json
import time
from pathlib import Path

from relaxed import puzzles as puzzles_mod


def _write_seed(path: Path, puzzles: list[dict]) -> None:
    path.write_text(json.dumps(puzzles), encoding="utf-8")


def test_load_seed_reuses_cache_until_mtime_changes(tmp_path, monkeypatch):
    puzzles_mod.clear_seed_cache()
    seed = tmp_path / "puzzles.json"
    sample = [
        {
            "id": "cache-a",
            "start_fen": "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1",
            "original_fen": "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1",
            "was_flipped": False,
            "goal": "mate",
            "themes": ["mate"],
            "tree": [{"uci": "g1g8", "san": "Qg8#", "is_solution": True, "children": []}],
        }
    ]
    _write_seed(seed, sample)
    monkeypatch.setattr(puzzles_mod, "SEED_PATH", seed)
    monkeypatch.setattr(puzzles_mod, "SEED_DIR", tmp_path)

    first = puzzles_mod.load_seed()
    second = puzzles_mod.load_seed()
    assert first is second
    assert len(first) == 1

    # Bust mtime and change contents.
    time.sleep(0.02)
    sample[0]["id"] = "cache-b"
    _write_seed(seed, sample)
    # Ensure mtime advances on coarse filesystems.
    seed.touch()
    third = puzzles_mod.load_seed()
    assert third is not first
    assert third[0]["id"] == "cache-b"
    puzzles_mod.clear_seed_cache()


def test_clear_seed_cache_forces_reload(tmp_path, monkeypatch):
    puzzles_mod.clear_seed_cache()
    seed = tmp_path / "puzzles.json"
    sample = [
        {
            "id": "cache-c",
            "start_fen": "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1",
            "original_fen": "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1",
            "was_flipped": False,
            "goal": "mate",
            "themes": ["mate"],
            "tree": [{"uci": "g1g8", "san": "Qg8#", "is_solution": True, "children": []}],
        }
    ]
    _write_seed(seed, sample)
    monkeypatch.setattr(puzzles_mod, "SEED_PATH", seed)
    monkeypatch.setattr(puzzles_mod, "SEED_DIR", tmp_path)

    first = puzzles_mod.load_seed()
    puzzles_mod.clear_seed_cache()
    second = puzzles_mod.load_seed()
    assert first is not second
    assert first == second
    puzzles_mod.clear_seed_cache()
