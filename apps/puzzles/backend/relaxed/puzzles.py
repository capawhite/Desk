"""Load normalized puzzles from SQLite when present, otherwise the seed file."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Optional

from relaxed.config import SEED_DIR, SEED_PATH
from relaxed.db import fetch_all, fetch_by_id
from relaxed.ingest.validate import is_legal_fen

# In-process seed cache: { "sig": tuple[(path_str, mtime_ns), ...], "items": [...] }
_seed_cache: dict[str, Any] | None = None


def clear_seed_cache() -> None:
    """Drop cached seed (tests / after in-process seed rewrite)."""
    global _seed_cache
    _seed_cache = None


def _legal_puzzle(puzzle: dict[str, Any]) -> bool:
    start = puzzle.get("start_fen")
    if not isinstance(start, str) or not is_legal_fen(start):
        return False
    original = puzzle.get("original_fen")
    if original and not is_legal_fen(str(original)):
        return False
    return True


def _fen_key(fen: str) -> str:
    return " ".join(fen.split()[:4])


def _seed_files() -> list[Path]:
    files: list[Path] = []
    if SEED_PATH.is_file():
        files.append(SEED_PATH)
    if SEED_DIR.is_dir():
        for path in sorted(SEED_DIR.glob("*.json")):
            if path.resolve() != SEED_PATH.resolve():
                files.append(path)
    return files


def _seed_sig(files: list[Path]) -> tuple[tuple[str, int], ...]:
    sig: list[tuple[str, int]] = []
    for path in files:
        try:
            st = path.stat()
            sig.append((str(path.resolve()), int(st.st_mtime_ns)))
        except OSError:
            sig.append((str(path), -1))
    return tuple(sig)


def _load_seed_file(path: Path) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, list):
        raise ValueError(f"Seed file must be a JSON array of puzzles: {path}")
    return [item for item in data if isinstance(item, dict) and _legal_puzzle(item)]


def load_seed() -> list[dict[str, Any]]:
    """Load every *.json array under the seed directory (teaching first, then packs)."""
    global _seed_cache
    files = _seed_files()
    if not files:
        raise FileNotFoundError(f"No seed JSON in {SEED_DIR}")

    sig = _seed_sig(files)
    if _seed_cache is not None and _seed_cache.get("sig") == sig:
        return _seed_cache["items"]

    merged: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    seen_fens: set[str] = set()
    for path in files:
        for item in _load_seed_file(path):
            pid = str(item.get("id") or "")
            key = _fen_key(str(item.get("start_fen") or ""))
            if pid and pid in seen_ids:
                continue
            if key and key in seen_fens:
                continue
            if pid:
                seen_ids.add(pid)
            if key:
                seen_fens.add(key)
            merged.append(item)

    _seed_cache = {"sig": sig, "items": merged}
    return merged


def load_puzzles() -> list[dict[str, Any]]:
    db_items = fetch_all()
    items = db_items if db_items else load_seed()
    return [item for item in items if _legal_puzzle(item)]


def puzzle_source() -> str:
    return "db" if fetch_all() else "seed"


def list_puzzles(
    *,
    theme: Optional[str] = None,
    min_rating: Optional[int] = None,
    max_rating: Optional[int] = None,
) -> list[dict[str, Any]]:
    items = load_puzzles()
    if theme:
        needle = theme.lower()
        items = [p for p in items if needle in [t.lower() for t in p.get("themes", [])]]
    if min_rating is not None:
        items = [p for p in items if (p.get("rating") or 0) >= min_rating]
    if max_rating is not None:
        items = [p for p in items if (p.get("rating") or 10_000) <= max_rating]
    return items


def get_puzzle(puzzle_id: str) -> Optional[dict[str, Any]]:
    db_item = fetch_by_id(puzzle_id)
    if db_item is not None:
        return db_item if _legal_puzzle(db_item) else None
    if fetch_all():
        return None
    for puzzle in load_seed():
        if puzzle.get("id") == puzzle_id:
            return puzzle
    return None
