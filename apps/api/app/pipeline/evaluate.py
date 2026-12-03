"""Classify a Test Yourself attempt against the card's stored lines.

Best/played moves are fixed when the card is created — no Stockfish here.
Play vs engine / Analyze remain available for deeper doubt-checking.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from enum import Enum
from typing import List, Optional

import chess
from sqlalchemy.orm import Session

from app.models import Card


class Classification(str, Enum):
    BEST = "BEST"
    EQUIVALENT = "EQUIVALENT"  # retained for API compat; no longer assigned
    REPEATED_MISTAKE = "REPEATED_MISTAKE"
    NEW_MOVE = "NEW_MOVE"


@dataclass
class LineStepScore:
    uci: str
    score_cp: Optional[int]
    score_mate: Optional[int]
    winpct: Optional[float]


@dataclass
class EvaluateResult:
    classification: Classification
    uci: str
    best_uci: Optional[str]
    played_uci: Optional[str]
    winpct_after_attempt: Optional[float]
    winpct_after_best: Optional[float]
    from_cache: bool
    engine: bool
    line_scores: List[LineStepScore] = field(default_factory=list)


def classify_move(card: Card, uci: str, db: Optional[Session] = None) -> EvaluateResult:
    """Grade against stored best_line / played_line only (`db` unused; kept for call sites)."""
    del db  # no engine / fen cache on this path
    uci = uci.strip().lower()
    board = chess.Board(card.fen)
    try:
        move = chess.Move.from_uci(uci)
    except ValueError as exc:
        raise ValueError(f"Invalid UCI move: {uci}") from exc
    if move not in board.legal_moves:
        raise ValueError(f"Illegal move in this position: {uci}")

    best_line = json.loads(card.best_line_json or "[]")
    played_line = json.loads(card.played_line_json or "[]")
    best_uci = best_line[0] if best_line else None
    played_uci = played_line[0] if played_line else None

    # Best first: when the game move was also best, that play is success.
    if best_uci and uci == best_uci.lower():
        return EvaluateResult(
            classification=Classification.BEST,
            uci=uci,
            best_uci=best_uci,
            played_uci=played_uci,
            winpct_after_attempt=card.winpct_after_best,
            winpct_after_best=card.winpct_after_best,
            from_cache=False,
            engine=False,
            line_scores=[],
        )

    if played_uci and uci == played_uci.lower():
        return EvaluateResult(
            classification=Classification.REPEATED_MISTAKE,
            uci=uci,
            best_uci=best_uci,
            played_uci=played_uci,
            winpct_after_attempt=card.winpct_after_played,
            winpct_after_best=card.winpct_after_best,
            from_cache=False,
            engine=False,
            line_scores=[],
        )

    return EvaluateResult(
        classification=Classification.NEW_MOVE,
        uci=uci,
        best_uci=best_uci,
        played_uci=played_uci,
        winpct_after_attempt=None,
        winpct_after_best=card.winpct_after_best,
        from_cache=False,
        engine=False,
        line_scores=[],
    )
