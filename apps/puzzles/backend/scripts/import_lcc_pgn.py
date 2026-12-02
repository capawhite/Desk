"""Import Illescas LCC interactive PGN into a tactics seed pack.

Differences from generic parse_pgn:
  - No Lichess-style lead-in (FEN is already the solve position)
  - Game comment {2000} → rating
  - Mainline variations is_solution=true; sibling sidelines is_solution=false

  python apps/puzzles/backend/scripts/import_lcc_pgn.py
  PYTHONPATH=apps/puzzles/backend python apps/puzzles/backend/scripts/import_lcc_pgn.py
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from io import StringIO
from pathlib import Path
from typing import Any, Optional

import chess
import chess.pgn

ROOT = Path(__file__).resolve().parents[2]  # apps/puzzles
DESK_ROOT = ROOT.parents[1]
DEFAULT_PGN = DESK_ROOT / "data" / "interactive test LCC 101-212.pgn"
DEFAULT_OUT = ROOT / "data" / "seed" / "lcc_interactive.json"

RATING_RE = re.compile(r"^\s*(\d{3,4})\s*$")


def _fen_key(fen: str) -> str:
    return " ".join(fen.split(" ")[:4])


def fen_key_short(fen: str) -> str:
    return _fen_key(fen).replace(" ", "")[:10]


def _make_id(index: int, fen: str, white: str, black: str) -> str:
    label = f"{white}-{black}-{index}"
    slug = "".join(ch if ch.isalnum() else "-" for ch in label)[:28].strip("-")
    return f"lcc-{slug or 'puzzle'}-{fen_key_short(fen)}-{index}"


def _rating_from_game(game: chess.pgn.Game) -> Optional[int]:
    comment = (game.comment or "").strip()
    match = RATING_RE.match(comment)
    if match:
        return int(match.group(1))
    return None


def _clean_comment(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    text = raw.strip()
    if RATING_RE.match(text):
        return None
    text = re.sub(r"^\[+|\]+$", "", text).strip()
    if not text or text in {"[", "]"}:
        return None
    return text[:240]


def _build_tree(board: chess.Board, node: chess.pgn.GameNode) -> list[dict[str, Any]]:
    """Mainline child (index 0) is_solution true; sibling sidelines false."""
    children: list[dict[str, Any]] = []
    for index, child in enumerate(node.variations):
        move = child.move
        if move not in board.legal_moves:
            raise ValueError(f"illegal {move.uci()} in {board.fen()}")
        san = board.san(move)
        board.push(move)
        kids = _build_tree(board, child)
        board.pop()
        item: dict[str, Any] = {
            "uci": move.uci(),
            "san": san,
            "is_solution": index == 0,
            "children": kids,
        }
        comment = _clean_comment(child.comment)
        if comment:
            item["comment"] = comment
        children.append(item)
    return children


def _guess_goal(tree: list[dict[str, Any]]) -> str:
    def walk(nodes: list[dict[str, Any]]) -> bool:
        for n in nodes:
            san = n.get("san") or ""
            if "#" in san:
                return True
            if walk(n.get("children") or []):
                return True
        return False

    return "mate" if walk(tree) else "win"


def convert_pgn(text: str, source_name: str = "lcc_interactive") -> list[dict[str, Any]]:
    handle = StringIO(text)
    out: list[dict[str, Any]] = []
    index = 0
    while True:
        game = chess.pgn.read_game(handle)
        if game is None:
            break
        fen = game.headers.get("FEN")
        if not fen:
            index += 1
            continue
        board = chess.Board(fen)
        tree = _build_tree(board, game)
        if not tree:
            index += 1
            continue
        white = game.headers.get("White") or "White"
        black = game.headers.get("Black") or "Black"
        rating = _rating_from_game(game)
        puzzle = {
            "id": _make_id(index, fen, white, black),
            "start_fen": fen,
            "original_fen": fen,
            "goal": _guess_goal(tree),
            "rating": rating,
            "themes": ["illescas"],
            "source": {
                "name": source_name,
                "id": str(index + 101),
                "url": None,
            },
            "was_flipped": False,
            "tree": tree,
        }
        out.append(puzzle)
        index += 1
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pgn", type=Path, default=DEFAULT_PGN)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    if not args.pgn.is_file():
        print(f"missing PGN: {args.pgn}", file=sys.stderr)
        return 1
    text = args.pgn.read_text(encoding="utf-8-sig")
    puzzles = convert_pgn(text)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(puzzles, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    rated = sum(1 for p in puzzles if p.get("rating"))
    btm = sum(1 for p in puzzles if p["start_fen"].split()[1] == "b")
    alts = 0

    def count_alts(nodes: list[dict[str, Any]]) -> None:
        nonlocal alts
        for i, n in enumerate(nodes):
            if n.get("is_solution") is False:
                alts += 1
            count_alts(n.get("children") or [])

    for p in puzzles:
        count_alts(p["tree"])
    print(f"wrote {len(puzzles)} puzzles → {args.out}")
    print(f"  rated={rated} black_to_move={btm} alt_nodes={alts}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
