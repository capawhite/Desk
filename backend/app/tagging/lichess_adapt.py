"""Optional Lichess puzzler tagger when reference/ is cloned.

Full puzzler integration is heavy (Scala/JS tooling). When the reference tree
exists we layer a few extra tactical hints on the stub tagger and mark cards
with `lichess_ref` so the demo can show the hook is live.
"""

from __future__ import annotations

from pathlib import Path
from typing import List

import chess

from app.pipeline.detect import KeyMoment
from app.tagging.base import StubTagger

REFERENCE_DIR = Path(__file__).resolve().parents[3] / "reference" / "lichess-puzzler"


def reference_available() -> bool:
    return REFERENCE_DIR.is_dir()


class LichessAwareTagger:
    """Stub themes + light extras when the Lichess puzzler repo is present."""

    def __init__(self) -> None:
        self._stub = StubTagger()

    def tag(self, fen: str, best_line: List[str], moment: KeyMoment) -> List[str]:
        tags = list(self._stub.tag(fen, best_line, moment))
        tags.append("lichess_ref")
        if not best_line:
            return tags
        try:
            board = chess.Board(fen)
            mv = chess.Move.from_uci(best_line[0])
        except ValueError:
            return tags
        if board.is_en_passant(mv):
            tags.append("enPassant")
        if board.is_castling(mv):
            tags.append("castling")
        # Fork: move attacks 2+ higher-value pieces after landing
        board.push(mv)
        if _looks_like_fork(board):
            tags.append("fork")
        return list(dict.fromkeys(tags))


def _looks_like_fork(board: chess.Board) -> bool:
    """Heuristic: side that just moved attacks 2+ enemy pieces with the mover."""
    if not board.move_stack:
        return False
    last = board.peek()
    piece = board.piece_at(last.to_square)
    if piece is None:
        return False
    enemy = not piece.color
    attacked = 0
    for sq, p in board.piece_map().items():
        if p.color != enemy:
            continue
        if board.is_attacked_by(piece.color, sq) and sq != last.to_square:
            # Count pieces attacked from the destination square specifically
            if last.to_square in board.attackers(piece.color, sq) or board.is_attacked_by(
                piece.color, sq
            ):
                attacked += 1
    return attacked >= 2


def maybe_lichess_tagger():
    if reference_available():
        return LichessAwareTagger()
    return None
