#!/usr/bin/env python3
"""Bake Morphy + WC1921 Review seeds with the current card generator.

  TACTICS_DEPTH=12 python scripts/bake_tactics_seeds.py --pack both
  TACTICS_DEPTH=8 python scripts/bake_tactics_seeds.py --pack morphy --games 5
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

import chess  # noqa: E402
import chess.pgn  # noqa: E402

from app.config import (  # noqa: E402
    CARDS_PER_GAME,
    TACTICS_DEPTH,
    TACTICS_EVEN_CP,
    TACTICS_STRICT,
    TACTICS_WIN_CP,
)
from app.engine.stockfish import engine_available, shutdown_engine  # noqa: E402
from app.pipeline.detect import KeyMoment  # noqa: E402
from app.pipeline.tactics_gen import board_key, find_cards_in_game  # noqa: E402
from app.tagging import get_tagger  # noqa: E402

CREATED = datetime.now(timezone.utc)


def _headers(game: chess.pgn.Game) -> dict[str, str]:
    return {k: game.headers.get(k, "") for k in ("White", "Black", "Result", "Event", "Date", "Site")}


def _player_colors(game: chess.pgn.Game, name_substr: str | None) -> list[chess.Color]:
    """Colors to extract cards for. `None` / `*` → both sides (WC match packs)."""
    if not name_substr or name_substr.strip() in ("*", "both", "any"):
        return [chess.WHITE, chess.BLACK]
    needle = name_substr.lower()
    out: list[chess.Color] = []
    if needle in (game.headers.get("White") or "").lower():
        out.append(chess.WHITE)
    if needle in (game.headers.get("Black") or "").lower():
        out.append(chess.BLACK)
    return out


def _card_from_moment(
    moment: KeyMoment,
    *,
    index: int,
    deck_id: str,
    meta: dict[str, str],
    tags: list[str],
) -> dict[str, Any]:
    return {
        "id": f"{deck_id.replace('deck_', '')}_{index:03d}",
        "user_id": "local",
        "source": "demo",
        "deck_id": deck_id,
        "job_id": None,
        "white": meta.get("White") or None,
        "black": meta.get("Black") or None,
        "result": meta.get("Result") or None,
        "event": meta.get("Event") or None,
        "date": meta.get("Date") or None,
        "move_number": moment.move_number,
        "ply": moment.ply,
        "fen": moment.fen,
        "side_to_move": moment.side_to_move,
        "played_line_json": json.dumps(moment.played_line),
        "best_line_json": json.dumps(moment.best_line),
        "best_line": moment.best_line,
        "severity": moment.severity,
        "tags_json": json.dumps(tags),
        "preferred_mode": moment.preferred_mode or "review",
        "findability_score": moment.findability,
        "winpct_loss": moment.winpct_loss,
        "winpct_before": moment.winpct_before,
        "winpct_after_played": moment.winpct_after_played,
        "winpct_after_best": moment.winpct_after_best,
        "created_at": CREATED.isoformat(),
        "due_at": CREATED.isoformat(),
    }


def bake_pack(
    *,
    pgn_path: Path,
    player_name: str | None,
    deck_id: str,
    deck_name: str,
    description: str,
    out_path: Path,
    max_games: int | None,
    max_cards: int,
) -> int:
    if not pgn_path.is_file():
        raise SystemExit(f"missing PGN: {pgn_path}")
    if not engine_available():
        raise SystemExit("Stockfish not available")

    tagger = get_tagger()
    cards: list[dict[str, Any]] = []
    seen_boards: set[str] = set()
    games_done = 0

    with pgn_path.open(encoding="utf-8", errors="replace") as fh:
        while True:
            if max_games is not None and games_done >= max_games:
                break
            if len(cards) >= max_cards:
                break
            game = chess.pgn.read_game(fh)
            if game is None:
                break
            colors = _player_colors(game, player_name)
            if not colors:
                continue
            games_done += 1
            board = game.board()
            moves = [node.move for node in game.mainline() if node.move]
            print(
                f"[{deck_id}] game {games_done} {game.headers.get('White')} vs "
                f"{game.headers.get('Black')} plies={len(moves)} colors={len(colors)} "
                f"cards={len(cards)}",
                flush=True,
            )
            meta = _headers(game)

            for color in colors:
                if len(cards) >= max_cards:
                    break
                room = max_cards - len(cards)
                moments = find_cards_in_game(
                    board.fen(),
                    moves,
                    player_color=color,
                    depth=TACTICS_DEPTH,
                    strict=TACTICS_STRICT,
                    max_cards=min(CARDS_PER_GAME, room),
                    win_cp=TACTICS_WIN_CP,
                    even_cp=TACTICS_EVEN_CP,
                    include_own_errors=True,
                )
                for moment in moments:
                    key = board_key(moment.fen)
                    if key in seen_boards:
                        continue
                    seen_boards.add(key)
                    tags = tagger.tag(moment.fen, moment.best_line, moment)
                    cards.append(
                        _card_from_moment(
                            moment,
                            index=len(cards) + 1,
                            deck_id=deck_id,
                            meta=meta,
                            tags=tags,
                        )
                    )
                    if len(cards) >= max_cards:
                        break

    payload = {
        "deck": {
            "id": deck_id,
            "name": deck_name,
            "description": description,
            "card_count": len(cards),
        },
        "cards": cards,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(cards)} cards → {out_path}", flush=True)
    return len(cards)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", choices=("morphy", "wc1921", "both"), default="both")
    ap.add_argument("--games", type=int, default=None, help="Max games per pack (smoke)")
    ap.add_argument("--max-cards", type=int, default=40)
    args = ap.parse_args()

    try:
        if args.pack in ("morphy", "both"):
            bake_pack(
                pgn_path=ROOT / "data" / "Morphy.pgn",
                player_name="Morphy",
                deck_id="deck_demo",
                deck_name="Morphy classics",
                description="Mistakes and tactics from Paul Morphy’s games.",
                out_path=ROOT / "apps" / "api" / "app" / "seed" / "demo_cards.json",
                max_games=args.games,
                max_cards=args.max_cards,
            )
        if args.pack in ("wc1921", "both"):
            bake_pack(
                pgn_path=ROOT / "data" / "WorldChamp1921.pgn",
                player_name="*",  # both sides — positional match, thin yield
                deck_id="deck_wc1921",
                deck_name="World Championship 1921",
                description="Mistakes and tactics from Capablanca–Lasker, Havana 1921.",
                out_path=ROOT / "apps" / "api" / "app" / "seed" / "wc1921_cards.json",
                max_games=args.games,
                max_cards=args.max_cards,
            )
    finally:
        shutdown_engine()


if __name__ == "__main__":
    main()
