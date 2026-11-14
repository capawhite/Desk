import chess

from app.engine.stockfish import FenAnalysis, PvLine
from app.pipeline.detect import (
    KeyMoment,
    build_moment,
    build_opportunity_moment,
    drop_best_line_continuations,
    is_same_combination,
    material_offered,
    pick_top_moments,
)
from app.pipeline.winpct import score_to_winpct


def _analysis(fen: str, lines):
    return FenAnalysis(fen=fen, lines=lines, from_cache=False)


def test_build_moment_detects_mistake_swing():
    fen = "r1bqk2r/ppp1bppp/3p1n2/n2P4/4P3/3B4/PPP2PPP/RNBQ1RK1 w kq - 2 9"
    board = chess.Board(fen)
    before = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["b2b4", "a5c6"], score_cp=40, score_mate=None),
            PvLine(rank=2, uci=["c2c3"], score_cp=10, score_mate=None),
        ],
    )
    # After f2f4, opponent to move — +220 for opponent ⇒ player −220
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["f6g4"], score_cp=220, score_mate=None)],
    )
    played = chess.Move.from_uci("f2f4")
    moment = build_moment(board, before, after, played, ply=16, min_findability=0.0)
    assert moment is not None
    assert moment.severity in ("mistake", "blunder")
    assert moment.played_line == ["f2f4"]
    assert moment.best_line[0] == "b2b4"
    assert moment.winpct_loss >= 20
    assert moment.winpct_after_best == score_to_winpct(40, None)


def test_build_moment_best_move_is_not_an_excellent_card():
    """Engine-matching moves are not flashcards — cook must vet positives."""
    fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    board = chess.Board(fen)
    before = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["e2e4"], score_cp=30, score_mate=None),
            PvLine(rank=2, uci=["a2a3"], score_cp=-200, score_mate=None),
        ],
    )
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["e7e5"], score_cp=-10, score_mate=None)],
    )
    assert build_moment(board, before, after, chess.Move.from_uci("e2e4"), ply=0) is None


def test_build_moment_small_loss_is_not_a_good_card():
    fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    board = chess.Board(fen)
    before = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["e2e4"], score_cp=80, score_mate=None),
            PvLine(rank=2, uci=["d2d4"], score_cp=-200, score_mate=None),
        ],
    )
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["e7e5"], score_cp=-40, score_mate=None)],
    )
    assert build_moment(board, before, after, chess.Move.from_uci("a2a3"), ply=0) is None


def test_build_moment_winning_best_move_is_not_excellent():
    fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    board = chess.Board(fen)
    before = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["e2e4"], score_cp=800, score_mate=None),
            PvLine(rank=2, uci=["a2a3"], score_cp=0, score_mate=None),
        ],
    )
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["e7e5"], score_cp=-800, score_mate=None)],
    )
    assert build_moment(board, before, after, chess.Move.from_uci("e2e4"), ply=0) is None


def test_sound_sacrifice_best_move_is_not_homemade_brilliant():
    fen = "q3k3/8/8/8/r7/8/8/3QK3 w - - 0 1"
    board = chess.Board(fen)
    sac = chess.Move.from_uci("d1a4")
    assert material_offered(board, sac, "a8a4") >= 3
    before = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["d1a4"], score_cp=40, score_mate=None),
            PvLine(rank=2, uci=["d1d2"], score_cp=-300, score_mate=None),
        ],
    )
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["a8a4"], score_cp=-40, score_mate=None)],
    )
    assert build_moment(board, before, after, sac, ply=0) is None


def test_equal_trade_best_move_is_not_excellent():
    fen = "4k3/8/8/5p2/4n3/2N5/8/4K3 w - - 0 1"
    board = chess.Board(fen)
    trade = chess.Move.from_uci("c3e4")
    assert material_offered(board, trade, "f5e4") == 0
    before = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["c3e4"], score_cp=40, score_mate=None),
            PvLine(rank=2, uci=["c3a4"], score_cp=-300, score_mate=None),
        ],
    )
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["f5e4"], score_cp=-40, score_mate=None)],
    )
    assert build_moment(board, before, after, trade, ply=0) is None


def test_estoyatodo_qxe6_recapture_is_not_detect_excellent():
    """Regression: EstoyATodo vs chessoppa44 move 14 Qxe6 — obvious recapture."""
    fen = "r2qkb1r/1p2p1p1/p2pbn1p/4n3/4P3/1QN5/PP3PPP/R1B2RK1 w - - 0 14"
    board = chess.Board(fen)
    before = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["b3e6"], score_cp=-245, score_mate=None),
            PvLine(rank=2, uci=["b3c2"], score_cp=-492, score_mate=None),
            PvLine(rank=3, uci=["b3d1"], score_cp=-531, score_mate=None),
        ],
    )
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["d8c7"], score_cp=275, score_mate=None)],
    )
    assert build_moment(board, before, after, chess.Move.from_uci("b3e6"), ply=26) is None


def test_unsound_sacrifice_stays_a_blunder():
    fen = "4k3/8/8/8/r7/8/8/3QK3 w - - 0 1"
    board = chess.Board(fen)
    before = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["d1d2"], score_cp=200, score_mate=None),
            PvLine(rank=2, uci=["d1a4"], score_cp=-800, score_mate=None),
        ],
    )
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["a4a1"], score_cp=800, score_mate=None)],
    )
    moment = build_moment(board, before, after, chess.Move.from_uci("d1a4"), ply=0, min_findability=0.0)
    assert moment is not None
    assert moment.severity == "blunder"


def test_material_offered_counts_a_hanging_minor_piece():
    hanging = chess.Board("4k3/8/8/8/1p6/8/8/N3K3 w - - 0 1")
    knight = chess.Move.from_uci("a1a3")
    assert material_offered(hanging, knight, "b4a3") >= 3
    assert material_offered(hanging, knight, "e8e7") == 0
    defended = chess.Board("4k3/8/8/8/1p6/8/1P6/N3K3 w - - 0 1")
    assert material_offered(defended, knight, "b4a3") == 0


def test_drop_best_line_continuations_keeps_puzzle_start():
    def mk(fen: str, ply: int, best: list[str], played: str) -> KeyMoment:
        return KeyMoment(
            fen=fen,
            side_to_move="b" if " b " in fen else "w",
            ply=ply,
            move_number=ply // 2 + 1,
            played_uci=played,
            best_line=best,
            played_line=[played],
            eval_before_cp=0,
            eval_before_mate=None,
            eval_after_played_cp=0,
            eval_after_played_mate=None,
            eval_after_best_cp=0,
            eval_after_best_mate=None,
            winpct_before=90,
            winpct_after_played=90,
            winpct_after_best=90,
            winpct_loss=0,
            severity="excellent",
            findability=0.8,
            multipv_gap=20,
        )

    start = mk(
        "r4rk1/p7/1q2b2p/3p1pp1/2P2p2/8/PPQN1nPP/R1B2RK1 b - - 2 21",
        41,
        ["f2h3", "g1h1", "b6g1", "f1g1", "h3f2"],
        "f2h3",
    )
    later = mk(
        "r4rk1/p7/4b2p/3p1pp1/2P2p2/7n/PPQN2PP/R1B3RK b - - 0 23",
        45,
        ["h3f2"],
        "h3f2",
    )
    kept = drop_best_line_continuations([later, start])
    assert kept == [start]


def test_same_combination_near_ply_side_branch():
    """A blunder two plies before an excellent can still be the same attack."""

    def mk(fen: str, ply: int, best: list[str], played: list[str], severity: str) -> KeyMoment:
        return KeyMoment(
            fen=fen,
            side_to_move="w",
            ply=ply,
            move_number=ply // 2 + 1,
            played_uci=played[0],
            best_line=best,
            played_line=played,
            eval_before_cp=0,
            eval_before_mate=None,
            eval_after_played_cp=0,
            eval_after_played_mate=None,
            eval_after_best_cp=0,
            eval_after_best_mate=None,
            winpct_before=50,
            winpct_after_played=20 if severity == "blunder" else 80,
            winpct_after_best=80,
            winpct_loss=30 if severity == "blunder" else 0,
            severity=severity,
            findability=0.8,
            multipv_gap=20,
        )

    earlier = mk(
        "r1b3nr/pp1nk2p/5q1b/2p1N2Q/3PPp1p/BP6/P1P3P1/RN3RK1 w - - 0 14",
        26,
        ["b1c3", "d7e5", "c3d5", "e7e6", "d5f6", "g8f6"],
        ["f1d1"],
        "blunder",
    )
    later = mk(
        "r1b3nr/pp2k2p/5q1b/2p1n2Q/3PPp1p/BP6/P1P3P1/RN1R2K1 w - - 0 15",
        28,
        ["a3c5", "e7e6", "h5e8", "f6e7", "c5e7", "g8e7"],
        ["a3c5"],
        "excellent",
    )
    assert is_same_combination(earlier, later)
    assert drop_best_line_continuations([earlier, later]) == [earlier]


def test_pick_top_moments_keeps_largest_swings():
    def mk(loss: float, find: float = 0.5) -> KeyMoment:
        return KeyMoment(
            fen="8/8/8/8/8/8/8/4K2k w - - 0 1",
            side_to_move="w",
            ply=0,
            move_number=1,
            played_uci="e1f1",
            best_line=["e1d1"],
            played_line=["e1f1"],
            eval_before_cp=0,
            eval_before_mate=None,
            eval_after_played_cp=-100,
            eval_after_played_mate=None,
            eval_after_best_cp=0,
            eval_after_best_mate=None,
            winpct_before=50,
            winpct_after_played=50 - loss,
            winpct_after_best=50,
            winpct_loss=loss,
            severity="mistake",
            findability=find,
            multipv_gap=10,
        )

    top = pick_top_moments([mk(15), mk(40), mk(25), mk(10)], cap=2)
    assert [m.winpct_loss for m in top] == [40, 25]


def test_pick_top_moments_keeps_cook_positives_not_detect_excellents():
    def mk(loss: float, severity: str, *, source: str = "detect", ply: int = 0) -> KeyMoment:
        return KeyMoment(
            fen="8/8/8/8/8/8/8/4K2k w - - 0 1",
            side_to_move="w",
            ply=ply,
            move_number=1,
            played_uci="e1f1",
            best_line=["e1d1", "h1g1", "e1e8"],
            played_line=["e1f1"],
            eval_before_cp=0,
            eval_before_mate=None,
            eval_after_played_cp=0,
            eval_after_played_mate=None,
            eval_after_best_cp=0,
            eval_after_best_mate=None,
            winpct_before=50,
            winpct_after_played=50 - loss,
            winpct_after_best=50,
            winpct_loss=loss,
            severity=severity,
            findability=0.5,
            multipv_gap=18,
            source=source,
            kind="opportunity" if source == "cook" else "own",
        )

    mistake = mk(40, "mistake", ply=5)
    detect_excellent = mk(0, "excellent", source="detect", ply=8)
    cook_excellent = mk(0, "excellent", source="cook", ply=12)
    cook_brilliant = mk(0, "brilliant", source="cook", ply=20)
    picked = pick_top_moments(
        [mistake, detect_excellent, cook_excellent, cook_brilliant],
        cap=1,
        cook_cap=2,
    )
    assert [m.severity for m in picked] == ["mistake", "brilliant", "excellent"]
    assert all(m.source == "cook" for m in picked if m.severity in ("excellent", "brilliant"))
    assert detect_excellent not in picked


def test_build_opportunity_found_best_is_not_homemade_excellent():
    """Finding the punish after an opp swing is cook's job, not detect excellents."""
    fen_opp = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2"
    fen_our = "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 1 3"
    board_our = chess.Board(fen_our)
    before_opp = _analysis(
        fen_opp,
        [PvLine(rank=1, uci=["b8c6"], score_cp=0, score_mate=None)],
    )
    our_stm = _analysis(
        fen_our,
        [
            PvLine(rank=1, uci=["f3e5"], score_cp=300, score_mate=None),
            PvLine(rank=2, uci=["d2d4"], score_cp=-50, score_mate=None),
        ],
    )
    after_ours = _analysis(
        "after_ours",
        [PvLine(rank=1, uci=["d7d6"], score_cp=-280, score_mate=None)],
    )
    assert (
        build_opportunity_moment(
            board_our,
            our_stm,
            before_opp,
            opp_ply=3,
            our_played=chess.Move.from_uci("f3e5"),
            after_our_played=after_ours,
        )
        is None
    )


def test_build_opportunity_moment_when_we_miss_punishment():
    fen_opp = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2"
    fen_our = "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 1 3"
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
    # Soft reply leaves opp better again (opp STM +200 ⇒ us −200).
    after_ours = _analysis(
        "after_ours",
        [PvLine(rank=1, uci=["e5e4"], score_cp=200, score_mate=None)],
    )
    moment = build_opportunity_moment(
        board_our,
        our_stm,
        before_opp,
        opp_ply=3,
        our_played=chess.Move.from_uci("d2d3"),
        after_our_played=after_ours,
    )
    assert moment is not None
    assert moment.kind == "opportunity"
    assert moment.preferred_mode == "improve"
    assert moment.severity in ("mistake", "blunder")
    assert moment.opponent_swing >= 20
    assert moment.winpct_loss >= 20


def test_build_opportunity_rejects_small_opponent_swing():
    fen_opp = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1"
    fen_our = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1"
    board_our = chess.Board(fen_our)
    before_opp = _analysis(
        fen_opp,
        [PvLine(rank=1, uci=["e7e5"], score_cp=0, score_mate=None)],
    )
    our_stm = _analysis(
        fen_our,
        [
            PvLine(rank=1, uci=["g1f3"], score_cp=30, score_mate=None),
            PvLine(rank=2, uci=["d2d4"], score_cp=-10, score_mate=None),
        ],
    )
    assert (
        build_opportunity_moment(board_our, our_stm, before_opp, opp_ply=1)
        is None
    )


def test_own_blunder_is_not_opportunity():
    fen = "r1bqk2r/ppp1bppp/3p1n2/n2P4/4P3/3B4/PPP2PPP/RNBQ1RK1 w kq - 2 9"
    board = chess.Board(fen)
    before = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["b2b4", "a5c6"], score_cp=40, score_mate=None),
            PvLine(rank=2, uci=["c2c3"], score_cp=10, score_mate=None),
        ],
    )
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["f6g4"], score_cp=220, score_mate=None)],
    )
    moment = build_moment(
        board, before, after, chess.Move.from_uci("f2f4"), ply=16, min_findability=0.0
    )
    assert moment is not None
    assert moment.kind == "own"
    assert moment.severity in ("mistake", "blunder")
    assert moment.opponent_swing == 0.0


def test_pick_top_moments_budgets_cook_and_dedupes_same_ply():
    def own(ply: int, loss: float, severity: str = "mistake") -> KeyMoment:
        return KeyMoment(
            fen="8/8/8/8/8/8/8/4K2k w - - 0 1",
            side_to_move="w",
            ply=ply,
            move_number=ply // 2 + 1,
            played_uci="e1f1",
            best_line=["e1d1"],
            played_line=["e1f1"],
            eval_before_cp=0,
            eval_before_mate=None,
            eval_after_played_cp=-100,
            eval_after_played_mate=None,
            eval_after_best_cp=0,
            eval_after_best_mate=None,
            winpct_before=50,
            winpct_after_played=50 - loss,
            winpct_after_best=50,
            winpct_loss=loss,
            severity=severity,
            findability=0.5,
            multipv_gap=10,
            kind="own",
            source="detect",
        )

    def cook(ply: int, swing: float, severity: str = "excellent") -> KeyMoment:
        return KeyMoment(
            fen="8/8/8/8/8/8/8/4K2k w - - 0 1",
            side_to_move="w",
            ply=ply,
            move_number=ply // 2 + 1,
            played_uci="e1d1",
            best_line=["e1d1", "h1g1", "d1d8"],
            played_line=[],
            eval_before_cp=200,
            eval_before_mate=None,
            eval_after_played_cp=200,
            eval_after_played_mate=None,
            eval_after_best_cp=200,
            eval_after_best_mate=None,
            winpct_before=70,
            winpct_after_played=70,
            winpct_after_best=70,
            winpct_loss=0,
            severity=severity,
            findability=0.7,
            multipv_gap=35,
            kind="opportunity",
            preferred_mode="review",
            opponent_swing=swing,
            source="cook",
        )

    moments = [
        own(5, 40),
        cook(10, 35),
        own(10, 30),  # same ply as cook — dropped
        cook(20, 50),
        cook(22, 22),
    ]
    picked = pick_top_moments(moments, cap=2, cook_cap=2)
    assert picked[0].ply == 5 and picked[0].source == "detect"
    cooks = [m for m in picked if m.source == "cook"]
    assert len(cooks) == 2
    assert {m.ply for m in cooks} == {10, 20}
    assert all(m.ply != 10 or m.source == "cook" for m in picked)
