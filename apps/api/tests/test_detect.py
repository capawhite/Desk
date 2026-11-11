import chess

from app.engine.stockfish import FenAnalysis, PvLine
from app.pipeline.detect import (
    KeyMoment,
    build_moment,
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


def test_build_moment_best_move_can_be_excellent():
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
    moment = build_moment(board, before, after, chess.Move.from_uci("e2e4"), ply=0)
    assert moment is not None
    assert moment.severity == "excellent"
    assert moment.winpct_loss == 0
    assert moment.played_uci == "e2e4"
    assert moment.best_line[0] == "e2e4"

    close = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["e2e4"], score_cp=30, score_mate=None),
            PvLine(rank=2, uci=["d2d4"], score_cp=20, score_mate=None),
        ],
    )
    assert build_moment(board, close, after, chess.Move.from_uci("e2e4"), ply=0) is None


def test_build_moment_small_loss_can_be_good():
    fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    board = chess.Board(fen)
    before = _analysis(
        fen,
        [
            PvLine(rank=1, uci=["e2e4"], score_cp=80, score_mate=None),
            PvLine(rank=2, uci=["d2d4"], score_cp=-200, score_mate=None),
        ],
    )
    # Opponent to move at −40 ⇒ the player is still about +40, a few points off best.
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["e7e5"], score_cp=-40, score_mate=None)],
    )
    moment = build_moment(board, before, after, chess.Move.from_uci("a2a3"), ply=0)
    assert moment is not None
    assert moment.severity == "good"
    assert 2 < moment.winpct_loss <= 5


def test_build_moment_keeps_a_winning_excellent_move():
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
    moment = build_moment(board, before, after, chess.Move.from_uci("e2e4"), ply=0)
    assert moment is not None
    assert moment.severity == "excellent"
    assert moment.winpct_after_played > 90


def test_sound_minor_piece_sacrifice_is_brilliant():
    # Queen takes the rook; the opponent's best reply takes the queen back.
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
    moment = build_moment(board, before, after, sac, ply=0)
    assert moment is not None
    assert moment.severity == "brilliant"
    assert moment.winpct_loss == 0
    assert moment.winpct_before < 90


def test_equal_trade_is_not_brilliant():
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
    moment = build_moment(board, before, after, trade, ply=0)
    assert moment is not None
    assert moment.severity == "excellent"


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


def test_pick_top_moments_adds_a_few_positive_cards():
    def mk(loss: float, severity: str, gap: float) -> KeyMoment:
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
            multipv_gap=gap,
        )

    mistake = mk(40, "mistake", 10)
    brilliant = mk(0, "brilliant", 20)
    excellents = [mk(0, "excellent", gap) for gap in (18, 12, 8)]
    good = mk(4, "good", 10)
    picked = pick_top_moments([mistake, brilliant, *excellents, good], cap=1)
    assert [m.severity for m in picked] == ["mistake", "brilliant", "excellent", "excellent"]
    assert [m.multipv_gap for m in picked if m.severity == "excellent"] == [18, 12]

    only_good = pick_top_moments([mk(25, "mistake", 10), mk(4, "good", 20), mk(3, "good", 8)], cap=3)
    assert [m.severity for m in only_good] == ["mistake", "good"]
    assert only_good[1].multipv_gap == 20
