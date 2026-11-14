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


def test_lichess_tagger_marks_a_fork():
    from app.tagging.lichess_adapt import lichess_themes, reference_available

    if not reference_available():
        return
    # Knight move, then the replies the engine line would include, so the fork
    # is not the final move (the Lichess tagger ignores the last move of a line).
    themes = lichess_themes(
        "8/8/8/3q4/N7/8/8/1K1k4 w - - 0 1",
        ["a4c3", "d1d2", "c3d5"],
        cp=300,
    )
    assert "fork" in themes
    assert "short" not in themes
    assert "advantage" not in themes


def test_fork_pin_skewer_and_discovery():
    from app.tagging.motifs import motif_tags

    # Knight a4-c3 forks the king on d1 and the queen on d5.
    assert "fork" in motif_tags("8/8/8/3q4/N7/8/8/1K1k4 w - - 0 1", "a4c3")
    # Bb5 pins the knight on c6 to the king on e8 (d7 and e2 are empty).
    assert "pin" in motif_tags(
        "r1bqkbnr/ppp2ppp/2n5/8/4P3/8/PPPP2PP/RNBQKBNR w KQkq - 0 1",
        "f1b5",
    )
    # Rook to a4 skewers the king on a6 in front of the queen on a8.
    assert "skewer" in motif_tags("q7/8/k7/8/7R/8/8/6K1 w - - 0 1", "h4a4")
    # Bishop steps off the e-file and discovers the rook's attack on the queen.
    assert "discoveredAttack" in motif_tags("4q2k/8/8/8/4B3/8/8/4R2K w - - 0 1", "e4c6")


def test_get_tagger_returns_callable():
    tagger = get_tagger()
    fen = "8/8/8/8/8/8/8/4K2k w - - 0 1"
    tags = tagger.tag(fen, ["e1d1"], _moment(fen=fen, severity="mistake"))
    assert "mistake" in tags


def test_stub_tagger_after_opponent_error():
    fen = "8/8/8/8/8/8/8/4K2k w - - 0 1"
    tags = stub_tagger().tag(
        fen,
        ["e1d1"],
        _moment(fen=fen, severity="excellent", kind="opportunity", opponent_swing=30),
    )
    assert "after_opponent_error" in tags
    assert "excellent" in tags

    own_tags = stub_tagger().tag(
        fen,
        ["e1d1"],
        _moment(fen=fen, severity="blunder", kind="own"),
    )
    assert "after_opponent_error" not in own_tags
    assert "blunder" in own_tags
