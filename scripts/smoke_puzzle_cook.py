#!/usr/bin/env python3
"""Smoke Lichess-style puzzle cook on Morphy sample games.

  ENGINE_MOVETIME_MS=400 python scripts/smoke_puzzle_cook.py --games 5
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

import chess  # noqa: E402

from app.db import SessionLocal, init_db  # noqa: E402
from app.engine.stockfish import analyze_fen, engine_available  # noqa: E402
from app.pipeline.ingest import parse_pgn_for_player  # noqa: E402
from app.pipeline.puzzle_cook import find_puzzles_in_game  # noqa: E402

SAMPLE = ROOT / "sample_data" / "demo_games.pgn"
USERNAME = "Morphy, Paul"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--games", type=int, default=5, help="How many Morphy games to scan")
    parser.add_argument("--max-per-game", type=int, default=2)
    args = parser.parse_args()

    if not engine_available():
        print("Stockfish not available", file=sys.stderr)
        return 1

    init_db()
    db = SessionLocal()
    text = SAMPLE.read_text(encoding="utf-8")
    ingest = parse_pgn_for_player(text, USERNAME)
    games = ingest.games[: args.games]
    print(f"Scanning {len(games)} games (of {len(ingest.games)} Morphy)…")

    def analyze(fen: str):
        return analyze_fen(fen, db)

    total = 0
    try:
        for i, game in enumerate(games):
            site = game.headers.get("Site") or game.headers.get("Event") or f"game-{i}"
            # Full-game cook (either side can be the puzzle winner), not Morphy-only cards.
            puzzles = find_puzzles_in_game(
                game.board_root.fen(),
                game.moves,
                analyze,
                max_puzzles=args.max_per_game,
                allow_mate_in_one=False,
                min_player_plies=2,
            )
            print(f"\n[{i+1}] {site}: {len(puzzles)} puzzle(s)")
            for p in puzzles:
                board = chess.Board(p.fen)
                sans = []
                b = board.copy(stack=False)
                for u in p.moves[:8]:
                    m = chess.Move.from_uci(u)
                    sans.append(b.san(m))
                    b.push(m)
                print(f"  ply {p.ply} {p.kind} cp={p.cp} moves={len(p.moves)} {' '.join(sans)}")
                print(f"  fen {p.fen}")
                total += 1
    finally:
        db.close()

    print(f"\nTotal cooked puzzles: {total}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
