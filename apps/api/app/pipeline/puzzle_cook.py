"""Lichess-puzzler-style forced-tactic cooking.

Port of the uniqueness + cook loop from
`reference/lichess-puzzler/generator/generator.py` (ornicar/lichess-puzzler),
adapted to our FenAnalysis / Stockfish wrapper.

Import positives (excellent/brilliant) come *only* from this cook path.
`detect.py` keeps own-error study cards (mistake/blunder). A real swing into a
unique multi-ply win becomes both a Review card and a Solve handoff candidate.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Callable, List, Optional, Sequence, Tuple

import chess

from app.engine.stockfish import FenAnalysis

# Lichess `is_valid_attack` uses 0.7 at ~25M nodes. Morphy + ≤1s MultiPV needs a
# softer bar or yield collapses (~1 puzzle / 50 games at 0.45).
UNIQUE_WIN_CHANCES_GAP = 0.35
# Lichess swing trigger: 0.6. Kept for parity when PGN evals spike.
SWING_WIN_CHANCES = 0.6
# Blunder trigger: mover lost this much win_chances vs their best (deep-SF friendly).
BLUNDER_WIN_CHANCES = 0.28
# Must be clearly winning to start / continue an advantage cook.
MIN_ADVANTAGE_CP = 180
# Already crushing before the opponent's blunder — not a puzzle start.
ALREADY_WINNING_CP = 350
# Mate-in-N horizon (Lichess mate_soon = Mate(15)).
MATE_SOON = 15
# Lichess skips any material lead (`diff > 0`). Morphy is often +pawn in the
# middle of a combination — skip only when up a full minor or more.
UP_MATERIAL_THRESHOLD = 2
# Abort mild non-mate advantages below this cp when not down material (Lichess ~400).
MILD_ADVANTAGE_ABORT_CP = 400

# Lichess win_chances multiplier (lila#11148).
_LICHESS_K = -0.00368208

AnalyzeFn = Callable[[str], FenAnalysis]


@dataclass(frozen=True)
class CookedPuzzle:
    """Position to solve + UCI line (player and opponent plies alternating)."""

    fen: str
    moves: Tuple[str, ...]
    cp: int
    ply: int
    kind: str  # "mate" | "advantage"


def win_chances(score_cp: Optional[int], score_mate: Optional[int]) -> float:
    """Winning chances in [−1, 1] from the side-to-move POV (Lichess formula)."""
    if score_mate is not None:
        return 1.0 if score_mate > 0 else -1.0
    if score_cp is None:
        return 0.0
    return 2.0 / (1.0 + math.exp(_LICHESS_K * score_cp)) - 1.0


def _line_score(analysis: FenAnalysis, rank: int = 0) -> Tuple[Optional[int], Optional[int]]:
    if rank >= len(analysis.lines):
        return None, None
    line = analysis.lines[rank]
    return line.score_cp, line.score_mate


def _pov_for_winner(
    score_cp: Optional[int],
    score_mate: Optional[int],
    *,
    stm_is_winner: bool,
) -> Tuple[Optional[int], Optional[int]]:
    """Flip STM-POV engine scores to the puzzle winner's POV (Lichess `.pov(winner)`)."""
    if stm_is_winner:
        return score_cp, score_mate
    if score_mate is not None:
        return None, -score_mate
    if score_cp is not None:
        return -score_cp, None
    return None, None


def _best_move_uci(analysis: FenAnalysis) -> Optional[str]:
    if not analysis.lines or not analysis.lines[0].uci:
        return None
    return analysis.lines[0].uci[0]


def material_count(board: chess.Board, side: chess.Color) -> int:
    values = {
        chess.PAWN: 1,
        chess.KNIGHT: 3,
        chess.BISHOP: 3,
        chess.ROOK: 5,
        chess.QUEEN: 9,
    }
    return sum(len(board.pieces(pt, side)) * v for pt, v in values.items())


def material_diff(board: chess.Board, side: chess.Color) -> int:
    return material_count(board, side) - material_count(board, not side)


def is_up_in_material(board: chess.Board, side: chess.Color) -> bool:
    return material_diff(board, side) > UP_MATERIAL_THRESHOLD


def is_valid_mate_in_one(
    best_cp: Optional[int],
    best_mate: Optional[int],
    second_cp: Optional[int],
    second_mate: Optional[int],
) -> bool:
    """True when mate-in-1 is unique enough (Lichess `is_valid_mate_in_one` lite)."""
    if best_mate != 1:
        return False
    second_wc = win_chances(second_cp, second_mate)
    if second_mate != 1 and second_wc <= 0.6:
        return True
    # Multiple mates / strong non-mate alternatives — reject without deeper probe.
    if second_mate == 1:
        return False
    return second_wc <= 0.6


def is_valid_attack(
    best_cp: Optional[int],
    best_mate: Optional[int],
    second_cp: Optional[int],
    second_mate: Optional[int],
    *,
    only_one_line: bool = False,
) -> bool:
    """Is the best move the only continuation? (Lichess `is_valid_attack`)."""
    if only_one_line or second_cp is None and second_mate is None:
        return True
    if is_valid_mate_in_one(best_cp, best_mate, second_cp, second_mate):
        return True
    return win_chances(best_cp, best_mate) > win_chances(second_cp, second_mate) + UNIQUE_WIN_CHANCES_GAP


def _score_ge_cp(score_cp: Optional[int], score_mate: Optional[int], threshold: int) -> bool:
    if score_mate is not None:
        return score_mate > 0
    if score_cp is None:
        return False
    return score_cp >= threshold


def _score_lt_mate_soon(score_cp: Optional[int], score_mate: Optional[int]) -> bool:
    """True if not a forced mate within MATE_SOON."""
    if score_mate is not None and 0 < score_mate <= MATE_SOON:
        return False
    return True


def _score_gt_mate_soon(score_cp: Optional[int], score_mate: Optional[int]) -> bool:
    if score_mate is not None and 0 < score_mate <= MATE_SOON:
        return True
    return False


def cook_advantage(board: chess.Board, winner: chess.Color, analyze: AnalyzeFn) -> Optional[List[str]]:
    """Cook a forced winning line. Returns UCI plies or None if not unique/winning."""

    def _rec(b: chess.Board) -> Optional[List[str]]:
        if b.is_repetition(2):
            return None
        analysis = analyze(b.fen())
        stm_best = _line_score(analysis, 0)
        stm_second = _line_score(analysis, 1)
        stm_is_winner = b.turn == winner
        best_cp, best_mate = _pov_for_winner(*stm_best, stm_is_winner=stm_is_winner)
        second_cp, second_mate = _pov_for_winner(*stm_second, stm_is_winner=stm_is_winner)
        only_one = len(analysis.lines) < 2
        move_uci = _best_move_uci(analysis)
        if move_uci is None:
            return []

        # Scores are winner-POV (Lichess). Both sides require still winning enough.
        if not _score_ge_cp(best_cp, best_mate, MIN_ADVANTAGE_CP) and not (
            best_mate is not None and best_mate > 0
        ):
            return None

        if stm_is_winner:
            if not is_valid_attack(best_cp, best_mate, second_cp, second_mate, only_one_line=only_one):
                # Lichess: stop before a non-unique player move (truncate OK).
                return []

        move = chess.Move.from_uci(move_uci)
        if move not in b.legal_moves:
            return None
        b.push(move)
        follow = _rec(b)
        b.pop()
        if follow is None:
            return None
        return [move_uci] + follow

    return _rec(board.copy(stack=False))


def cook_mate(board: chess.Board, winner: chess.Color, analyze: AnalyzeFn) -> Optional[List[str]]:
    """Cook a mate line; every winner ply must be a unique mate attack."""

    def _rec(b: chess.Board) -> Optional[List[str]]:
        if b.is_game_over():
            return []
        analysis = analyze(b.fen())
        stm_best = _line_score(analysis, 0)
        stm_second = _line_score(analysis, 1)
        stm_is_winner = b.turn == winner
        best_cp, best_mate = _pov_for_winner(*stm_best, stm_is_winner=stm_is_winner)
        second_cp, second_mate = _pov_for_winner(*stm_second, stm_is_winner=stm_is_winner)
        only_one = len(analysis.lines) < 2
        move_uci = _best_move_uci(analysis)
        if move_uci is None:
            return None

        if stm_is_winner:
            if not is_valid_attack(best_cp, best_mate, second_cp, second_mate, only_one_line=only_one):
                return None
            if best_mate is None or best_mate <= 0 or best_mate > MATE_SOON:
                return None
        move = chess.Move.from_uci(move_uci)
        if move not in b.legal_moves:
            return None
        b.push(move)
        follow = _rec(b)
        b.pop()
        if follow is None:
            return None
        return [move_uci] + follow

    return _rec(board.copy(stack=False))


def _trim_advantage_solution(moves: List[str]) -> List[str]:
    """Drop even-length tails / one-movers (Lichess post-cook trim)."""
    line = list(moves)
    while line and len(line) % 2 == 0:
        line = line[:-1]
    if len(line) <= 1:
        return []
    return line


def try_cook_position(
    board: chess.Board,
    *,
    prev_cp: Optional[int],
    prev_mate: Optional[int],
    analyze: AnalyzeFn,
    allow_mate_in_one: bool = True,
    min_player_plies: int = 2,
    triggered: bool = False,
) -> Optional[CookedPuzzle]:
    """If `board` (side to move) is a Lichess-style puzzle start, cook the line.

    Set `triggered=True` when the caller already proved a blunder/swing; otherwise
    a Lichess eval-swing check is applied for advantage puzzles.
    """
    winner = board.turn
    if board.legal_moves.count() < 2:
        return None
    if is_up_in_material(board, winner):
        return None

    analysis = analyze(board.fen())
    score_cp, score_mate = _line_score(analysis, 0)
    prev_wc = win_chances(prev_cp, prev_mate)
    now_wc = win_chances(score_cp, score_mate)

    # Already-winning before the swing (from this side's POV of the prior position).
    if _score_ge_cp(prev_cp, prev_mate, ALREADY_WINNING_CP) and _score_lt_mate_soon(score_cp, score_mate):
        return None

    if _score_gt_mate_soon(score_cp, score_mate):
        if score_mate == 1 and not allow_mate_in_one:
            return None
        cooked = cook_mate(board, winner, analyze)
        if not cooked:
            return None
        player_plies = (len(cooked) + 1) // 2
        if player_plies < 1:
            return None
        return CookedPuzzle(
            fen=board.fen(),
            moves=tuple(cooked),
            cp=999999999,
            ply=0,
            kind="mate",
        )

    swing_ok = triggered or now_wc > prev_wc + SWING_WIN_CHANCES
    if _score_ge_cp(score_cp, score_mate, MIN_ADVANTAGE_CP) and swing_ok:
        # Lichess: if only mildly winning and not down material, abort.
        if (
            score_cp is not None
            and score_cp < MILD_ADVANTAGE_ABORT_CP
            and score_mate is None
        ) and material_diff(board, winner) > -1:
            return None
        cooked = cook_advantage(board, winner, analyze)
        if not cooked:
            return None
        cooked = _trim_advantage_solution(cooked)
        if not cooked:
            return None
        player_plies = (len(cooked) + 1) // 2
        if player_plies < min_player_plies:
            return None
        cp_end = score_cp if score_cp is not None else 999999998
        return CookedPuzzle(
            fen=board.fen(),
            moves=tuple(cooked),
            cp=cp_end,
            ply=0,
            kind="advantage",
        )

    return None


def _mover_blunder_gap(
    best_cp: Optional[int],
    best_mate: Optional[int],
    after_stm_cp: Optional[int],
    after_stm_mate: Optional[int],
) -> float:
    """How much win_chances the mover lost vs their best (before → after)."""
    # After the move, STM is the opponent; mover's POV score is the negation.
    if after_stm_mate is not None:
        played_cp, played_mate = None, -after_stm_mate
    elif after_stm_cp is not None:
        played_cp, played_mate = -after_stm_cp, None
    else:
        return 0.0
    return win_chances(best_cp, best_mate) - win_chances(played_cp, played_mate)


def find_puzzles_in_game(
    start_fen: str,
    moves: Sequence[chess.Move],
    analyze: AnalyzeFn,
    *,
    max_puzzles: int = 3,
    allow_mate_in_one: bool = False,
    min_player_plies: int = 2,
) -> List[CookedPuzzle]:
    """Walk a game with live analysis; return cooked puzzles.

    Triggers (either):
    - Lichess eval swing for the new side to move (≥ SWING_WIN_CHANCES), or
    - The move just played was a blunder vs best (≥ BLUNDER_WIN_CHANCES).
    """
    board = chess.Board(start_fen)
    found: List[CookedPuzzle] = []

    for ply, move in enumerate(moves):
        if len(found) >= max_puzzles:
            break
        before = analyze(board.fen())
        b_cp, b_mate = _line_score(before, 0)
        # New STM's view of the pre-move position is −before (Lichess prev_score).
        if b_mate is not None:
            prev_for_next: Tuple[Optional[int], Optional[int]] = (None, -b_mate)
        elif b_cp is not None:
            prev_for_next = (-b_cp, None)
        else:
            prev_for_next = (20, None)

        board.push(move)
        after = analyze(board.fen())
        a_cp, a_mate = _line_score(after, 0)
        blunder_gap = _mover_blunder_gap(b_cp, b_mate, a_cp, a_mate)
        swing = win_chances(a_cp, a_mate) > win_chances(prev_for_next[0], prev_for_next[1]) + SWING_WIN_CHANCES
        triggered = blunder_gap >= BLUNDER_WIN_CHANCES or swing

        if not triggered:
            continue

        puzzle = try_cook_position(
            board,
            prev_cp=prev_for_next[0],
            prev_mate=prev_for_next[1],
            analyze=analyze,
            allow_mate_in_one=allow_mate_in_one,
            min_player_plies=min_player_plies,
            triggered=True,
        )
        if puzzle is not None:
            found.append(
                CookedPuzzle(
                    fen=puzzle.fen,
                    moves=puzzle.moves,
                    cp=puzzle.cp,
                    ply=ply + 1,
                    kind=puzzle.kind,
                )
            )

    return found
