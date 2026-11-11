"""Convert Game Review Cards flashcards into Relaxed seed puzzles.

Mirrors web cardToPuzzle: FEN + best_line UCI → White-to-move linear tree.

  python apps/puzzles/backend/scripts/import_grc_cards.py
  python apps/puzzles/backend/scripts/import_grc_cards.py --cards /path/to/demo_cards.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import chess

ROOT = Path(__file__).resolve().parents[2]
DESK_ROOT = ROOT.parents[1]  # apps/puzzles → repo root
DEFAULT_OUT = ROOT / "data" / "seed" / "grc_morphy.json"
DEFAULT_CARDS = DESK_ROOT / "apps" / "api" / "app" / "seed" / "demo_cards.json"


def _parse_json_list(raw: Any) -> list[Any]:
    if raw is None:
        return []
    if isinstance(raw, list):
        return raw
    if isinstance(raw, str):
        return json.loads(raw)
    return []


def _infer_goal(tags: list[str]) -> str:
    lowered = {t.lower() for t in tags}
    if any("mate" in t for t in lowered):
        return "mate"
    return "win"


def _uci_line_to_tree(board: chess.Board, ucis: list[str]) -> list[dict[str, Any]]:
    if not ucis:
        return []
    uci = ucis[0]
    move = chess.Move.from_uci(uci)
    if move not in board.legal_moves:
        raise ValueError(f"illegal {uci} in {board.fen()}")
    san = board.san(move)
    board.push(move)
    kids = _uci_line_to_tree(board, ucis[1:])
    board.pop()
    return [{"uci": uci, "san": san, "is_solution": True, "children": kids}]


def _flip_uci(uci: str) -> str:
    move = chess.Move.from_uci(uci)
    flipped = chess.Move(
        chess.square_mirror(move.from_square),
        chess.square_mirror(move.to_square),
        promotion=move.promotion,
    )
    return flipped.uci()


def _is_puzzle_worthy(card: dict[str, Any], best: list[str], tags: list[str]) -> bool:
    """Skip study-only / trivial cards (excellents, one-move hangers).

    Mirrors Desk `pipeline.puzzle_filter` (kept local so this script
    runs without importing the other repo).
    """
    sev = str(card.get("severity") or "").lower().strip()
    if sev not in {"mistake", "blunder", "brilliant"}:
        return False
    mate = any("mate" in t.lower() for t in tags)
    try:
        find = float(card["findability_score"]) if card.get("findability_score") is not None else None
    except (TypeError, ValueError):
        find = None
    if len(best) < 3 and not mate:
        sharp = len(best) >= 2 and sev in {"blunder", "brilliant"} and (find is None or find >= 0.5)
        if not sharp:
            return False
    if find is not None and find < 0.35:
        return False
    if sev in {"mistake", "blunder"}:
        try:
            loss = float(card["winpct_loss"]) if card.get("winpct_loss") is not None else None
        except (TypeError, ValueError):
            loss = None
        if loss is not None and loss < 15.0:
            return False
        try:
            before = float(card["winpct_before"]) if card.get("winpct_before") is not None else None
        except (TypeError, ValueError):
            before = None
        if before is not None and before > 85.0 and not mate:
            return False
    trivial = {"hangingpiece", "hanging_piece", "capture", "quietmove", "quiet_move", "opening", "excellent", "good"}
    lowered = {t.lower() for t in tags}
    if lowered & trivial and len(best) <= 2 and not mate and (find is None or find < 0.55):
        return False
    return True


def _puzzle_rating(card: dict[str, Any], best: list[str], tags: list[str]) -> int | None:
    """Map swing + length into a rough rating band (not raw findability 0/1)."""
    try:
        loss = float(card["winpct_loss"]) if card.get("winpct_loss") is not None else 20.0
    except (TypeError, ValueError):
        loss = 20.0
    try:
        find = float(card["findability_score"]) if card.get("findability_score") is not None else 0.4
    except (TypeError, ValueError):
        find = 0.4
    mate = any("mate" in t.lower() for t in tags)
    base = 900 + int(loss * 12) + int(find * 400) + max(0, len(best) - 2) * 40
    if mate:
        base += 80
    return max(600, min(2200, base))


def card_to_puzzle(card: dict[str, Any]) -> dict[str, Any] | None:
    best = [u for u in _parse_json_list(card.get("best_line_json") or card.get("best_line")) if isinstance(u, str) and len(u) >= 4]
    if not best:
        return None
    fen = card.get("fen")
    if not isinstance(fen, str):
        return None
    tags = [str(t) for t in _parse_json_list(card.get("tags_json") or card.get("tags"))]
    if not _is_puzzle_worthy(card, best, tags):
        return None
    card_id = str(card.get("id") or "")
    if not card_id:
        return None

    original = fen
    line = best
    was_flipped = False
    try:
        board = chess.Board(fen)
    except ValueError:
        return None
    if board.turn == chess.BLACK:
        fen = board.mirror().fen()
        line = [_flip_uci(u) for u in best]
        was_flipped = True
        board = chess.Board(fen)
        if board.turn != chess.WHITE:
            return None

    try:
        tree = _uci_line_to_tree(board, line)
    except (ValueError, chess.InvalidMoveError, chess.IllegalMoveError):
        return None
    if not tree:
        return None

    return {
        "id": f"grc-{card_id}",
        "start_fen": fen,
        "original_fen": original,
        "was_flipped": was_flipped,
        "goal": _infer_goal(tags),
        "themes": tags,
        "rating": _puzzle_rating(card, line, tags),
        "source": {"name": "game-review-cards", "id": card_id},
        "tree": tree,
    }


def load_cards(path: Path) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, list):
        return [c for c in data if isinstance(c, dict)]
    if isinstance(data, dict):
        cards = data.get("cards") or []
        return [c for c in cards if isinstance(c, dict)]
    raise SystemExit(f"Unsupported cards file shape: {path}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cards", type=Path, default=DEFAULT_CARDS, help="GRC demo_cards.json or deck export")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="Output puzzle JSON array")
    args = parser.parse_args()

    if not args.cards.is_file():
        print(f"Cards file not found: {args.cards}", file=sys.stderr)
        return 1

    cards = load_cards(args.cards)
    puzzles: list[dict[str, Any]] = []
    skipped = 0
    seen_fen: set[str] = set()
    for card in cards:
        puzzle = card_to_puzzle(card)
        if puzzle is None:
            skipped += 1
            continue
        key = " ".join(puzzle["start_fen"].split()[:4])
        if key in seen_fen:
            skipped += 1
            continue
        seen_fen.add(key)
        puzzles.append(puzzle)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(puzzles, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(puzzles)} puzzles → {args.out} (skipped {skipped} of {len(cards)} cards)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
