import chess

from app.engine.stockfish import FenAnalysis, PvLine
from app.pipeline.detect import KeyMoment, build_moment, pick_top_moments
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


def test_build_moment_skips_best_move():
    fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    board = chess.Board(fen)
    before = _analysis(
        fen,
        [PvLine(rank=1, uci=["e2e4"], score_cp=30, score_mate=None)],
    )
    after = _analysis(
        "after",
        [PvLine(rank=1, uci=["e7e5"], score_cp=-30, score_mate=None)],
    )
    assert build_moment(board, before, after, chess.Move.from_uci("e2e4"), ply=0) is None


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
