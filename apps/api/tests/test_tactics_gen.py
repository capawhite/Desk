"""Vitogit-style tactics_gen unit tests (no Stockfish required)."""

from __future__ import annotations

from unittest.mock import patch

import chess
import chess.engine

from app.engine.stockfish import FenAnalysis, PvLine
from app.pipeline.detect import KeyMoment
from app.pipeline.tactics_gen import (
    _mix_card_cap,
    board_key,
    find_cards_in_game,
    find_tactics_in_game,
    investigate,
    player_blunder_swing,
    tactic_to_moment,
    try_build_tactic,
)


def test_board_key_uses_placement_and_stm():
    a = "8/8/8/8/8/8/8/4K2k w - - 0 1"
    b = "8/8/8/8/8/8/8/4K2k w - - 5 40"
    c = "8/8/8/8/8/8/8/4K2k b - - 0 1"
    assert board_key(a) == board_key(b)
    assert board_key(a) != board_key(c)


def test_investigate_even_to_winning_cp():
    board = chess.Board()
    assert investigate(chess.engine.Cp(20), chess.engine.Cp(350), board) is True
    assert investigate(chess.engine.Cp(20), chess.engine.Cp(50), board) is False


def test_try_build_tactic_rejects_ambiguous_short_line():
    fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
    board = chess.Board(fen)

    def play(b: chess.Board, depth: int):
        move = next(iter(b.legal_moves))
        return move, chess.engine.Cp(-50)

    def analyse(b: chess.Board, depth: int):
        return chess.engine.Cp(-40)

    assert (
        try_build_tactic(
            board,
            chess.Move.from_uci("e7e5"),
            depth=4,
            strict=True,
            play=play,
            analyse=analyse,
        )
        is None
    )


def test_investigate_accepts_custom_thresholds():
    board = chess.Board()
    assert investigate(chess.engine.Cp(20), chess.engine.Cp(160), board, win_cp=150, even_cp=130) is True
    assert investigate(chess.engine.Cp(20), chess.engine.Cp(160), board, win_cp=200, even_cp=110) is False


def test_try_build_rejects_hanging_piece_solution():
    """Bc7-style: play() claims a win but legal analysis / soundness must reject."""
    before = chess.Board("r2qkbnr/ppp2p2/4p1bp/3p4/3P1BP1/1QNPPP2/PP6/R3K1NR b KQkq - 0 12")
    root = before.copy()
    root.push(chess.Move.from_uci("b7b6"))
    root_fen = root.board_fen()

    def play(b: chess.Board, depth: int):
        if b.board_fen() == root_fen and b.turn == chess.WHITE:
            return chess.Move.from_uci("f4c7"), chess.engine.Cp(250)
        # After Bc7, prefer the blunder reply Qd7 (not taking)
        if b.piece_at(chess.C7) and b.piece_at(chess.C7).piece_type == chess.BISHOP:
            if chess.Move.from_uci("d8d7") in b.legal_moves:
                return chess.Move.from_uci("d8d7"), chess.engine.Cp(50)
        return next(iter(b.legal_moves)), chess.engine.Cp(0)

    def analyse(b: chess.Board, depth: int):
        # After white Bc7, black to move is winning (can take the bishop).
        if b.turn == chess.BLACK and b.piece_at(chess.C7) and b.piece_at(chess.C7).color == chess.WHITE:
            return chess.engine.Cp(280)
        # After Qxc7, white is worse.
        if b.turn == chess.WHITE and b.piece_at(chess.C7) and b.piece_at(chess.C7).piece_type == chess.QUEEN:
            return chess.engine.Cp(-250)
        # Nb5-style good move leaves black suffering.
        if b.turn == chess.BLACK:
            return chess.engine.Cp(-220)
        return chess.engine.Cp(200)

    assert (
        try_build_tactic(
            before,
            chess.Move.from_uci("b7b6"),
            depth=4,
            strict=False,
            play=play,
            analyse=analyse,
        )
        is None
    )


def test_find_tactics_filters_player_color_and_dedupes_boards():
    """Forced mate-ish sequence with stub engine — only white-to-move tactics kept."""
    # Scholar's mate style fragment
    root = chess.Board()
    moves = [
        chess.Move.from_uci("e2e4"),
        chess.Move.from_uci("e7e5"),
        chess.Move.from_uci("d1h5"),
        chess.Move.from_uci("b8c6"),
        chess.Move.from_uci("f1c4"),
        chess.Move.from_uci("g8f6"),
        chess.Move.from_uci("h5f7"),
    ]

    call = {"n": 0}

    def analyse(b: chess.Board, depth: int):
        call["n"] += 1
        # After black's f6, white mates — big swing into mate.
        if b.is_checkmate():
            return chess.engine.Mate(-0)  # unused
        # Rough: before mate move position → large white swing for investigate
        if "Q" in b.fen() and b.turn == chess.BLACK and call["n"] > 4:
            return chess.engine.Cp(-400)
        if b.turn == chess.WHITE and call["n"] > 5:
            return chess.engine.Mate(1)
        return chess.engine.Cp(0)

    def play(b: chess.Board, depth: int):
        # Prefer mate if available
        for m in b.legal_moves:
            b.push(m)
            mate = b.is_checkmate()
            b.pop()
            if mate:
                return m, chess.engine.Mate(1)
        m = next(iter(b.legal_moves), None)
        return m, chess.engine.Cp(100)

    # Without a real investigate hit this may return []. Still validates no crash + filter.
    tactics = find_tactics_in_game(
        root.fen(),
        moves,
        player_color=chess.WHITE,
        depth=4,
        strict=False,
        max_tactics=5,
        play=play,
        analyse=analyse,
    )
    keys = [board_key(t.fen) for t in tactics]
    assert len(keys) == len(set(keys))
    for t in tactics:
        assert chess.Board(t.fen).turn == chess.WHITE
        moment = tactic_to_moment(t)
        assert moment.source == "tactics"
        assert moment.severity in ("excellent", "brilliant")
        assert moment.best_line
        assert moment.played_line == []
        assert moment.kind == "opportunity"


def _km(**kwargs) -> KeyMoment:
    base = dict(
        fen="8/8/8/8/8/8/8/4K2k w - - 0 1",
        side_to_move="w",
        ply=10,
        move_number=6,
        played_uci="e2e4",
        best_line=["e2e4"],
        played_line=["e2e4"],
        eval_before_cp=0,
        eval_before_mate=None,
        eval_after_played_cp=-200,
        eval_after_played_mate=None,
        eval_after_best_cp=50,
        eval_after_best_mate=None,
        winpct_before=50.0,
        winpct_after_played=30.0,
        winpct_after_best=55.0,
        winpct_loss=20.0,
        severity="mistake",
        findability=0.5,
        multipv_gap=10.0,
        kind="own",
        preferred_mode="review",
        opponent_swing=0.0,
        source="detect",
    )
    base.update(kwargs)
    return KeyMoment(**base)


def test_mix_card_cap_prefers_own_errors_then_opportunities():
    moments = [
        _km(fen="8/8/8/8/8/8/4P3/4K2k w - - 0 1", winpct_loss=15.0, kind="own"),
        _km(fen="8/8/8/8/8/8/3P4/4K2k w - - 0 1", winpct_loss=40.0, kind="own", severity="blunder"),
        _km(
            fen="8/8/8/8/8/8/2P5/4K2k w - - 0 1",
            kind="opportunity",
            winpct_loss=0.0,
            severity="excellent",
            played_line=[],
            opponent_swing=75.0,
            source="tactics",
        ),
    ]
    picked = _mix_card_cap(moments, max_cards=2)
    assert len(picked) == 2
    assert picked[0].winpct_loss == 40.0
    assert picked[1].kind == "own"
    picked3 = _mix_card_cap(moments, max_cards=3)
    assert [m.kind for m in picked3] == ["own", "own", "opportunity"]


def test_player_blunder_swing_catches_spoiled_advantage():
    """+1.8 → −1.7 (player POV) looks like +180 → +170 STM and investigate misses it."""
    board = chess.Board()
    assert investigate(chess.engine.Cp(180), chess.engine.Cp(170), board) is False
    assert (
        player_blunder_swing(
            chess.engine.Cp(180),
            chess.engine.Cp(170),
            win_cp=180,
            even_cp=120,
        )
        is True
    )
    # Already lost before — ignore.
    assert (
        player_blunder_swing(
            chess.engine.Cp(-250),
            chess.engine.Cp(300),
            win_cp=180,
            even_cp=120,
        )
        is False
    )


def test_find_cards_maps_opp_side_tactic_to_own_error():
    """Opponent-to-move tactic after our slip → own card on the before-board."""
    before_fen = "6k1/5ppp/8/8/8/8/5PPP/4Q1K1 w - - 0 1"
    blunder = chess.Move.from_uci("e1e8")  # hangs queen / nonsense check idea
    before = chess.Board(before_fen)
    after = before.copy()
    after.push(blunder)
    assert after.turn == chess.BLACK

    from app.pipeline.tactics_gen import Tactic

    fake_tactic = Tactic(
        fen=after.fen(),
        blunder_uci=blunder.uci(),
        moves=["g8h8", "e8e5", "h8g8"],
        category="Material",
        ply=0,
        strict=False,
    )

    def analyse(b: chess.Board, depth: int):
        # After our blunder, black STM is clearly better → player_blunder_swing.
        if b.fen() == after.fen():
            return chess.engine.Cp(200)
        return chess.engine.Cp(180)

    def play(b: chess.Board, depth: int):
        return next(iter(b.legal_moves)), chess.engine.Cp(0)

    def analyze_board(b: chess.Board, depth: int, multipv: int) -> FenAnalysis:
        if b.fen() == before.fen():
            return FenAnalysis(
                fen=b.fen(),
                lines=[
                    PvLine(rank=1, uci=["e1a5"], score_cp=180, score_mate=None),
                    PvLine(rank=2, uci=["e1e2"], score_cp=100, score_mate=None),
                    PvLine(rank=3, uci=["g2g3"], score_cp=80, score_mate=None),
                ],
                from_cache=False,
            )
        # After played: black to move, black is winning → player POV flips to loss.
        return FenAnalysis(
            fen=b.fen(),
            lines=[PvLine(rank=1, uci=["g8h8"], score_cp=250, score_mate=None)],
            from_cache=False,
        )

    with patch("app.pipeline.tactics_gen.try_build_tactic", return_value=fake_tactic):
        moments = find_cards_in_game(
            before_fen,
            [blunder],
            player_color=chess.WHITE,
            depth=4,
            strict=False,
            max_cards=5,
            win_cp=180,
            even_cp=120,
            play=play,
            analyse=analyse,
            include_own_errors=True,
            analyze_board=analyze_board,
        )

    assert len(moments) == 1
    m = moments[0]
    assert m.kind == "own"
    assert m.source == "tactics"
    assert m.severity in ("inaccuracy", "mistake", "blunder")
    assert board_key(m.fen) == board_key(before_fen)
    assert m.played_uci == blunder.uci()
    assert m.best_line[0] == "e1a5"


def test_find_cards_user_side_tactic_stays_opportunity():
    before_fen = "6k1/5ppp/8/8/8/8/5PPP/4Q1K1 b - - 0 1"
    blunder = chess.Move.from_uci("g8h8")
    before = chess.Board(before_fen)
    after = before.copy()
    after.push(blunder)
    assert after.turn == chess.WHITE

    from app.pipeline.tactics_gen import Tactic

    fake_tactic = Tactic(
        fen=after.fen(),
        blunder_uci=blunder.uci(),
        moves=["e1e8", "h8g8", "e8e5"],
        category="Material",
        ply=0,
        strict=False,
    )

    def analyse(b: chess.Board, depth: int):
        if b.fen() == after.fen():
            return chess.engine.Cp(350)
        return chess.engine.Cp(20)

    def play(b: chess.Board, depth: int):
        return next(iter(b.legal_moves)), chess.engine.Cp(0)

    with patch("app.pipeline.tactics_gen.try_build_tactic", return_value=fake_tactic):
        moments = find_cards_in_game(
            before_fen,
            [blunder],
            player_color=chess.WHITE,
            depth=4,
            strict=False,
            max_cards=5,
            play=play,
            analyse=analyse,
            include_own_errors=True,
        )

    assert len(moments) == 1
    assert moments[0].kind == "opportunity"
    assert moments[0].severity == "excellent"
    assert board_key(moments[0].fen) == board_key(after.fen())
