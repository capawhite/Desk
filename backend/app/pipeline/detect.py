"""Key-moment detection from MultiPV + played move."""

from __future__ import annotations

from dataclasses import dataclass
from typing import List, Optional, Tuple

import chess

from app.engine.stockfish import FenAnalysis, PvLine
from app.pipeline.winpct import score_to_winpct, severity_from_loss


@dataclass
class KeyMoment:
    fen: str
    side_to_move: str
    ply: int
    move_number: int
    played_uci: str
    best_line: List[str]
    played_line: List[str]
    eval_before_cp: Optional[int]
    eval_before_mate: Optional[int]
    eval_after_played_cp: Optional[int]
    eval_after_played_mate: Optional[int]
    eval_after_best_cp: Optional[int]
    eval_after_best_mate: Optional[int]
    winpct_before: float
    winpct_after_played: float
    winpct_after_best: float
    winpct_loss: float
    severity: str
    findability: float
    multipv_gap: float


def _line_score(line: Optional[PvLine]):
    if not line:
        return None, None
    return line.score_cp, line.score_mate


def findability_score(
    board: chess.Board,
    before: FenAnalysis,
    best_uci: str,
) -> Tuple[float, float]:
    """Return (findability 0..1, multipv_gap_winpct)."""
    lines = before.lines
    best = lines[0] if lines else None
    second = lines[1] if len(lines) > 1 else None
    w1 = score_to_winpct(*_line_score(best))
    w2 = score_to_winpct(*_line_score(second)) if second else w1 - 5
    gap = max(0.0, w1 - w2)

    score = 0.0
    # Large gap → "only move"
    if gap >= 25:
        score += 0.55
    elif gap >= 12:
        score += 0.35
    elif gap >= 6:
        score += 0.15

    try:
        move = chess.Move.from_uci(best_uci)
    except ValueError:
        return min(1.0, score), gap

    if board.is_capture(move):
        score += 0.2
    board_copy = board.copy(stack=False)
    board_copy.push(move)
    if board_copy.is_check():
        score += 0.25
    if best and best.score_mate is not None and best.score_mate > 0:
        score += 0.2

    # Quiet tiny-edge moves score low
    if gap < 4 and score < 0.25:
        score = 0.05

    return min(1.0, score), gap


def build_moment(
    board: chess.Board,
    before: FenAnalysis,
    after_played: FenAnalysis,
    played: chess.Move,
    ply: int,
    *,
    min_severity: str = "mistake",
    min_before: float = 10.0,
    max_after_played: float = 90.0,
    min_findability: float = 0.12,
) -> Optional[KeyMoment]:
    if not before.lines:
        return None
    best = before.lines[0]
    if not best.uci:
        return None
    best_uci = best.uci[0]
    played_uci = played.uci()
    if played_uci == best_uci:
        return None

    # Root best score ≈ eval before / after best (player STM)
    before_cp, before_mate = best.score_cp, best.score_mate
    after_best_cp, after_best_mate = before_cp, before_mate

    # After played: engine scores opponent to move → flip to player POV
    ap = after_played.lines[0] if after_played.lines else None
    if ap is None:
        return None
    if ap.score_mate is not None:
        after_played_mate = -ap.score_mate
        after_played_cp = None
    elif ap.score_cp is not None:
        after_played_cp = -ap.score_cp
        after_played_mate = None
    else:
        return None

    w_before = score_to_winpct(before_cp, before_mate)
    w_best = score_to_winpct(after_best_cp, after_best_mate)
    w_played = score_to_winpct(after_played_cp, after_played_mate)
    loss = w_best - w_played

    sev = severity_from_loss(loss)
    if sev is None:
        return None
    order = {"inaccuracy": 0, "mistake": 1, "blunder": 2}
    if order[sev] < order.get(min_severity, 1):
        return None
    if w_before <= min_before:
        return None
    if w_played > max_after_played:
        return None

    find_s, gap = findability_score(board, before, best_uci)
    # Only drop low-findability inaccuracies; keep mistakes/blunders for study.
    if find_s < min_findability and sev == "inaccuracy":
        return None

    move_number = ply // 2 + 1
    side = "w" if board.turn == chess.WHITE else "b"
    best_line = best.uci[:6]
    # Truncate early on mate in PV scores
    if best.score_mate is not None and abs(best.score_mate) <= 3:
        best_line = best.uci[: max(1, abs(best.score_mate) * 2)]

    return KeyMoment(
        fen=board.fen(),
        side_to_move=side,
        ply=ply,
        move_number=move_number,
        played_uci=played_uci,
        best_line=best_line,
        played_line=[played_uci],
        eval_before_cp=before_cp,
        eval_before_mate=before_mate,
        eval_after_played_cp=after_played_cp,
        eval_after_played_mate=after_played_mate,
        eval_after_best_cp=after_best_cp,
        eval_after_best_mate=after_best_mate,
        winpct_before=w_before,
        winpct_after_played=w_played,
        winpct_after_best=w_best,
        winpct_loss=loss,
        severity=sev,
        findability=find_s,
        multipv_gap=gap,
    )


def pick_top_moments(moments: List[KeyMoment], cap: int = 3) -> List[KeyMoment]:
    ranked = sorted(moments, key=lambda m: (m.winpct_loss, m.findability), reverse=True)
    return ranked[:cap]
