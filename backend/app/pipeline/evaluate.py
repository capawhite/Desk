"""Classify a player's Practice-mode attempt against the card."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from enum import Enum
from typing import List, Optional

import chess
from sqlalchemy.orm import Session

from app.config import EQUIVALENT_WINPCT_DELTA
from app.engine.stockfish import EngineError, analyze_fen
from app.models import Card
from app.pipeline.winpct import score_to_winpct


class Classification(str, Enum):
    BEST = "BEST"
    EQUIVALENT = "EQUIVALENT"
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


def score_best_line(card: Card, db: Optional[Session] = None) -> List[LineStepScore]:
    """Engine score after each move of the best line, from the card player's POV."""
    line = json.loads(card.best_line_json or "[]")
    if not line:
        return []
    try:
        board = chess.Board(card.fen)
    except ValueError:
        return []
    player = board.turn
    scores: List[LineStepScore] = []
    for uci in line:
        try:
            move = chess.Move.from_uci(uci)
        except ValueError:
            scores.append(LineStepScore(uci=uci, score_cp=None, score_mate=None, winpct=None))
            continue
        if move not in board.legal_moves:
            scores.append(LineStepScore(uci=uci, score_cp=None, score_mate=None, winpct=None))
            break
        board.push(move)
        try:
            # Short search: enough for a display eval while stepping the line.
            analysis = analyze_fen(board.fen(), db, multipv=1, movetime_ms=120)
            top = analysis.lines[0] if analysis.lines else None
        except EngineError:
            scores.append(LineStepScore(uci=uci, score_cp=None, score_mate=None, winpct=None))
            continue
        if top is None:
            scores.append(LineStepScore(uci=uci, score_cp=None, score_mate=None, winpct=None))
            continue
        if board.turn == player:
            cp, mate = top.score_cp, top.score_mate
            winpct = score_to_winpct(cp, mate)
        else:
            cp = -top.score_cp if top.score_cp is not None else None
            mate = -top.score_mate if top.score_mate is not None else None
            winpct = 100.0 - score_to_winpct(top.score_cp, top.score_mate)
        scores.append(LineStepScore(uci=uci, score_cp=cp, score_mate=mate, winpct=winpct))
    return scores


def classify_move(card: Card, uci: str, db: Optional[Session] = None) -> EvaluateResult:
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

    # Unit tests call without a DB; skip the line eval there so they stay offline-fast.
    line_scores = score_best_line(card, db) if db is not None else []

    # Best first: when the game move was also best (excellent/brilliant), that play is success.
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
            line_scores=line_scores,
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
            line_scores=line_scores,
        )

    winpct_best = card.winpct_after_best
    from_cache = False
    engine = False

    # Score the attempt (and best if missing) via engine + fen cache.
    board.push(move)
    try:
        analysis = analyze_fen(board.fen(), db)
        engine = True
        from_cache = analysis.from_cache
        top = analysis.lines[0] if analysis.lines else None
        # Score is POV of side to move after the attempt — flip to player's POV.
        if top is None:
            winpct_attempt = 50.0
        else:
            raw = score_to_winpct(top.score_cp, top.score_mate)
            # After player's move, it's opponent to move; POV in analyze is opponent.
            # Player's win% ≈ 100 - opponent win%.
            winpct_attempt = 100.0 - raw
    except EngineError:
        # Fallback without engine: treat as NEW_MOVE if not best/played.
        return EvaluateResult(
            classification=Classification.NEW_MOVE,
            uci=uci,
            best_uci=best_uci,
            played_uci=played_uci,
            winpct_after_attempt=None,
            winpct_after_best=winpct_best,
            from_cache=False,
            engine=False,
            line_scores=line_scores,
        )

    if winpct_best is None and best_uci:
        try:
            b2 = chess.Board(card.fen)
            b2.push(chess.Move.from_uci(best_uci))
            best_an = analyze_fen(b2.fen(), db)
            from_cache = from_cache or best_an.from_cache
            top_b = best_an.lines[0] if best_an.lines else None
            if top_b:
                winpct_best = 100.0 - score_to_winpct(top_b.score_cp, top_b.score_mate)
        except Exception:
            pass

    if winpct_best is not None and abs(winpct_attempt - winpct_best) <= EQUIVALENT_WINPCT_DELTA:
        classification = Classification.EQUIVALENT
    else:
        classification = Classification.NEW_MOVE

    return EvaluateResult(
        classification=classification,
        uci=uci,
        best_uci=best_uci,
        played_uci=played_uci,
        winpct_after_attempt=winpct_attempt,
        winpct_after_best=winpct_best,
        from_cache=from_cache,
        engine=engine,
        line_scores=line_scores,
    )
