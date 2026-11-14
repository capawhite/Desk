#!/usr/bin/env python3
"""Analyze Morphy sample games and write the curated demo deck.

Uses the import flashcard path: own-error cards + Lichess-style cook positives.
Re-run when the sample games or detector change, then commit
apps/api/app/seed/demo_cards.json (restart API to reload the Morphy pack).
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

import chess  # noqa: E402

from app.config import (  # noqa: E402
    CARDS_PER_GAME,
    MAX_WINPCT_AFTER_PLAYED,
    MIN_CARD_SEVERITY,
    MIN_FINDABILITY,
    MIN_WINPCT_BEFORE,
)
from app.db import SessionLocal, init_db  # noqa: E402
from app.engine.stockfish import EngineError, analyze_fen, engine_available  # noqa: E402
from app.pipeline.detect import (  # noqa: E402
    build_moment,
    cooked_puzzle_to_moment,
    pick_top_moments,
)
from app.pipeline.ingest import parse_pgn_for_player  # noqa: E402
from app.pipeline.puzzle_cook import find_puzzles_in_game  # noqa: E402
from app.tagging import get_tagger  # noqa: E402

SAMPLE_DIR = ROOT / "sample_data"
OUT = ROOT / "apps" / "api" / "app" / "seed" / "demo_cards.json"
USERNAME = "Morphy, Paul"
FILES = ("demo_games.pgn",)
DEMO_DECK_ID = "deck_demo"
CREATED = datetime.now(timezone.utc)


def _analyze_game(game, db, tagger, cards_per_game: int):
    board = game.board_root.copy(stack=False)
    befores: list[str] = []
    for move in game.moves:
        befores.append(board.fen())
        board.push(move)
    final_fen = board.fen()

    analyses = []
    for fen in befores:
        analyses.append(analyze_fen(fen, db))
    final_analysis = analyze_fen(final_fen, db) if game.moves else None

    def after(ply: int):
        if ply + 1 < len(analyses):
            return analyses[ply + 1]
        return final_analysis

    moments = []
    for ply, played in enumerate(game.moves):
        before = analyses[ply]
        after_played = after(ply)
        if after_played is None:
            continue
        board_before = chess.Board(befores[ply])
        if board_before.turn != game.player_color:
            continue
        moment = build_moment(
            board_before,
            before,
            after_played,
            played,
            ply,
            min_severity=MIN_CARD_SEVERITY,
            min_before=MIN_WINPCT_BEFORE,
            max_after_played=MAX_WINPCT_AFTER_PLAYED,
            min_findability=MIN_FINDABILITY,
        )
        if moment:
            moments.append(moment)

    def _analyze(fen: str):
        return analyze_fen(fen, db)

    for puzzle in find_puzzles_in_game(
        game.board_root.fen(),
        game.moves,
        _analyze,
        max_puzzles=cards_per_game,
        allow_mate_in_one=True,
        min_player_plies=2,
    ):
        cook_moment = cooked_puzzle_to_moment(puzzle, player_color=game.player_color)
        if cook_moment:
            moments.append(cook_moment)

    picked = pick_top_moments(moments, cards_per_game)
    morphy_side = "w" if game.player_color == chess.WHITE else "b"
    out = []
    for moment in picked:
        if moment.side_to_move != morphy_side:
            continue
        tags = tagger.tag(moment.fen, moment.best_line, moment)
        out.append(
            {
                "source": "demo",
                "deck_id": DEMO_DECK_ID,
                "job_id": None,
                "game_id": game.headers.get("Site") or f"g{game.index}",
                "white": (game.headers.get("White") or "").strip(),
                "black": (game.headers.get("Black") or "").strip(),
                "result": game.headers.get("Result"),
                "date": game.headers.get("Date"),
                "event": game.headers.get("Event"),
                "move_number": moment.move_number,
                "ply": moment.ply,
                "fen": moment.fen,
                "side_to_move": moment.side_to_move,
                "played_line_json": json.dumps(moment.played_line),
                "best_line_json": json.dumps(moment.best_line),
                "eval_before_cp": moment.eval_before_cp,
                "eval_before_mate": moment.eval_before_mate,
                "eval_after_played_cp": moment.eval_after_played_cp,
                "eval_after_played_mate": moment.eval_after_played_mate,
                "eval_after_best_cp": moment.eval_after_best_cp,
                "eval_after_best_mate": moment.eval_after_best_mate,
                "winpct_before": moment.winpct_before,
                "winpct_after_played": moment.winpct_after_played,
                "winpct_after_best": moment.winpct_after_best,
                "winpct_loss": moment.winpct_loss,
                "tags_json": json.dumps(tags),
                "findability_score": moment.findability,
                "severity": moment.severity,
                "preferred_mode": moment.preferred_mode or "review",
                "kind": moment.kind,
                "opponent_swing": moment.opponent_swing,
                "moment_source": moment.source,
                "user_id": "local",
                "annotation_text": None,
            }
        )
    return moments, picked, out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--games",
        type=int,
        default=0,
        help="Limit to first N matched Morphy games (0 = all)",
    )
    parser.add_argument(
        "--cards-per-game",
        type=int,
        default=max(CARDS_PER_GAME, 6),
        help="Own-error + opportunity budget per game (default from config, min 6)",
    )
    parser.add_argument(
        "--clear-only",
        action="store_true",
        help="Write an empty Morphy deck and exit",
    )
    args = parser.parse_args()

    if args.clear_only:
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(
            json.dumps(
                {
                    "username": USERNAME,
                    "files": list(FILES),
                    "deck": {
                        "id": DEMO_DECK_ID,
                        "name": "Demo",
                        "created_at": CREATED.isoformat(),
                    },
                    "note": "Cleared — re-run without --clear-only to rebuild.",
                    "cards": [],
                },
                indent=2,
            )
            + "\n"
        )
        print(f"Cleared Morphy cards → {OUT}")
        return

    if not engine_available():
        raise SystemExit("Stockfish is not available; cannot bake the demo deck.")

    # Wipe seed first so a crashed rebuild doesn't leave stale Morphy cards.
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps(
            {
                "username": USERNAME,
                "files": list(FILES),
                "deck": {
                    "id": DEMO_DECK_ID,
                    "name": "Demo",
                    "created_at": CREATED.isoformat(),
                },
                "note": "Rebuild in progress…",
                "cards": [],
            },
            indent=2,
        )
        + "\n"
    )
    print(f"Cleared {OUT} — analyzing…")

    init_db()
    db = SessionLocal()
    tagger = get_tagger()
    cards: list[dict] = []
    kind_counts: dict[str, int] = {}
    sev_counts: dict[str, int] = {}
    try:
        for name in FILES:
            text = (SAMPLE_DIR / name).read_text()
            ingest = parse_pgn_for_player(text, USERNAME)
            if not ingest.games:
                raise SystemExit(f"{name}: no games for {USERNAME}")
            games = ingest.games
            if args.games and args.games > 0:
                games = games[: args.games]
            print(f"{name}: {len(games)} game(s) (of {len(ingest.games)} matched)")
            for gi, game in enumerate(games, start=1):
                try:
                    moments, picked, built = _analyze_game(
                        game, db, tagger, args.cards_per_game
                    )
                except EngineError as exc:
                    raise SystemExit(str(exc)) from exc
                cards.extend(built)
                for m in picked:
                    if m.side_to_move != ("w" if game.player_color == chess.WHITE else "b"):
                        continue
                    kind_counts[m.kind] = kind_counts.get(m.kind, 0) + 1
                    sev_counts[m.severity] = sev_counts.get(m.severity, 0) + 1
                white = (game.headers.get("White") or "").strip()
                black = (game.headers.get("Black") or "").strip()
                opp_n = sum(1 for m in picked if m.kind == "opportunity")
                own_n = sum(1 for m in picked if m.kind == "own")
                print(
                    f"  [{gi}/{len(games)}] {white} vs {black}: "
                    f"{len(moments)} moments → {len(picked)} kept "
                    f"(own={own_n} opp={opp_n}) | total cards {len(cards)}",
                    flush=True,
                )
    finally:
        db.close()

    if not cards:
        raise SystemExit("Analysis produced no cards.")

    for index, card in enumerate(cards, start=1):
        card["id"] = f"demo_{index:02d}"
        card["created_at"] = CREATED.isoformat()
        card["due_at"] = CREATED.isoformat()

    OUT.write_text(
        json.dumps(
            {
                "username": USERNAME,
                "files": list(FILES),
                "deck": {
                    "id": DEMO_DECK_ID,
                    "name": "Demo",
                    "created_at": CREATED.isoformat(),
                },
                "note": (
                    "Rebuilt via import path: own errors + Lichess-style cook positives."
                ),
                "cards": cards,
            },
            indent=2,
        )
        + "\n"
    )
    print(f"\nWrote {len(cards)} cards to {OUT}")
    print("by kind:", dict(sorted(kind_counts.items())))
    print("by severity:", dict(sorted(sev_counts.items())))
    cook_n = sum(1 for c in cards if c.get("moment_source") == "cook" or "cook" in c.get("tags_json", ""))
    print(f"cook-vetted positives: {cook_n}")


if __name__ == "__main__":
    main()
