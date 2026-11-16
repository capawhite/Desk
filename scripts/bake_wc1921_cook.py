#!/usr/bin/env python3
"""Bake World Championship 1921 (Capablanca–Lasker) curated cards.

Cook alone finds ~0 forced tactics in this positional match, so the bake uses
the same dual path as personal analysis:

  1. puzzle_cook (softened bars for historical games)
  2. detect (mistakes / swings for *both* colors)

Writes:
  - apps/api/app/seed/wc1921_cards.json
  - data/wc1921_cooked_puzzles.json
  - optional --relaxed-out for apps/puzzles seed

Resume-safe via data/wc1921_cook_checkpoint.json.

  ENGINE_MOVETIME_MS=1000 python scripts/bake_wc1921_cook.py --fresh
  ENGINE_MOVETIME_MS=1000 python scripts/bake_wc1921_cook.py --games 3
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, List, Optional

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

import chess  # noqa: E402
import chess.pgn  # noqa: E402

from app.db import SessionLocal, init_db  # noqa: E402
from app.engine.stockfish import analyze_fen, engine_available  # noqa: E402
from app.pipeline import puzzle_cook as puzzle_cook_mod  # noqa: E402
from app.pipeline.detect import (  # noqa: E402
    KeyMoment,
    build_moment,
    cooked_puzzle_to_moment,
    pick_top_moments,
)
from app.pipeline.puzzle_cook import CookedPuzzle, find_puzzles_in_game  # noqa: E402
from app.tagging import get_tagger  # noqa: E402

PGN = ROOT / "data" / "WorldChamp1921.pgn"
CHECKPOINT = ROOT / "data" / "wc1921_cook_checkpoint.json"
CARDS_OUT = ROOT / "apps" / "api" / "app" / "seed" / "wc1921_cards.json"
PUZZLES_OUT = ROOT / "data" / "wc1921_cooked_puzzles.json"
DEFAULT_RELAXED = ROOT / "apps" / "puzzles" / "data" / "seed" / "grc_wc1921.json"
CREATED = datetime.now(timezone.utc)
DECK_ID = "deck_wc1921"
CARD_PREFIX = "wc1921"
CARDS_PER_GAME = 3


def _apply_historical_cook_softening() -> None:
    """Capablanca–Lasker 1921 is positional; Morphy-default cook yields 0 puzzles."""
    puzzle_cook_mod.UNIQUE_WIN_CHANCES_GAP = 0.22
    puzzle_cook_mod.SWING_WIN_CHANCES = 0.35
    puzzle_cook_mod.BLUNDER_WIN_CHANCES = 0.15
    puzzle_cook_mod.MIN_ADVANTAGE_CP = 100
    puzzle_cook_mod.ALREADY_WINNING_CP = 550
    puzzle_cook_mod.UP_MATERIAL_THRESHOLD = 5
    puzzle_cook_mod.MILD_ADVANTAGE_ABORT_CP = 220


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

    themes = [puzzle.kind]
    goal = "mate" if puzzle.kind == "mate" else "win"
    if puzzle.kind == "mate":
        themes.extend(["mate", "mateIn1" if len(line) == 1 else "middlegame"])
    else:
        themes.append("middlegame")

    rating = 1100 + min(800, len(line) * 60) + (120 if puzzle.kind == "mate" else 0)
    if puzzle.cp != 999999999 and puzzle.cp > 500:
        rating += 80

    return {
        "id": f"grc-wc1921_{index:03d}",
        "start_fen": fen,
        "original_fen": original,
        "was_flipped": was_flipped,
        "goal": goal,
        "themes": themes,
        "rating": max(800, min(2200, rating)),
        "source": {
            "name": "wc1921-cook",
            "id": f"g{meta.get('game_index', index)}_p{puzzle.ply}",
            "event": meta.get("event"),
            "white": meta.get("white"),
            "black": meta.get("black"),
        },
        "tree": tree,
    }


def moment_to_card(
    moment: KeyMoment,
    index: int,
    meta: dict[str, str],
    tags: List[str],
) -> dict[str, Any]:
    tag_list = list(tags)
    if moment.severity and moment.severity not in tag_list:
        tag_list.insert(0, moment.severity)
    return {
        "source": "demo",
        "deck_id": DECK_ID,
        "job_id": None,
        "game_id": meta.get("site") or f"wc1921_g{meta.get('game_index', index)}",
        "white": meta.get("white") or "",
        "black": meta.get("black") or "",
        "result": meta.get("result"),
        "date": meta.get("date"),
        "event": meta.get("event"),
        "move_number": moment.move_number,
        "ply": moment.ply,
        "fen": moment.fen,
        "side_to_move": moment.side_to_move,
        "played_line_json": json.dumps(list(moment.played_line or [])),
        "best_line_json": json.dumps(list(moment.best_line or [])),
        "best_line": list(moment.best_line or []),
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
        "tags_json": json.dumps(tag_list),
        "findability_score": moment.findability,
        "severity": moment.severity,
        "preferred_mode": moment.preferred_mode or "review",
        "user_id": "local",
        "annotation_text": None,
        "id": f"{CARD_PREFIX}_{index:03d}",
        "created_at": CREATED.isoformat(),
        "due_at": CREATED.isoformat(),
    }


def load_checkpoint() -> dict[str, Any]:
    if not CHECKPOINT.is_file():
        return {"next_index": 0, "games": []}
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
            moves: list[chess.Move] = []
            try:
                for move in game.mainline_moves():
                    moves.append(move)
            except Exception:
                idx += 1
                continue
            yield idx, headers, game.board(), moves
            idx += 1


def _analyze_game_moments(
    root: chess.Board,
    moves: list[chess.Move],
    analyze,
) -> tuple[list[KeyMoment], list[CookedPuzzle]]:
    """Detect (both colors) + cook for one game."""
    befores: list[str] = []
    analyses = []
    board = root.copy(stack=False)
    for move in moves:
        befores.append(board.fen())
        analyses.append(analyze(board.fen()))
        board.push(move)
    final_fen = board.fen()
    final_analysis = analyze(final_fen) if moves else None

    def after_at(ply: int):
        if ply + 1 < len(analyses):
            return analyses[ply + 1]
        return final_analysis

    moments: list[KeyMoment] = []
    for ply, played in enumerate(moves):
        before = analyses[ply]
        after_played = after_at(ply)
        if after_played is None:
            continue
        board_before = chess.Board(befores[ply])
        moment = build_moment(
            board_before,
            before,
            after_played,
            played,
            ply,
            min_severity="inaccuracy",
            min_before=8.0,
            max_after_played=92.0,
            min_findability=0.10,
        )
        if moment:
            moments.append(moment)

    cooked = find_puzzles_in_game(
        root.fen(),
        moves,
        analyze,
        max_puzzles=CARDS_PER_GAME,
        allow_mate_in_one=True,
        min_player_plies=2,
    )
    for puzzle in cooked:
        for color in (chess.WHITE, chess.BLACK):
            cook_moment = cooked_puzzle_to_moment(puzzle, player_color=color)
            if cook_moment:
                moments.append(cook_moment)
                break

    return moments, cooked


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pgn", type=Path, default=PGN)
    parser.add_argument("--games", type=int, default=0, help="Limit games (0 = all)")
    parser.add_argument("--max-per-game", type=int, default=CARDS_PER_GAME)
    parser.add_argument("--relaxed-out", type=Path, default=DEFAULT_RELAXED)
    parser.add_argument("--fresh", action="store_true", help="Ignore checkpoint")
    args = parser.parse_args()

    if not engine_available():
        print("Stockfish not available", file=sys.stderr)
        return 1
    if not args.pgn.is_file():
        print(f"Missing PGN: {args.pgn}", file=sys.stderr)
        return 1

    _apply_historical_cook_softening()
    print(
        "Bake mode: cook (soft) + detect both colors "
        f"(gap={puzzle_cook_mod.UNIQUE_WIN_CHANCES_GAP}, "
        f"swing={puzzle_cook_mod.SWING_WIN_CHANCES})",
        flush=True,
    )

    init_db()
    db = SessionLocal()
    tagger = get_tagger()
    state = {"next_index": 0, "games": []} if args.fresh else load_checkpoint()
    game_rows: list[dict[str, Any]] = list(state.get("games") or [])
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
            moments, cooked = _analyze_game_moments(root, moves, analyze)
            picked = pick_top_moments(moments, args.max_per_game)
            print(
                f"  moments={len(moments)} cooked={len(cooked)} kept={len(picked)} "
                f"[{', '.join(m.severity for m in picked) or 'none'}]",
                flush=True,
            )
            game_rows.append(
                {
                    "meta": meta,
                    "cooked": [
                        {
                            "fen": p.fen,
                            "moves": list(p.moves),
                            "cp": p.cp,
                            "ply": p.ply,
                            "kind": p.kind,
                        }
                        for p in cooked
                    ],
                    "moments": [
                        {
                            "fen": m.fen,
                            "side_to_move": m.side_to_move,
                            "ply": m.ply,
                            "move_number": m.move_number,
                            "played_uci": m.played_uci,
                            "best_line": list(m.best_line),
                            "played_line": list(m.played_line),
                            "eval_before_cp": m.eval_before_cp,
                            "eval_before_mate": m.eval_before_mate,
                            "eval_after_played_cp": m.eval_after_played_cp,
                            "eval_after_played_mate": m.eval_after_played_mate,
                            "eval_after_best_cp": m.eval_after_best_cp,
                            "eval_after_best_mate": m.eval_after_best_mate,
                            "winpct_before": m.winpct_before,
                            "winpct_after_played": m.winpct_after_played,
                            "winpct_after_best": m.winpct_after_best,
                            "winpct_loss": m.winpct_loss,
                            "severity": m.severity,
                            "findability": m.findability,
                            "multipv_gap": m.multipv_gap,
                            "kind": m.kind,
                            "preferred_mode": m.preferred_mode,
                            "opponent_swing": m.opponent_swing,
                            "source": m.source,
                        }
                        for m in picked
                    ],
                }
            )
            state = {"next_index": idx + 1, "games": game_rows}
            save_checkpoint(state)
    finally:
        db.close()

    seen_fen: set[str] = set()
    relaxed: list[dict[str, Any]] = []
    cards: list[dict[str, Any]] = []

    for row in game_rows:
        meta = row.get("meta") or {}
        for raw_p in row.get("cooked") or []:
            key = " ".join(raw_p["fen"].split()[:4])
            if key in seen_fen:
                continue
            cooked = CookedPuzzle(
                fen=raw_p["fen"],
                moves=tuple(raw_p["moves"]),
                cp=int(raw_p["cp"]),
                ply=int(raw_p["ply"]),
                kind=str(raw_p["kind"]),
            )
            puzzle = cooked_to_relaxed(cooked, len(relaxed) + 1, meta)
            if puzzle is None:
                continue
            seen_fen.add(key)
            relaxed.append(puzzle)

        for raw_m in row.get("moments") or []:
            key = " ".join(raw_m["fen"].split()[:4]) + f"|{raw_m.get('ply')}"
            if key in seen_fen:
                continue
            seen_fen.add(key)
            moment = KeyMoment(
                fen=raw_m["fen"],
                side_to_move=raw_m["side_to_move"],
                ply=int(raw_m["ply"]),
                move_number=int(raw_m["move_number"]),
                played_uci=raw_m["played_uci"],
                best_line=list(raw_m["best_line"] or []),
                played_line=list(raw_m["played_line"] or []),
                eval_before_cp=raw_m.get("eval_before_cp"),
                eval_before_mate=raw_m.get("eval_before_mate"),
                eval_after_played_cp=raw_m.get("eval_after_played_cp"),
                eval_after_played_mate=raw_m.get("eval_after_played_mate"),
                eval_after_best_cp=raw_m.get("eval_after_best_cp"),
                eval_after_best_mate=raw_m.get("eval_after_best_mate"),
                winpct_before=float(raw_m["winpct_before"]),
                winpct_after_played=float(raw_m["winpct_after_played"]),
                winpct_after_best=float(raw_m["winpct_after_best"]),
                winpct_loss=float(raw_m["winpct_loss"]),
                severity=str(raw_m["severity"]),
                findability=float(raw_m["findability"]),
                multipv_gap=float(raw_m.get("multipv_gap") or 0.0),
                kind=str(raw_m.get("kind") or "own"),
                preferred_mode=raw_m.get("preferred_mode") or "review",
                opponent_swing=float(raw_m.get("opponent_swing") or 0.0),
                source=str(raw_m.get("source") or "detect"),
            )
            tags = tagger.tag(moment.fen, moment.best_line, moment)
            cards.append(moment_to_card(moment, len(cards) + 1, meta, tags))

    PUZZLES_OUT.parent.mkdir(parents=True, exist_ok=True)
    PUZZLES_OUT.write_text(json.dumps(relaxed, indent=2) + "\n", encoding="utf-8")
    args.relaxed_out.parent.mkdir(parents=True, exist_ok=True)
    args.relaxed_out.write_text(json.dumps(relaxed, indent=2) + "\n", encoding="utf-8")

    CARDS_OUT.parent.mkdir(parents=True, exist_ok=True)
    CARDS_OUT.write_text(
        json.dumps(
            {
                "username": "World Championship 1921",
                "files": [str(args.pgn.name)],
                "deck": {
                    "id": DECK_ID,
                    "name": "World Championship 1921",
                    "created_at": CREATED.isoformat(),
                },
                "note": (
                    "Cook + detect (both colors). Pure cook is empty on this positional match; "
                    "detect supplies study cards from Capablanca–Lasker Havana 1921."
                ),
                "cards": cards,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    print(f"\nGames scanned through index {state.get('next_index')} (file has ~{total_games} readable)")
    print(f"Cooked relaxed puzzles: {len(relaxed)} → {PUZZLES_OUT}")
    print(f"Curated cards:          {len(cards)} → {CARDS_OUT}")
    return 0 if cards else 2


if __name__ == "__main__":
    raise SystemExit(main())
