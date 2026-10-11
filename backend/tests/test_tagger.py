import chess

from app.pipeline.detect import KeyMoment
from app.tagging import get_tagger, stub_tagger


def _moment(**kwargs) -> KeyMoment:
    defaults = dict(
        fen="rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2",
        side_to_move="b",
        ply=3,
        move_number=2,
        played_uci="b8c6",
        best_line=["b8c6"],
        played_line=["b8c6"],
        eval_before_cp=20,
        eval_before_mate=None,
        eval_after_played_cp=15,
        eval_after_played_mate=None,
        eval_after_best_cp=20,
        eval_after_best_mate=None,
        winpct_before=55,
        winpct_after_played=40,
        winpct_after_best=55,
        winpct_loss=15,
        severity="inaccuracy",
        findability=0.2,
        multipv_gap=5,
    )
    defaults.update(kwargs)
    return KeyMoment(**defaults)


def test_stub_tagger_phase_and_severity():
    fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    tags = stub_tagger().tag(fen, ["e2e4"], _moment(fen=fen, severity="mistake", winpct_before=50))
    assert "mistake" in tags
    assert "opening" in tags


def test_stub_tagger_capture_check():
    # Scholar's mate style — best captures with check
    fen = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4"
    board = chess.Board(fen)
    assert board.is_capture(chess.Move.from_uci("h5f7"))
    tags = stub_tagger().tag(fen, ["h5f7"], _moment(fen=fen, severity="blunder", findability=0.6))
    assert "capture" in tags
    assert "check" in tags
    assert "only_move_ish" in tags


def test_get_tagger_returns_callable():
    tagger = get_tagger()
    fen = "8/8/8/8/8/8/8/4K2k w - - 0 1"
    tags = tagger.tag(fen, ["e1d1"], _moment(fen=fen, severity="mistake"))
    assert "mistake" in tags
