#!/usr/bin/env python3
"""Analyze the sample games once and write the baked demo deck.

The JSON is what every visitor sees. Re-run this only when the sample
games or the detector change, then commit apps/api/app/seed/demo_cards.json.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

import chess  # noqa: E402

from app.config import (  # noqa: E402
    MAX_WINPCT_AFTER_PLAYED,
    MIN_CARD_SEVERITY,
    MIN_FINDABILITY,
    MIN_WINPCT_BEFORE,
)
from app.db import SessionLocal, init_db  # noqa: E402
from app.engine.stockfish import EngineError, analyze_fen, engine_available  # noqa: E402
from app.pipeline.detect import build_moment, pick_top_moments  # noqa: E402
from app.pipeline.ingest import parse_pgn_for_player  # noqa: E402
from app.tagging import get_tagger  # noqa: E402

SAMPLE_DIR = ROOT / "sample_data"
OUT = ROOT / "apps" / "api" / "app" / "seed" / "demo_cards.json"
# Cards are Morphy's moves only, so the board and the win% are from his side.
USERNAME = "Morphy, Paul"
FILES = ("demo_games.pgn",)
# Keep several moments from each game so the public deck is a real pile.
DEMO_CARDS_PER_GAME = 6
DEMO_DECK_ID = "deck_demo"
CREATED = datetime(2026, 1, 16, tzinfo=timezone.utc)


def main() -> None:
    if not engine_available():
        raise SystemExit("Stockfish is not available; cannot bake the demo deck.")
    init_db()
    db = SessionLocal()
    tagger = get_tagger()
    cards = []
    try:
        for name in FILES:
            text = (SAMPLE_DIR / name).read_text()
            ingest = parse_pgn_for_player(text, USERNAME)
            if not ingest.games:
                raise SystemExit(f"{name}: no games for {USERNAME}")
            for game in ingest.games:
                board = game.board_root.copy(stack=False)
                moments = []
                for ply, move in enumerate(game.moves):
                    if board.turn == game.player_color:
                        fen = board.fen()
                        before = analyze_fen(fen, db)
                        after_board = board.copy(stack=False)
                        after_board.push(move)
                        after_played = analyze_fen(after_board.fen(), db)
                        moment = build_moment(
                            chess.Board(fen),
                            before,
                            after_played,
                            move,
                            ply,
                            min_severity=MIN_CARD_SEVERITY,
                            min_before=MIN_WINPCT_BEFORE,
                            max_after_played=MAX_WINPCT_AFTER_PLAYED,
                            min_findability=MIN_FINDABILITY,
                        )
                        if moment:
                            moments.append(moment)
                    board.push(move)
                picked = pick_top_moments(moments, DEMO_CARDS_PER_GAME)
                print(f"{name} game {game.index}: {len(moments)} moments, keeping {len(picked)}")
                morphy_side = "w" if game.player_color == chess.WHITE else "b"
                for moment in picked:
                    if moment.side_to_move != morphy_side:
                        raise SystemExit(
                            f"{name} game {game.index}: card is not from Morphy's side"
                        )
                    tags = tagger.tag(moment.fen, moment.best_line, moment)
                    tags = tagger.tag(moment.fen, moment.best_line, moment)
                    cards.append(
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
                            "preferred_mode": "review",
                            "user_id": "local",
                            "annotation_text": None,
                        }
                    )
    except EngineError as exc:
        raise SystemExit(str(exc)) from exc
    finally:
        db.close()

    if not cards:
        raise SystemExit("Analysis produced no cards.")

    for index, card in enumerate(cards, start=1):
        card["id"] = f"demo_{index:02d}"
        card["created_at"] = CREATED.isoformat()
        card["due_at"] = CREATED.isoformat()

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps(
            {
                "username": USERNAME,
                "files": list(FILES),
                "deck": {"id": DEMO_DECK_ID, "name": "Demo", "created_at": CREATED.isoformat()},
                "cards": cards,
            },
            indent=2,
        )
        + "\n"
    )
    print(f"Wrote {len(cards)} cards to {OUT}")


if __name__ == "__main__":
    main()
