#!/usr/bin/env python3
"""Bake Morphy tactics with the Lichess-style cook (replaces old demo cards/puzzles).

Reads data/Morphy.pgn, cooks forced multi-ply puzzles, writes:
  - backend/app/seed/demo_cards.json          (slim Review deck from cooked lines)
  - data/morphy_cooked_puzzles.json           (Relaxed-shaped puzzles)
  - optional --relaxed-out for EDAMI seed

Resume-safe via data/morphy_cook_checkpoint.json.

  ENGINE_MOVETIME_MS=1000 python scripts/bake_morphy_cook.py
  ENGINE_MOVETIME_MS=1000 python scripts/bake_morphy_cook.py --games 20   # smoke
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

import chess  # noqa: E402
import chess.pgn  # noqa: E402

from app.db import SessionLocal, init_db  # noqa: E402
from app.engine.stockfish import analyze_fen, engine_available  # noqa: E402
from app.pipeline.puzzle_cook import CookedPuzzle, find_puzzles_in_game  # noqa: E402

PGN = ROOT / "data" / "Morphy.pgn"
CHECKPOINT = ROOT / "data" / "morphy_cook_checkpoint.json"
CARDS_OUT = ROOT / "backend" / "app" / "seed" / "demo_cards.json"
PUZZLES_OUT = ROOT / "data" / "morphy_cooked_puzzles.json"
DEFAULT_RELAXED = Path(
    "/Users/macmini/Documents/ICC-DEV/EDAMI Puzzles/data/seed/grc_morphy.json"
)
CREATED = datetime.now(timezone.utc)
DEMO_DECK_ID = "deck_demo"


def _flip_uci(uci: str) -> str:
    move = chess.Move.from_uci(uci)
    flipped = chess.Move(
        chess.square_mirror(move.from_square),
        chess.square_mirror(move.to_square),
        promotion=move.promotion,
    )
    return flipped.uci()


def _uci_line_to_tree(board: chess.Board, ucis: list[str]) -> list[dict[str, Any]]:
    if not ucis:
        return []
    uci = ucis[0]
    move = chess.Move.from_uci(uci)
    if move not in board.legal_moves:
        raise ValueError(f"illegal {uci}")
    san = board.san(move)
    board.push(move)
    kids = _uci_line_to_tree(board, ucis[1:])
    board.pop()
    return [{"uci": uci, "san": san, "is_solution": True, "children": kids}]


def cooked_to_relaxed(puzzle: CookedPuzzle, index: int, meta: dict[str, str]) -> dict[str, Any] | None:
    original = puzzle.fen
    line = list(puzzle.moves)
    was_flipped = False
    try:
        board = chess.Board(puzzle.fen)
    except ValueError:
        return None
    if board.turn == chess.BLACK:
        fen = board.mirror().fen()
        line = [_flip_uci(u) for u in line]
        was_flipped = True
        board = chess.Board(fen)
        if board.turn != chess.WHITE:
            return None
    else:
        fen = puzzle.fen
    try:
        tree = _uci_line_to_tree(board, line)
    except (ValueError, chess.InvalidMoveError, chess.IllegalMoveError):
        return None
    if not tree:
        return None

    themes = ["cook", puzzle.kind]
    goal = "mate" if puzzle.kind == "mate" else "win"
    if puzzle.kind == "mate":
        themes.extend(["mate", "mateIn1" if len(line) == 1 else "middlegame"])
    else:
        themes.append("middlegame")

    # Rough rating from line length + decisive-ness
    rating = 1100 + min(800, len(line) * 60) + (120 if puzzle.kind == "mate" else 0)
    if puzzle.cp != 999999999 and puzzle.cp > 500:
        rating += 80

    return {
        "id": f"grc-cook_{index:03d}",
        "start_fen": fen,
        "original_fen": original,
        "was_flipped": was_flipped,
        "goal": goal,
        "themes": themes,
        "rating": max(800, min(2200, rating)),
        "source": {
            "name": "morphy-cook",
            "id": f"g{meta.get('game_index', index)}_p{puzzle.ply}",
            "event": meta.get("event"),
            "white": meta.get("white"),
            "black": meta.get("black"),
        },
        "tree": tree,
    }


def cooked_to_card(puzzle: CookedPuzzle, index: int, meta: dict[str, str]) -> dict[str, Any]:
    board = chess.Board(puzzle.fen)
    tags = ["brilliant", "cook", puzzle.kind]
    if puzzle.kind == "mate":
        tags.extend(["mate", "check"])
    else:
        tags.append("middlegame")
    return {
        "source": "demo",
        "deck_id": DEMO_DECK_ID,
        "job_id": None,
        "game_id": meta.get("site") or f"g{meta.get('game_index', index)}",
        "white": meta.get("white") or "",
        "black": meta.get("black") or "",
        "result": meta.get("result"),
        "date": meta.get("date"),
        "event": meta.get("event"),
        "move_number": puzzle.ply // 2 + 1,
        "ply": puzzle.ply,
        "fen": puzzle.fen,
        "side_to_move": "w" if board.turn == chess.WHITE else "b",
        "played_line_json": "[]",
        "best_line_json": json.dumps(list(puzzle.moves)),
        "best_line": list(puzzle.moves),
        "eval_before_cp": None,
        "eval_before_mate": None,
        "eval_after_played_cp": None,
        "eval_after_played_mate": None,
        "eval_after_best_cp": puzzle.cp if puzzle.cp < 900000 else None,
        "eval_after_best_mate": 1 if puzzle.kind == "mate" else None,
        "winpct_before": 45.0,
        "winpct_after_played": 45.0,
        "winpct_after_best": 85.0,
        "winpct_loss": 0.0,
        "tags_json": json.dumps(tags),
        "findability_score": 0.75,
        "severity": "brilliant",
        "preferred_mode": "review",
        "user_id": "local",
        "annotation_text": None,
        "id": f"demo_{index:03d}",
        "created_at": CREATED.isoformat(),
        "due_at": CREATED.isoformat(),
    }


def load_checkpoint() -> dict[str, Any]:
    if not CHECKPOINT.is_file():
        return {"next_index": 0, "raw": []}
    return json.loads(CHECKPOINT.read_text(encoding="utf-8"))


def save_checkpoint(state: dict[str, Any]) -> None:
    CHECKPOINT.parent.mkdir(parents=True, exist_ok=True)
    CHECKPOINT.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")


def iter_games(path: Path):
    with path.open(encoding="utf-8", errors="replace") as handle:
        idx = 0
        while True:
            game = chess.pgn.read_game(handle)
            if game is None:
                break
            headers = {k: game.headers.get(k, "") for k in game.headers.keys()}
            variant = (headers.get("Variant") or "Standard").strip().lower()
            if variant and variant not in ("standard", "chess", ""):
                idx += 1
                continue
            board = game.board()
            moves: list[chess.Move] = []
            try:
                for move in game.mainline_moves():
                    board.push(move)
                    moves.append(move)
            except Exception:
                idx += 1
                continue
            yield idx, headers, game.board(), moves
            idx += 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pgn", type=Path, default=PGN)
    parser.add_argument("--games", type=int, default=0, help="Limit games (0 = all)")
    parser.add_argument("--max-per-game", type=int, default=2)
    parser.add_argument("--relaxed-out", type=Path, default=DEFAULT_RELAXED)
    parser.add_argument("--fresh", action="store_true", help="Ignore checkpoint")
    args = parser.parse_args()

    if not engine_available():
        print("Stockfish not available", file=sys.stderr)
        return 1
    if not args.pgn.is_file():
        print(f"Missing PGN: {args.pgn}", file=sys.stderr)
        return 1

    init_db()
    db = SessionLocal()
    state = {"next_index": 0, "raw": []} if args.fresh else load_checkpoint()
    raw: list[dict[str, Any]] = list(state.get("raw") or [])
    start_at = int(state.get("next_index") or 0)

    def analyze(fen: str):
        return analyze_fen(fen, db)

    total_games = 0
    try:
        for idx, headers, root, moves in iter_games(args.pgn):
            total_games += 1
            if args.games and idx >= args.games:
                break
            if idx < start_at:
                continue

            meta = {
                "game_index": idx,
                "event": (headers.get("Event") or "").strip(),
                "site": (headers.get("Site") or "").strip(),
                "white": (headers.get("White") or "").strip(),
                "black": (headers.get("Black") or "").strip(),
                "result": headers.get("Result"),
                "date": headers.get("Date"),
            }
            print(
                f"[{idx + 1}] {meta['white']} vs {meta['black']} ({len(moves)} plies)…",
                flush=True,
            )
            found = find_puzzles_in_game(
                root.fen(),
                moves,
                analyze,
                max_puzzles=args.max_per_game,
                allow_mate_in_one=True,
                min_player_plies=2,
            )
            for p in found:
                raw.append(
                    {
                        "fen": p.fen,
                        "moves": list(p.moves),
                        "cp": p.cp,
                        "ply": p.ply,
                        "kind": p.kind,
                        "meta": meta,
                    }
                )
                print(
                    f"  + {p.kind} ply={p.ply} len={len(p.moves)} {p.moves[:4]}…",
                    flush=True,
                )
            if not found:
                print("  (none)", flush=True)

            state = {"next_index": idx + 1, "raw": raw}
            save_checkpoint(state)
    finally:
        db.close()

    # Deduplicate by fen key
    seen: set[str] = set()
    relaxed: list[dict[str, Any]] = []
    cards: list[dict[str, Any]] = []
    for row in raw:
        key = " ".join(row["fen"].split()[:4])
        if key in seen:
            continue
        seen.add(key)
        cooked = CookedPuzzle(
            fen=row["fen"],
            moves=tuple(row["moves"]),
            cp=int(row["cp"]),
            ply=int(row["ply"]),
            kind=str(row["kind"]),
        )
        meta = row.get("meta") or {}
        index = len(relaxed) + 1
        puzzle = cooked_to_relaxed(cooked, index, meta)
        if puzzle is None:
            continue
        relaxed.append(puzzle)
        cards.append(cooked_to_card(cooked, index, meta))

    PUZZLES_OUT.parent.mkdir(parents=True, exist_ok=True)
    PUZZLES_OUT.write_text(json.dumps(relaxed, indent=2) + "\n", encoding="utf-8")
    args.relaxed_out.parent.mkdir(parents=True, exist_ok=True)
    args.relaxed_out.write_text(json.dumps(relaxed, indent=2) + "\n", encoding="utf-8")

    CARDS_OUT.parent.mkdir(parents=True, exist_ok=True)
    CARDS_OUT.write_text(
        json.dumps(
            {
                "username": "Morphy, Paul",
                "files": [str(args.pgn.name)],
                "deck": {
                    "id": DEMO_DECK_ID,
                    "name": "Morphy cooked tactics",
                    "created_at": CREATED.isoformat(),
                },
                "note": "Rebuilt via Lichess-style puzzle_cook; old Morphy excellents/hangers removed.",
                "cards": cards,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    print(f"\nGames scanned through index {state.get('next_index')} (file has ~{total_games} readable)")
    print(f"Raw cooked rows: {len(raw)}")
    print(f"Unique puzzles: {len(relaxed)} → {PUZZLES_OUT}")
    print(f"Relaxed seed:     {args.relaxed_out}")
    print(f"Demo cards:       {len(cards)} → {CARDS_OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
