import json

from app.models import Card
from app.pipeline.evaluate import Classification, classify_move
from app.scheduler import Grade


def _card(**kwargs) -> Card:
    defaults = dict(
        id="card_test",
        user_id="local",
        deck_id="deck_test",
        fen="r1bqk2r/ppp1bppp/3p1n2/n2P4/4P3/3B4/PPP2PPP/RNBQ1RK1 w kq - 2 9",
        side_to_move="w",
        played_line_json=json.dumps(["f2f4"]),
        best_line_json=json.dumps(["b2b4"]),
        tags_json="[]",
        preferred_mode="improve",
        winpct_after_played=32.0,
        winpct_after_best=53.0,
    )
    defaults.update(kwargs)
    return Card(**defaults)


def test_classify_repeated_mistake():
    r = classify_move(_card(), "f2f4")
    assert r.classification == Classification.REPEATED_MISTAKE
    assert r.grade == Grade.missed
    assert r.engine is False


def test_classify_best():
    r = classify_move(_card(), "b2b4")
    assert r.classification == Classification.BEST
    assert r.grade == Grade.got_it


def test_classify_illegal_raises():
    try:
        classify_move(_card(), "a2a8")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "Illegal" in str(exc) or "Invalid" in str(exc)
