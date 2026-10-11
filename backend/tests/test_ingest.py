from pathlib import Path

from app.pipeline.ingest import parse_pgn_for_player

ROOT = Path(__file__).resolve().parents[2]  # GameReviewCards/
SAMPLE = ROOT / "sample_data"


def test_match_demo_player_clear_blunder():
    text = (SAMPLE / "sample_clear_blunder.pgn").read_text(encoding="utf-8")
    res = parse_pgn_for_player(text, "DemoPlayer")
    assert len(res.games) == 1
    assert res.games[0].headers.get("White") == "DemoPlayer"
    assert len(res.skipped) == 0


def test_skip_wrong_username():
    text = (SAMPLE / "sample_clear_blunder.pgn").read_text(encoding="utf-8")
    res = parse_pgn_for_player(text, "Nobody")
    assert res.games == []
    assert any(s["reason"] == "username_not_in_game" for s in res.skipped)


def test_skip_unsupported_variant():
    pgn = """
[Event "Crazy"]
[White "DemoPlayer"]
[Black "X"]
[Variant "Crazyhouse"]
[Result "*"]

1. e4 *
"""
    res = parse_pgn_for_player(pgn, "DemoPlayer")
    assert res.games == []
    assert any("unsupported_variant" in s["reason"] for s in res.skipped)


def test_sample_two_games_counts():
    text = (SAMPLE / "sample_two_games.pgn").read_text(encoding="utf-8")
    res = parse_pgn_for_player(text, "DemoPlayer")
    assert len(res.games) >= 1
