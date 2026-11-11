import chess
import pytest

from relaxed.ingest.engine import assert_eval_symmetry, find_stockfish
from relaxed.ingest.flip import (
    assert_flip_sound,
    ensure_white_to_move,
    fen_key,
    flip_comment,
    flip_fen,
    flip_uci,
    perft,
)

BACK_RANK_WHITE = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1"
BACK_RANK_BLACK = "4r1k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1"
CASTLING = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"
EN_PASSANT = "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1"
PROMOTION = "2k5/P7/2K5/8/8/8/8/8 w - - 0 1"
CHECK = "4k3/8/8/8/8/8/4r3/4K3 w - - 0 1"


@pytest.mark.parametrize(
    "fen,ucis",
    [
        (BACK_RANK_WHITE, ["e1e8"]),
        (CASTLING, ["e1g1", "e1c1"]),
        (EN_PASSANT, ["e5d6"]),
        (PROMOTION, ["a7a8q"]),
        (CHECK, ["e1d1", "e1f1"]),
        (chess.STARTING_FEN, ["e2e4", "d2d4", "g1f3"]),
    ],
)
def test_flip_involution_and_perft(fen, ucis):
    assert fen_key(flip_fen(flip_fen(fen))) == fen_key(fen)
    for uci in ucis:
        assert flip_uci(flip_uci(uci)) == uci
    assert_flip_sound(fen, [{"uci": uci, "children": []} for uci in ucis])
    board = chess.Board(fen)
    assert perft(board, 3) == perft(board.mirror(), 3)


def test_comment_swaps_colors_once():
    assert flip_comment("Black mates on the back rank.") == "White mates on the back rank."
    assert flip_comment("White's rook") == "Black's rook"
    assert flip_comment(flip_comment("White vs Black")) == "White vs Black"


def test_ensure_white_flips_black_mate():
    puzzle = {
        "id": "x",
        "start_fen": BACK_RANK_BLACK,
        "original_fen": BACK_RANK_BLACK,
        "goal": "mate",
        "themes": ["mate"],
        "tree": [
            {
                "uci": "e8e1",
                "san": "Re1#",
                "is_solution": True,
                "comment": "Black mates.",
                "children": [],
            }
        ],
        "was_flipped": False,
        "source": {"name": "t", "id": "x"},
    }
    out = ensure_white_to_move(puzzle)
    assert out["was_flipped"] is True
    assert chess.Board(out["start_fen"]).turn == chess.WHITE
    assert fen_key(out["start_fen"]) == fen_key(BACK_RANK_WHITE)
    assert out["tree"][0]["uci"] == "e1e8"
    assert out["tree"][0]["san"] == "Re8#"
    assert out["tree"][0]["comment"] == "White mates."
    assert ensure_white_to_move(out)["start_fen"] == out["start_fen"]


@pytest.mark.skipif(not find_stockfish(), reason="Stockfish not installed")
def test_stm_eval_matches_after_flip():
    assert_eval_symmetry("4k3/8/8/8/8/8/8/4K3 w - - 0 1", depth=6)
    assert_eval_symmetry(BACK_RANK_WHITE, depth=6)
