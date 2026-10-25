"""Puzzle export gate — study excellents and trivial hangers stay out."""

from app.pipeline.puzzle_filter import card_mapping_is_puzzle_worthy, is_puzzle_worthy


def test_rejects_excellent_study_cards():
    assert not is_puzzle_worthy(
        severity="excellent",
        best_line=["e2e4", "e7e5", "g1f3"],
        tags=["excellent", "opening"],
        findability=0.9,
        winpct_loss=0,
        winpct_before=50,
    )


def test_accepts_multi_move_mistake():
    assert is_puzzle_worthy(
        severity="mistake",
        best_line=["b2b4", "a5c6", "c1b2"],
        tags=["fork", "middlegame"],
        findability=0.5,
        winpct_loss=28,
        winpct_before=55,
    )


def test_rejects_short_hanging_piece():
    assert not is_puzzle_worthy(
        severity="mistake",
        best_line=["d1d5"],
        tags=["hangingPiece", "capture"],
        findability=0.4,
        winpct_loss=22,
        winpct_before=60,
    )


def test_accepts_mate_in_three_line():
    assert is_puzzle_worthy(
        severity="blunder",
        best_line=["d1h5", "g6h5", "h5h7", "g8h7", "c1h6"],
        tags=["mate", "mateIn3", "missed_mate"],
        findability=0.6,
        winpct_loss=80,
        winpct_before=40,
    )


def test_rejects_already_winning_non_mate():
    assert not is_puzzle_worthy(
        severity="blunder",
        best_line=["a1a8", "a8a1", "b1b8"],
        tags=["hangingPiece"],
        findability=0.5,
        winpct_loss=20,
        winpct_before=92,
    )


def test_card_mapping_reads_json_fields():
    card = {
        "severity": "mistake",
        "best_line_json": '["b2b4", "a5c6", "c1b2"]',
        "tags_json": '["fork"]',
        "findability_score": 0.55,
        "winpct_loss": 30,
        "winpct_before": 50,
    }
    assert card_mapping_is_puzzle_worthy(card)
