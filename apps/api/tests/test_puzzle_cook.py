"""Lichess-style puzzle cook — uniqueness and swing gates."""

from __future__ import annotations

import chess

from app.engine.stockfish import FenAnalysis, PvLine
from app.pipeline.puzzle_cook import (
    UNIQUE_WIN_CHANCES_GAP,
    cook_advantage,
    is_up_in_material,
    is_valid_attack,
    try_cook_position,
    win_chances,
)


def test_win_chances_mate_and_cp():
    assert win_chances(None, 1) == 1.0
    assert win_chances(None, -3) == -1.0
    assert win_chances(0, None) == 0.0
    assert win_chances(500, None) > 0.5
    assert win_chances(-500, None) < -0.5


def test_unique_attack_requires_clear_gap():
    # ~equal alternatives — not unique
    assert not is_valid_attack(100, None, 80, None)
    # Clear gap (above UNIQUE_WIN_CHANCES_GAP)
    assert is_valid_attack(600, None, -200, None)
    assert win_chances(600, None) > win_chances(-200, None) + UNIQUE_WIN_CHANCES_GAP
    # Only one line
    assert is_valid_attack(100, None, None, None, only_one_line=True)


def test_mate_in_one_unique_enough():
    assert is_valid_attack(None, 1, 50, None)  # mate vs small non-mate
    assert not is_valid_attack(None, 1, None, 1)  # two mates — lite reject


def test_up_in_material_skips_free_recapture_starts():
    # White up a knight (black missing g8 knight)
    board = chess.Board("rnbqkb1r/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")
    assert is_up_in_material(board, chess.WHITE)
    assert not is_up_in_material(board, chess.BLACK)


def _analysis(fen: str, lines: list[PvLine]) -> FenAnalysis:
    return FenAnalysis(fen=fen, lines=lines, from_cache=False)


def test_try_cook_rejects_no_swing():
    fen = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1"
    board = chess.Board(fen)

    def analyze(_fen: str) -> FenAnalysis:
        # Winning but no swing vs prev (prev already similar)
        return _analysis(
            fen,
            [
                PvLine(1, ["e1e8"], 500, None),
                PvLine(2, ["e1e7"], -100, None),
            ],
        )

    assert (
        try_cook_position(
            board,
            prev_cp=450,
            prev_mate=None,
            analyze=analyze,
            min_player_plies=2,
        )
        is None
    )


def test_cook_advantage_requires_unique_player_moves():
    """Ambiguous first move → no puzzle."""
    fen = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1"
    board = chess.Board(fen)

    def analyze(_fen: str) -> FenAnalysis:
        return _analysis(
            fen,
            [
                PvLine(1, ["e1e8"], 300, None),
                PvLine(2, ["a2a3"], 280, None),  # almost as good
            ],
        )

    assert not cook_advantage(board, chess.WHITE, analyze)


def test_try_cook_skips_when_already_up_material():
    fen = "rnbqkb1r/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    board = chess.Board(fen)

    def analyze(_f: str) -> FenAnalysis:
        return _analysis(
            fen,
            [
                PvLine(1, ["e2e4"], 800, None),
                PvLine(2, ["d2d4"], -50, None),
            ],
        )

    assert (
        try_cook_position(board, prev_cp=-200, prev_mate=None, analyze=analyze) is None
    )


def test_cook_mate_unique_mate_in_one():
    fen = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1"
    board = chess.Board(fen)
    after = board.copy(stack=False)
    after.push(chess.Move.from_uci("e1e8"))
    assert after.is_checkmate()

    replies = {
        fen: _analysis(
            fen,
            [
                PvLine(1, ["e1e8"], None, 1),
                PvLine(2, ["g2g3"], 0, None),
            ],
        ),
        after.fen(): _analysis(after.fen(), []),
    }

    def analyze(f: str) -> FenAnalysis:
        return replies.get(f) or _analysis(f, [PvLine(1, ["a2a3"], 0, None)])

    from app.pipeline.puzzle_cook import cook_mate

    assert cook_mate(board, chess.WHITE, analyze) == ["e1e8"]
