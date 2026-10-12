"""Theme tags from the Lichess puzzle tagger (ornicar/lichess-puzzler).

The clone lives in reference/lichess-puzzler (gitignored). Its tagger expects a
puzzle whose first move is the opponent's move and whose later odd plies are
the solution. Our cards start with the player to move, so we insert a null
move in front of the best line and then call cook.cook().
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import List, Optional

import chess
from chess import Move
from chess.pgn import Game

from app.pipeline.detect import KeyMoment
from app.tagging.base import StubTagger

REFERENCE_DIR = Path(__file__).resolve().parents[3] / "reference" / "lichess-puzzler"
TAGGER_DIR = REFERENCE_DIR / "tagger"

# Every card would otherwise get one of these. They describe length or eval, not the tactic.
_SKIP = {
    "oneMove",
    "short",
    "long",
    "veryLong",
    "equality",
    "advantage",
    "crushing",
}

# Tags our own motif detector used before the Lichess tagger was wired up.
_HOMEMADE_MOTIFS = {"pin", "fork", "skewer", "discoveredAttack"}


def reference_available() -> bool:
    return (TAGGER_DIR / "cook.py").is_file()


def _cook():
    if str(TAGGER_DIR) not in sys.path:
        sys.path.insert(0, str(TAGGER_DIR))
    import cook

    cook.logger.setLevel(40)
    return cook


def lichess_themes(fen: str, best_line: List[str], cp: Optional[int] = None) -> List[str]:
    """Return Lichess puzzle themes for the best line from this position."""
    if not best_line or not reference_available():
        return []
    try:
        cook = _cook()
        from model import Puzzle

        board = chess.Board(fen)
        board.turn = not board.turn
        node = Game.from_board(board)
        node = node.add_main_variation(Move.null())
        for uci in best_line:
            node = node.add_main_variation(Move.from_uci(uci))
        puzzle = Puzzle("card", node.game(), int(cp or 0))
        themes = cook.cook(puzzle)
    except Exception:
        return []
    return [theme for theme in themes if theme not in _SKIP]


class LichessAwareTagger:
    """Situation tags from the stub, tactic themes from the Lichess tagger."""

    def __init__(self) -> None:
        self._stub = StubTagger()

    def tag(self, fen: str, best_line: List[str], moment: KeyMoment) -> List[str]:
        tags = [theme for theme in self._stub.tag(fen, best_line, moment) if theme not in _HOMEMADE_MOTIFS]
        cp = moment.eval_before_cp
        if moment.eval_before_mate:
            cp = 100000 if moment.eval_before_mate > 0 else -100000
        tags.extend(lichess_themes(fen, best_line, cp))
        return list(dict.fromkeys(tags))


def maybe_lichess_tagger():
    if reference_available():
        return LichessAwareTagger()
    return None
