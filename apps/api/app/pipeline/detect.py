"""Key-moment detection from MultiPV + played move."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from typing import Deque, List, Optional, Tuple

import chess

from app.engine.stockfish import FenAnalysis, PvLine
from app.pipeline.winpct import score_to_winpct, severity_from_loss

# Second line must trail by this many win% points to count as a real choice.
# Was 6 (far looser than Lichess puzzler's ~0.7 win_chances gap); 12 cuts
# ambiguous "excellents" while still allowing study finds.
CLEAR_CHOICE_GAP = 12.0
# Keep enough PV plies for mate-in-3 / short combinations (engine may return more).
MAX_BEST_LINE_PLIES = 12
# Already winning outright: a sacrifice here is not brilliant.
BRILLIANT_MAX_BEFORE = 90.0
# After a sound sacrifice the position should still be playable.
BRILLIANT_MIN_AFTER = 35.0
MINOR_PIECE = 3
_PIECE_VALUE = {
    chess.PAWN: 1,
    chess.KNIGHT: 3,
    chess.BISHOP: 3,
    chess.ROOK: 5,
    chess.QUEEN: 9,
}
_ERROR_ORDER = {"inaccuracy": 0, "mistake": 1, "blunder": 2}
_POSITIVE = ("brilliant", "excellent", "good")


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


def material_offered(board: chess.Board, move: chess.Move, reply_uci: Optional[str] = None) -> int:
    """Net points given up when the opponent's best reply takes the moved piece.

    An equal trade is 0. A capture the opponent should decline is 0. A piece
    that is defended, and that captured nothing, is 0 even if they take it.
    """
    piece = board.piece_at(move.from_square)
    if piece is None or piece.piece_type == chess.KING or not reply_uci:
        return 0
    captured_value = 0
    if board.is_en_passant(move):
        captured_value = 1
    elif board.is_capture(move):
        victim = board.piece_at(move.to_square)
        if victim is not None:
            captured_value = _PIECE_VALUE.get(victim.piece_type, 0)
    after = board.copy(stack=False)
    after.push(move)
    landed = after.piece_at(move.to_square)
    if landed is None or landed.color != piece.color:
        return 0
    net = _PIECE_VALUE.get(landed.piece_type, 0) - captured_value
    if net < MINOR_PIECE:
        return 0
    try:
        reply = chess.Move.from_uci(reply_uci)
    except ValueError:
        return 0
    if reply not in after.legal_moves:
        return 0
    if reply.to_square != move.to_square or not after.is_capture(reply):
        return 0
    # Taking a defended piece that captured nothing just starts a recapture.
    if captured_value == 0 and after.is_attacked_by(piece.color, move.to_square):
        return 0
    return net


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
    is_best = played_uci == best_uci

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
    # Two searches can disagree about the engine's own move. Treat it as loss 0.
    loss = 0.0 if is_best else w_best - w_played

    sev = severity_from_loss(loss)
    if sev is None:
        return None
    find_s, gap = findability_score(board, before, best_uci)
    # A missing second line is a 5-point stand-in, not proof of a real choice.
    real_choice = len(before.lines) > 1 and gap >= CLEAR_CHOICE_GAP
    sound_after = w_best if is_best else w_played
    reply_uci = ap.uci[0] if ap.uci else None
    if (
        sev == "excellent"
        and material_offered(board, played, reply_uci) >= MINOR_PIECE
        and w_before < BRILLIANT_MAX_BEFORE
        and sound_after >= BRILLIANT_MIN_AFTER
    ):
        sev = "brilliant"
    elif sev in ("excellent", "good") and not real_choice:
        return None

    if sev in _POSITIVE:
        if w_before <= min_before:
            return None
    else:
        if _ERROR_ORDER[sev] < _ERROR_ORDER.get(min_severity, 1):
            return None
        if w_before <= min_before:
            return None
        # A move that leaves you winning is still worth a positive card.
        if w_played > max_after_played:
            return None
        # Drop low-findability inaccuracies and soft mistakes (ambiguous / hanging
        # freebies). Keep blunders for study even when several moves look bad.
        if find_s < min_findability and sev in ("inaccuracy", "mistake"):
            return None

    move_number = ply // 2 + 1
    side = "w" if board.turn == chess.WHITE else "b"
    # Keep enough PV for multi-move tactics / mate-in-N (engine may return more).
    best_line = best.uci[:MAX_BEST_LINE_PLIES]
    if best.score_mate is not None and best.score_mate > 0:
        need = max(2, abs(best.score_mate) * 2)
        best_line = best.uci[: min(MAX_BEST_LINE_PLIES, need)]
    elif best.score_mate is not None and abs(best.score_mate) <= 5:
        best_line = best.uci[: min(MAX_BEST_LINE_PLIES, max(6, abs(best.score_mate) * 2))]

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


# Later cards within this many plies can still count as the same combo.
_COMBO_PLY_GAP = 8


def _same_side_position(a: chess.Board, b: chess.Board) -> bool:
    return a.board_fen() == b.board_fen() and a.turn == b.turn


def _walk_reaches(fen: str, line: List[str], target_fen: str) -> bool:
    if not line:
        return False
    try:
        board = chess.Board(fen)
        target = chess.Board(target_fen)
    except ValueError:
        return False
    for uci in line:
        try:
            move = chess.Move.from_uci(uci)
        except ValueError:
            return False
        if move not in board.legal_moves:
            return False
        board.push(move)
        if _same_side_position(board, target):
            return True
    return False


def is_best_line_continuation(earlier: KeyMoment, later: KeyMoment) -> bool:
    """True when later's position appears while playing earlier's best line."""
    if later.ply <= earlier.ply:
        return False
    return _walk_reaches(earlier.fen, earlier.best_line, later.fen)


def _reachable_with_shared_moves(earlier: KeyMoment, later: KeyMoment) -> bool:
    """True when later is a short walk from earlier using either card's key moves.

    Catches the same attack when the game followed a side branch of the best line.
    """
    gap = later.ply - earlier.ply
    if gap <= 0 or gap > _COMBO_PLY_GAP:
        return False
    pool = set(earlier.best_line) | set(later.best_line) | set(earlier.played_line) | set(later.played_line)
    if not pool:
        return False
    try:
        start = chess.Board(earlier.fen)
        target = chess.Board(later.fen)
    except ValueError:
        return False
    queue: Deque[Tuple[chess.Board, int]] = deque([(start, 0)])
    seen = {start.fen()}
    while queue:
        board, depth = queue.popleft()
        if depth >= gap:
            continue
        for uci in pool:
            try:
                move = chess.Move.from_uci(uci)
            except ValueError:
                continue
            if move not in board.legal_moves:
                continue
            nxt = board.copy(stack=False)
            nxt.push(move)
            if _same_side_position(nxt, target) and depth + 1 == gap:
                return True
            key = nxt.fen()
            if depth + 1 < gap and key not in seen:
                seen.add(key)
                queue.append((nxt, depth + 1))
    return False


def is_same_combination(earlier: KeyMoment, later: KeyMoment) -> bool:
    """Later card is a step of the same tactic / mate combo as earlier."""
    if later.ply <= earlier.ply:
        return False
    if is_best_line_continuation(earlier, later):
        return True
    if _walk_reaches(earlier.fen, earlier.played_line, later.fen):
        return True
    # Played move then rest of best line (when the game move differed from best).
    if (
        earlier.played_line
        and earlier.best_line
        and earlier.played_line[0] != earlier.best_line[0]
        and _walk_reaches(earlier.fen, [earlier.played_line[0], *earlier.best_line[1:]], later.fen)
    ):
        return True
    return _reachable_with_shared_moves(earlier, later)


def drop_best_line_continuations(moments: List[KeyMoment]) -> List[KeyMoment]:
    """Keep the start of a combo; drop later cards from the same combination.

    Stops mate-in-3 puzzles from also becoming mate-in-2 and mate-in-1 cards,
    and drops near-ply steps of the same attack.
    """
    kept: List[KeyMoment] = []
    for moment in sorted(moments, key=lambda m: (m.ply, m.move_number)):
        if any(is_same_combination(prior, moment) for prior in kept):
            continue
        kept.append(moment)
    return kept


def pick_top_moments(moments: List[KeyMoment], cap: int = 3) -> List[KeyMoment]:
    """Keep the biggest error cards, then a few standout positive ones.

    Brilliant finds are all kept. Excellent is capped at two. A single good
    card is added only when the game has no excellent or brilliant moment.
    """
    moments = drop_best_line_continuations(moments)
    errors = [m for m in moments if m.severity not in _POSITIVE]
    positives = [m for m in moments if m.severity in _POSITIVE]
    ranked_errors = sorted(errors, key=lambda m: (m.winpct_loss, m.findability), reverse=True)
    picked = ranked_errors[:cap]
    brilliants = [m for m in positives if m.severity == "brilliant"]
    excellents = sorted(
        (m for m in positives if m.severity == "excellent"),
        key=lambda m: (m.multipv_gap, m.findability),
        reverse=True,
    )
    goods = sorted(
        (m for m in positives if m.severity == "good"),
        key=lambda m: (m.multipv_gap, m.findability),
        reverse=True,
    )
    picked.extend(brilliants)
    picked.extend(excellents[:2])
    has_standout = any(m.severity in ("brilliant", "excellent") for m in positives)
    if goods and not has_standout:
        picked.append(goods[0])
    return picked
