"""Own-error vs cook-vetted positive flashcard paths."""

from __future__ import annotations

import chess

from app.engine.stockfish import FenAnalysis, PvLine
from app.pipeline.detect import (
    KeyMoment,
    build_moment,
    build_opportunity_moment,
    cooked_puzzle_to_moment,
    pick_top_moments,
)
from app.pipeline.ingest import parse_pgn_for_player
from app.pipeline.puzzle_cook import CookedPuzzle, try_cook_position
from app.tagging.base import stub_tagger


def _analysis(fen: str, lines) -> FenAnalysis:
    return FenAnalysis(fen=fen, lines=lines, from_cache=False)


TINY_PGN = """
[Event "Opp blunder smoke"]
[White "DemoPlayer"]
[Black "Opponent"]
[Result "*"]

1. e4 e5 2. Nf3 *
"""


def test_tiny_pgn_fixture_own_error_and_cook_moment():
    ingest = parse_pgn_for_player(TINY_PGN, "DemoPlayer")
    assert len(ingest.games) == 1
    game = ingest.games[0]
    assert game.player_color == chess.WHITE

    board = game.board_root.copy(stack=False)
    befores = []
    for move in game.moves:
        befores.append(board.fen())
        board.push(move)

    moments = []
    own_before = _analysis(
        befores[0],
        [
            PvLine(rank=1, uci=["d2d4"], score_cp=40, score_mate=None),
            PvLine(rank=2, uci=["e2e4"], score_cp=10, score_mate=None),
        ],
    )
    own_after = _analysis(
        befores[1],
        [PvLine(rank=1, uci=["e7e5"], score_cp=250, score_mate=None)],
    )
    own = build_moment(
        chess.Board(befores[0]),
        own_before,
        own_after,
        game.moves[0],
        ply=0,
        min_findability=0.0,
    )
    assert own is not None
    assert own.source == "detect"
    moments.append(own)

    puzzle = CookedPuzzle(
        fen=befores[2],
        moves=("g1f3", "b8c6", "f3e5"),
        cp=350,
        ply=2,
        kind="advantage",
    )
    cook = cooked_puzzle_to_moment(puzzle, player_color=chess.WHITE)
    assert cook is not None
    assert cook.source == "cook"
    assert cook.severity == "excellent"
    moments.append(cook)

    picked = pick_top_moments(moments, cap=2)
    assert any(m.source == "detect" for m in picked)
    assert any(m.source == "cook" for m in picked)

    tagger = stub_tagger()
    for m in picked:
        tags = tagger.tag(m.fen, m.best_line, m)
        assert "cook" not in tags
        if m.source == "cook":
            assert "after_opponent_error" in tags


def test_import_loop_collects_opportunity_with_detect_and_cook():
    """Mirror analyze_job: own error + missed punishment + cook → pick_top keeps opportunity."""
    # Our STM after opp hung e5; we played a soft move instead of taking.
    fen_our = "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 1 3"
    fen_opp = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2"
    board_our = chess.Board(fen_our)

    before_opp = _analysis(
        fen_opp,
        [PvLine(rank=1, uci=["b8c6"], score_cp=0, score_mate=None)],
    )
    our_stm = _analysis(
        fen_our,
        [
            PvLine(rank=1, uci=["f3e5"], score_cp=400, score_mate=None),
            PvLine(rank=2, uci=["d2d3"], score_cp=0, score_mate=None),
        ],
    )
    after_ours = _analysis(
        "after_ours",
        [PvLine(rank=1, uci=["e5e4"], score_cp=200, score_mate=None)],
    )

    moments: list[KeyMoment] = []
    opportunity = build_opportunity_moment(
        board_our,
        our_stm,
        before_opp,
        opp_ply=3,
        our_played=chess.Move.from_uci("d2d3"),
        after_our_played=after_ours,
    )
    assert opportunity is not None
    moments.append(opportunity)

    # Separate earlier own blunder (detect path).
    fen_early = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1"
    own = build_moment(
        chess.Board(fen_early),
        _analysis(
            fen_early,
            [
                PvLine(rank=1, uci=["d2d4"], score_cp=40, score_mate=None),
                PvLine(rank=2, uci=["e2e4"], score_cp=10, score_mate=None),
            ],
        ),
        _analysis(
            "after_own",
            [PvLine(rank=1, uci=["e7e5"], score_cp=250, score_mate=None)],
        ),
        chess.Move.from_uci("e2e4"),
        ply=0,
        min_findability=0.0,
    )
    assert own is not None
    moments.append(own)

    cook = cooked_puzzle_to_moment(
        CookedPuzzle(
            fen=fen_our,
            moves=("f3e5", "b8c6", "e5c6"),
            cp=350,
            ply=4,
            kind="advantage",
        ),
        player_color=chess.WHITE,
    )
    assert cook is not None
    moments.append(cook)

    picked = pick_top_moments(moments, cap=3)
    assert any(m.kind == "opportunity" for m in picked)
    assert any(m.source == "cook" for m in picked)
    assert any(m.source == "detect" and m.kind != "opportunity" for m in picked)


def test_cooked_puzzle_to_moment_rejects_wrong_side():
    fen = "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2"
    puzzle = CookedPuzzle(
        fen=fen,
        moves=("b8c6", "f3e5", "c6e5"),
        cp=200,
        ply=3,
        kind="advantage",
    )
    assert cooked_puzzle_to_moment(puzzle, player_color=chess.WHITE) is None
    assert cooked_puzzle_to_moment(puzzle, player_color=chess.BLACK) is not None


def test_cooked_mate_in_one_is_excellent_not_brilliant():
    """Mate-in-1 is a strong find, not Chess.com-style !! (no piece sac)."""
    fen = "7k/6Q1/6K1/8/8/8/8/8 w - - 0 1"
    puzzle = CookedPuzzle(
        fen=fen,
        moves=("g7h7",),
        cp=999999999,
        ply=10,
        kind="mate",
    )
    cook = cooked_puzzle_to_moment(puzzle, player_color=chess.WHITE)
    assert cook is not None
    assert cook.source == "cook"
    assert cook.severity == "excellent"


def test_cooked_piece_sacrifice_is_brilliant():
    """Cooked best move that hangs a piece for a tactic → brilliant."""
    fen = "q3k3/8/8/8/r7/8/8/3QK3 w - - 0 1"
    puzzle = CookedPuzzle(
        fen=fen,
        moves=("d1a4", "a8a4"),
        cp=40,
        ply=0,
        kind="advantage",
    )
    cook = cooked_puzzle_to_moment(puzzle, player_color=chess.WHITE)
    assert cook is not None
    assert cook.severity == "brilliant"


def test_qxe6_recapture_try_cook_rejects():
    """EstoyATodo Qxe6 start should not cook (up material / mild restore)."""
    fen = "r2qkb1r/1p2p1p1/p2pbn1p/4n3/4P3/1QN5/PP3PPP/R1B2RK1 w - - 0 14"
    board = chess.Board(fen)

    def analyze(f: str) -> FenAnalysis:
        if f.split()[0] == fen.split()[0]:
            return _analysis(
                f,
                [
                    PvLine(1, ["b3e6", "d8c7"], -245, None),
                    PvLine(2, ["b3c2"], -492, None),
                ],
            )
        return _analysis(f, [PvLine(1, ["d8c7"], 245, None)])

    # Prev: after Ne6, before Bxe6 — White was not already crushing; still
    # White is up a piece on the Qxe6 board vs missing bishop trade context.
    # Material: bishop on e6 was just captured from Ne6 — board has B on e6 for black
    # and White to recapture. White is NOT up a full minor vs starting material
    # in a vacuum — is_up_in_material compares sides on this board.
    # Black has B+N+N vs White N — roughly equal minors. Cook may still reject
    # mild win without being down material (<400 and material_diff > -1).
    assert (
        try_cook_position(
            board,
            prev_cp=0,
            prev_mate=None,
            analyze=analyze,
            triggered=True,
            min_player_plies=2,
        )
        is None
    )
