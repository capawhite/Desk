"""Vitogit/pgn-tactics-generator–style tactics from PGN games.

Port of https://github.com/vitogit/pgn-tactics-generator (clarkerubber lineage):
investigate eval swings → generate non-ambiguous continuations → complete puzzles.

Used as the sole import / seed card generator (replaces detect + Lichess cook).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, replace
from operator import methodcaller
from typing import Callable, List, Optional

import chess
import chess.engine

from app.engine import stockfish as sf
from app.engine.stockfish import FenAnalysis
from app.pipeline.detect import KeyMoment, build_moment
from app.pipeline.winpct import score_to_winpct

logger = logging.getLogger(__name__)

AnalyzeScoreFn = Callable[[chess.Board, int], chess.engine.Score]
PlayFn = Callable[[chess.Board, int], tuple[Optional[chess.Move], Optional[chess.engine.Score]]]
AnalyzeBoardFn = Callable[[chess.Board, int, int], FenAnalysis]


def board_key(fen: str) -> str:
    """Placement + side-to-move — one card per solving board."""
    parts = fen.split()
    if len(parts) >= 2:
        return f"{parts[0]} {parts[1]}"
    return fen


def _sign(a: int) -> int:
    return (a > 0) - (a < 0)


def _material_value(board: chess.Board) -> float:
    return sum(
        v * (len(board.pieces(pt, True)) + len(board.pieces(pt, False)))
        for v, pt in zip([0, 3, 3, 5.5, 9], chess.PIECE_TYPES)
    )


def _material_count(board: chess.Board) -> int:
    return chess.popcount(board.occupied)


def investigate(
    a: chess.engine.Score,
    b: chess.engine.Score,
    board: chess.Board,
    *,
    win_cp: int = 200,
    even_cp: int = 110,
) -> bool:
    """Whether the A→B eval change is worth building a tactic (vitogit).

    `win_cp` / `even_cp` default to vitogit (200 / 110). Seed/import can lower
    them so quiet matches (e.g. WC 1921) still yield candidates.
    """
    a_cp, a_mate = a.score(), a.mate()
    b_cp, b_mate = b.score(), b.mate()
    win = abs(int(win_cp))
    even = abs(int(even_cp))

    if a_cp is not None and b_cp is not None:
        if (
            (
                (-even < a_cp < 850 and win < b_cp < 850)
                or (-850 < a_cp < even and -win > b_cp > -850)
            )
            and _material_value(board) > 3
            and _material_count(board) > 6
        ):
            return True
    elif a_cp is not None and b_mate is not None and _material_value(board) > 3:
        if (a_cp < even and _sign(b_mate) == -1) or (a_cp > -even and _sign(b_mate) == 1):
            return True
    elif a_mate is not None and b_mate is not None:
        if _sign(a_mate) == _sign(b_mate):  # vitogit: treated as opposite sides
            return True
    return False


class _Analysed:
    def __init__(self, move: chess.Move, evaluation: chess.engine.Score):
        self.move = move
        self.evaluation = evaluation

    def sort_val(self) -> float:
        if self.evaluation.score() is not None:
            return float(self.evaluation.score())
        if self.evaluation.is_mate():
            mate = self.evaluation.mate() or 0
            return _sign(mate) * (abs(100 + mate)) * 10000
        return 0.0


class _PositionList:
    def __init__(
        self,
        position: chess.Board,
        play: PlayFn,
        analyse: AnalyzeScoreFn,
        *,
        player_turn: bool = True,
        best_move: Optional[chess.Move] = None,
        evaluation: Optional[chess.engine.Score] = None,
        strict: bool = True,
    ):
        self.position = position.copy(stack=False)
        self.play = play
        self.analyse = analyse
        self.player_turn = player_turn
        self.best_move = best_move
        self.evaluation = evaluation
        self.next_position: Optional[_PositionList] = None
        self.analysed_legals: list[_Analysed] = []
        self.strict = strict

    def move_list(self) -> list[str]:
        if (
            self.next_position is None
            or self.next_position.ambiguous()
            or self.next_position.position.is_game_over()
        ):
            if self.best_move is not None:
                return [self.best_move.uci()]
            return []
        return [self.best_move.uci()] + self.next_position.move_list()  # type: ignore[union-attr]

    def category(self) -> str:
        if self.next_position is None:
            return "Mate" if self.position.is_game_over() else "Material"
        return self.next_position.category()

    def material_difference(self) -> float:
        return sum(
            v * (len(self.position.pieces(pt, True)) - len(self.position.pieces(pt, False)))
            for v, pt in zip([0, 3, 3, 5.5, 9], chess.PIECE_TYPES)
        )

    def generate(self, depth: int) -> None:
        has_best = self._evaluate_best(depth)
        if self.player_turn:
            self._evaluate_legals(depth)
            # engine.play can disagree with exhaustive legal ranking (esp. weak/apt SF).
            # Always follow the legal-best move; otherwise we publish hanging-piece junk.
            self._align_best_to_legals(depth)
        if has_best and not self.ambiguous() and not self._game_over():
            assert self.next_position is not None
            self.next_position.generate(depth)

    def _align_best_to_legals(self, depth: int) -> None:
        """If play() picked a worse move than legal analysis, retarget the line."""
        if not self.analysed_legals or self.best_move is None:
            return
        top = self.analysed_legals[0]
        if top.move == self.best_move:
            return
        # Opp-relative CP: lower is better for us. Large gap → play() was wrong.
        play_idx = next(
            (i for i, a in enumerate(self.analysed_legals) if a.move == self.best_move),
            None,
        )
        top_cp = top.evaluation.score()
        if top_cp is None:
            # Mate / unusual — trust legal ranking.
            self._retarget_best(top.move, depth)
            return
        if play_idx is None:
            self._retarget_best(top.move, depth)
            return
        play_cp = self.analysed_legals[play_idx].evaluation.score()
        if play_cp is None or (play_cp - top_cp) > 80:
            self._retarget_best(top.move, depth)

    def _retarget_best(self, move: chess.Move, depth: int) -> None:
        self.best_move = move
        # Re-score from solver STM via play on a board that only has this move choice:
        # use negated opp-relative CP when available.
        opp = next(a for a in self.analysed_legals if a.move == move).evaluation
        if opp.score() is not None:
            self.evaluation = chess.engine.Cp(-(opp.score() or 0))
        elif opp.mate() is not None:
            mate = opp.mate() or 0
            # Mate for opp against us → negative for us; mate against opp → positive.
            self.evaluation = chess.engine.Mate(-mate if mate else 0)
        nxt = self.position.copy(stack=False)
        nxt.push(move)
        self.next_position = _PositionList(
            nxt,
            self.play,
            self.analyse,
            player_turn=not self.player_turn,
            strict=self.strict,
        )

    def _evaluate_best(self, depth: int) -> bool:
        move, score = self.play(self.position, depth)
        if move is None or score is None:
            return False
        self.best_move = move
        self.evaluation = score
        nxt = self.position.copy(stack=False)
        nxt.push(move)
        self.next_position = _PositionList(
            nxt,
            self.play,
            self.analyse,
            player_turn=not self.player_turn,
            strict=self.strict,
        )
        return True

    def _evaluate_legals(self, depth: int) -> None:
        self.analysed_legals = []
        for move in self.position.legal_moves:
            copy = self.position.copy(stack=False)
            copy.push(move)
            self.analysed_legals.append(_Analysed(move, self.analyse(copy, depth)))
        self.analysed_legals.sort(key=methodcaller("sort_val"))

    def ambiguous(self) -> bool:
        """Reject positions without a clear only-move.

        strict=True: exact vitogit thresholds (harsh on Morphy-style crush positions).
        strict=False: require a clear best by CP gap so master games still produce cards.
        """
        move_number = 1 if self.strict else 2
        if len(self.analysed_legals) <= 1:
            return False
        a0, a1 = self.analysed_legals[0], self.analysed_legals[1]
        if a0.evaluation.score() is not None and a1.evaluation.score() is not None:
            second = self.analysed_legals[min(move_number, len(self.analysed_legals) - 1)]
            best = a0.evaluation.score() or 0
            alt = second.evaluation.score() or 0
            if self.strict:
                if best > -210 or alt < -90:
                    return True
            else:
                # Must be clearly winning for the solver after the move (opp POV).
                if best > -180:
                    return True
                # Ambiguous only when the next candidate is close to the best.
                if (alt - best) < 50:
                    return True
        if a0.evaluation.mate() is not None and a1.evaluation.mate() is not None:
            if (a0.evaluation.mate() or 0) < 1 and (a1.evaluation.mate() or 0) < 1:
                return True
        if a0.evaluation.is_mate() and not a1.evaluation.is_mate():
            if (a1.evaluation.score() or 0) < -200:
                return True
        return False

    def _game_over(self) -> bool:
        return self.next_position is not None and self.next_position.position.is_game_over()

    def is_complete(self, category: str, color: bool, first_node: bool, first_val: float) -> bool:
        if self.next_position is not None:
            if (category == "Mate" and not self.ambiguous()) or (
                category == "Material" and self.next_position.next_position is not None
            ):
                return self.next_position.is_complete(category, color, False, first_val)

        if category == "Material":
            if self.evaluation is None:
                return False
            diff = self.material_difference()
            if color:
                return (
                    diff > 0.2
                    and abs(diff - first_val) > 0.1
                    and first_val < 2
                    and self.evaluation.mate() is None
                    and _material_count(self.position) > 6
                )
            return (
                diff < -0.2
                and abs(diff - first_val) > 0.1
                and first_val > -2
                and self.evaluation.mate() is None
                and _material_count(self.position) > 6
            )
        return self.position.is_game_over() and _material_count(self.position) > 6


@dataclass
class Tactic:
    fen: str
    blunder_uci: str
    moves: list[str]
    category: str
    ply: int
    strict: bool


def _default_play(board: chess.Board, depth: int) -> tuple[Optional[chess.Move], Optional[chess.engine.Score]]:
    return sf.play_depth(board, depth)


def _default_analyse(board: chess.Board, depth: int) -> chess.engine.Score:
    return sf.analyse_depth_relative(board, depth)


def _solution_is_sound(
    fen: str,
    moves: list[str],
    analyse: AnalyzeScoreFn,
    depth: int,
) -> bool:
    """Reject lines where the first move is not actually winning (e.g. hanging piece).

    After the solver's first move, the opponent-to-move eval must show they are
    clearly worse. Also reject lines that skip an obvious free bishop+ capture.
    """
    if not moves:
        return False
    try:
        board = chess.Board(fen)
        first = chess.Move.from_uci(moves[0])
    except ValueError:
        return False
    if first not in board.legal_moves:
        return False
    board.push(first)
    opp = analyse(board, depth)
    opp_cp, opp_mate = opp.score(), opp.mate()
    # Relative to opponent STM: they should be suffering (negative CP or being mated).
    if opp_mate is not None:
        if opp_mate > 0:
            return False
    elif opp_cp is None or opp_cp > -150:
        return False

    if len(moves) < 2:
        return True
    try:
        reply = chess.Move.from_uci(moves[1])
    except ValueError:
        return False
    if reply not in board.legal_moves:
        return False

    # Line declined a free bishop/rook/queen that refutes the "tactic".
    hanging_takes = [
        mv
        for mv in board.legal_moves
        if board.is_capture(mv)
        and board.piece_type_at(mv.to_square) is not None
        and (board.piece_type_at(mv.to_square) or 0) >= chess.BISHOP
    ]
    if hanging_takes and reply not in hanging_takes:
        for mv in hanging_takes:
            probe = board.copy(stack=False)
            probe.push(mv)
            sc = analyse(probe, depth)
            sc_cp = sc.score()
            # solver STM after being taken: strongly negative ⇒ capture was correct
            if sc_cp is not None and sc_cp <= -150:
                return False
            if sc.mate() is not None and (sc.mate() or 0) < 0:
                return False
    return True


def try_build_tactic(
    board_before: chess.Board,
    blunder: chess.Move,
    *,
    depth: int,
    strict: bool = True,
    play: Optional[PlayFn] = None,
    analyse: Optional[AnalyzeScoreFn] = None,
) -> Optional[Tactic]:
    """Build a vitogit puzzle after `blunder` from `board_before`."""
    play = play or _default_play
    analyse = analyse or _default_analyse
    after = board_before.copy(stack=False)
    after.push(blunder)
    positions = _PositionList(after, play, analyse, strict=strict)
    positions.generate(depth)
    category = positions.category()
    color = after.turn  # solver STM after blunder
    complete = positions.is_complete(category, color, True, positions.material_difference())
    moves = positions.move_list()
    # Vitogit requires >2 plies for all; Desk also accepts short mates (mate-in-1/2).
    min_moves = 1 if category == "Mate" else 3
    ok = complete and not positions.ambiguous() and len(moves) >= min_moves
    # strict=False: positional conversions (no material change) still make flashcards
    # when the only-move is clearly winning — vitogit Material never completes these.
    if not ok and not strict and not positions.ambiguous() and positions.best_move is not None:
        ev = positions.evaluation  # relative to solver STM
        winning = False
        if ev is not None and ev.mate() is not None and (ev.mate() or 0) > 0:
            winning = True
            category = "Mate"
        elif ev is not None and ev.score() is not None and ev.score() >= 200:
            winning = True
        if winning and moves:
            ok = True
            min_moves = 1
    if not ok or len(moves) < min_moves:
        return None
    if not _solution_is_sound(after.fen(), moves, analyse, depth):
        return None
    return Tactic(
        fen=after.fen(),
        blunder_uci=blunder.uci(),
        moves=moves,
        category=category,
        ply=0,
        strict=strict,
    )


def find_tactics_in_game(
    root_fen: str,
    moves: list[chess.Move],
    *,
    player_color: chess.Color,
    depth: int = 8,
    strict: bool = True,
    max_tactics: int = 10,
    win_cp: int = 200,
    even_cp: int = 110,
    play: Optional[PlayFn] = None,
    analyse: Optional[AnalyzeScoreFn] = None,
) -> list[Tactic]:
    """Scan a game for vitogit opportunity tactics (solver = `player_color`)."""
    moments = find_cards_in_game(
        root_fen,
        moves,
        player_color=player_color,
        depth=depth,
        strict=strict,
        max_cards=max_tactics,
        win_cp=win_cp,
        even_cp=even_cp,
        play=play,
        analyse=analyse,
        include_own_errors=False,
    )
    out: list[Tactic] = []
    for m in moments:
        if m.kind != "opportunity" or not m.best_line:
            continue
        out.append(
            Tactic(
                fen=m.fen,
                blunder_uci=m.played_uci or "",
                moves=list(m.best_line),
                category="Mate" if m.severity == "brilliant" else "Material",
                ply=m.ply,
                strict=strict,
            )
        )
    return out


def player_blunder_swing(
    prev: chess.engine.Score,
    cur: chess.engine.Score,
    *,
    win_cp: int = 200,
    even_cp: int = 110,
) -> bool:
    """True when our move left the opponent clearly better (player-POV gap).

    `prev` is STM before our move (us); `cur` is STM after (them). Catches spoiled
    advantages that vitogit `investigate` misses when the post-move STM score is
    only moderately winning (e.g. +1.8 → −1.7).
    """
    c_cp, c_mate = cur.score(), cur.mate()
    opp_better = (c_mate is not None and c_mate > 0) or (
        c_cp is not None and c_cp > abs(int(even_cp))
    )
    if not opp_better:
        return False
    p_cp, p_mate = prev.score(), prev.mate()
    # Already lost for us before the move — not a useful "you blundered" card.
    if p_mate is not None and p_mate < 0:
        return False
    if p_cp is not None and p_cp < -abs(int(win_cp)):
        return False
    return True


def _own_error_moment(
    before: chess.Board,
    move: chess.Move,
    ply: int,
    depth: int,
    *,
    analyze_board: Optional[AnalyzeBoardFn] = None,
) -> Optional[KeyMoment]:
    """Build a Review card for the player's own swinging move."""
    analyze = analyze_board or (
        lambda b, d, mp: sf.analyze_board_depth(b, d, multipv=mp)
    )
    after = before.copy(stack=False)
    after.push(move)
    try:
        before_fa = analyze(before, depth, 3)
        after_fa = analyze(after, depth, 1)
    except Exception:
        logger.exception("own-error MultiPV failed at ply %s", ply)
        return None
    moment = build_moment(
        before,
        before_fa,
        after_fa,
        move,
        ply,
        min_severity="inaccuracy",
    )
    if moment is None:
        return None
    return replace(moment, source="tactics")


def _mix_card_cap(moments: list[KeyMoment], max_cards: int) -> list[KeyMoment]:
    """Prefer largest own losses, then fill with opportunities."""
    if max_cards <= 0 or not moments:
        return []
    errors = sorted(
        (m for m in moments if m.kind == "own"),
        key=lambda m: (m.winpct_loss, m.findability),
        reverse=True,
    )
    opps = sorted(
        (m for m in moments if m.kind != "own"),
        key=lambda m: (len(m.best_line), m.opponent_swing, m.findability),
        reverse=True,
    )
    picked: list[KeyMoment] = []
    seen: set[str] = set()
    for m in errors + opps:
        if len(picked) >= max_cards:
            break
        key = board_key(m.fen)
        if key in seen:
            continue
        seen.add(key)
        picked.append(m)
    return picked


def find_cards_in_game(
    root_fen: str,
    moves: list[chess.Move],
    *,
    player_color: chess.Color,
    depth: int = 8,
    strict: bool = True,
    max_cards: int = 10,
    win_cp: int = 200,
    even_cp: int = 110,
    play: Optional[PlayFn] = None,
    analyse: Optional[AnalyzeScoreFn] = None,
    include_own_errors: bool = True,
    analyze_board: Optional[AnalyzeBoardFn] = None,
) -> list[KeyMoment]:
    """Both-color tactics walk → your opportunities + own mistakes.

    Every investigate (or player-blunder) swing tries `try_build_tactic`. Puzzles
    where you are to move become excellent opportunities; puzzles where the
    opponent is to move (you just slipped) become own-error cards on the board
    *before* your move. If a clean tactic cannot be built for your slip, still
    grade via MultiPV when `include_own_errors`.
    """
    play = play or _default_play
    analyse = analyse or _default_analyse
    board = chess.Board(root_fen)
    prev_score = chess.engine.Cp(0)
    candidates: list[tuple[int, chess.Board, chess.Move, bool]] = []

    for ply, move in enumerate(moves):
        before = board.copy(stack=False)
        mover_is_player = before.turn == player_color
        board.push(move)
        cur_score = analyse(board, depth)
        swung = investigate(prev_score, cur_score, before, win_cp=win_cp, even_cp=even_cp)
        if (
            not swung
            and mover_is_player
            and include_own_errors
            and player_blunder_swing(prev_score, cur_score, win_cp=win_cp, even_cp=even_cp)
        ):
            swung = True
        if swung:
            candidates.append((ply, before, move, mover_is_player))
        prev_score = cur_score

    moments: list[KeyMoment] = []
    seen: set[str] = set()

    for ply, before, move, mover_is_player in candidates:
        tactic: Optional[Tactic] = None
        try:
            tactic = try_build_tactic(
                before, move, depth=depth, strict=strict, play=play, analyse=analyse
            )
        except Exception:
            logger.exception("tactic build failed at ply %s", ply)

        if tactic is not None:
            try:
                stm_board = chess.Board(tactic.fen)
            except ValueError:
                stm_board = None
            if stm_board is not None:
                tactic.ply = ply
                if stm_board.turn == player_color:
                    key = board_key(tactic.fen)
                    if key not in seen:
                        seen.add(key)
                        moments.append(tactic_to_moment(tactic))
                    continue
                # Opponent to move: your slip → own card before the bad move.
                if include_own_errors and mover_is_player:
                    try:
                        moment = _own_error_moment(
                            before, move, ply, depth, analyze_board=analyze_board
                        )
                    except Exception:
                        logger.exception("own-error build failed at ply %s", ply)
                        moment = None
                    if moment is not None:
                        key = board_key(moment.fen)
                        if key not in seen:
                            seen.add(key)
                            moments.append(moment)
                    continue

        # No usable tactic (or opp-side without own mapping): still grade your swings.
        if include_own_errors and mover_is_player:
            try:
                moment = _own_error_moment(
                    before, move, ply, depth, analyze_board=analyze_board
                )
            except Exception:
                logger.exception("own-error build failed at ply %s", ply)
                continue
            if moment is None:
                continue
            key = board_key(moment.fen)
            if key in seen:
                continue
            seen.add(key)
            moments.append(moment)

    return _mix_card_cap(moments, max_cards)


def tactic_to_moment(tactic: Tactic) -> KeyMoment:
    """Map a vitogit tactic to a Review KeyMoment (solver to move after blunder)."""
    board = chess.Board(tactic.fen)
    side = "w" if board.turn == chess.WHITE else "b"
    severity = "brilliant" if tactic.category == "Mate" else "excellent"
    # Approximate “win you should convert” for SRS sorting.
    win_best = 95.0 if tactic.category == "Mate" else 75.0
    return KeyMoment(
        fen=tactic.fen,
        side_to_move=side,
        ply=tactic.ply,
        move_number=tactic.ply // 2 + 1,
        played_uci=tactic.blunder_uci,
        best_line=list(tactic.moves),
        # Opponent's blunder is not "your move" — leave played empty for Review.
        played_line=[],
        eval_before_cp=None,
        eval_before_mate=None,
        eval_after_played_cp=None,
        eval_after_played_mate=None,
        eval_after_best_cp=None,
        eval_after_best_mate=1 if tactic.category == "Mate" else None,
        winpct_before=score_to_winpct(0, None),
        winpct_after_played=score_to_winpct(0, None),
        winpct_after_best=win_best,
        winpct_loss=0.0,
        severity=severity,
        findability=1.0,
        multipv_gap=0.0,
        kind="opportunity",
        preferred_mode="review",
        opponent_swing=win_best,
        source="tactics",
    )
