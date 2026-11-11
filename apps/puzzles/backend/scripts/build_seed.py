"""Build data/seed/puzzles.json with verified SAN and legal trees.

Run from the repo:  python backend/scripts/build_seed.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import chess

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "seed" / "puzzles.json"


def line(start_fen: str, plies: list[str], comments: dict[str, str] | None = None) -> list[dict]:
    """Build a single variation from alternating UCI plies, first ply is the user move."""
    comments = comments or {}
    board = chess.Board(start_fen)

    def build(index: int) -> list[dict]:
        if index >= len(plies):
            return []
        uci = plies[index]
        move = chess.Move.from_uci(uci)
        if move not in board.legal_moves:
            raise ValueError(f"Illegal {uci} at ply {index} in {board.fen()} (line {plies})")
        san = board.san(move)
        board.push(move)
        kids = build(index + 1)
        board.pop()
        item = {"uci": uci, "san": san, "is_solution": True, "children": kids}
        if uci in comments:
            item["comment"] = comments[uci]
        return [item]

    return build(0)


def puzzle(**kwargs) -> dict:
    start = kwargs["start_fen"]
    board = chess.Board(start)
    if not board.is_valid():
        raise ValueError(f"{kwargs['id']} start_fen is illegal: {start}")
    if board.turn != chess.WHITE:
        raise ValueError(f"{kwargs['id']} start_fen must be White to move")
    original = kwargs.get("original_fen")
    if original:
        orig = chess.Board(original)
        if not orig.is_valid():
            raise ValueError(f"{kwargs['id']} original_fen is illegal: {original}")
    if "original_fen" not in kwargs:
        kwargs["original_fen"] = start
    if "was_flipped" not in kwargs:
        kwargs["was_flipped"] = False
    if "source" not in kwargs:
        kwargs["source"] = {"name": "relaxed-seed", "id": kwargs["id"]}
    return kwargs


def skewer_tree() -> list[dict]:
    start = "q3k3/8/8/8/8/8/8/4K2R w K - 0 1"
    board = chess.Board(start)
    rh8 = chess.Move.from_uci("h1h8")
    assert rh8 in board.legal_moves
    board.push(rh8)
    flights = []
    for move in board.legal_moves:
        child_board = board.copy()
        san = child_board.san(move)
        child_board.push(move)
        take = chess.Move.from_uci("h8a8")
        if take not in child_board.legal_moves:
            raise ValueError(f"Rxa8 illegal after {san}")
        take_san = child_board.san(take)
        flights.append(
            {
                "uci": move.uci(),
                "san": san,
                "is_solution": True,
                "children": [
                    {"uci": "h8a8", "san": take_san, "is_solution": True, "children": []}
                ],
            }
        )
    return [
        {
            "uci": "h1h8",
            "san": "Rh8+",
            "is_solution": True,
            "comment": "Skewer the king and queen.",
            "children": flights,
        }
    ]


def two_mate_branch() -> list[dict]:
    start = "k7/7Q/1K6/8/8/8/8/8 w - - 0 1"
    return [
        *line(start, ["h7h8"], {"h7h8": "One mate."}),
        *line(start, ["h7a7"], {"h7a7": "The other mate."}),
    ]


def build() -> list[dict]:
    two_rook = "2r3k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1"
    lead_original = "6k1/5ppp/8/8/4r3/8/5PPP/4R1K1 b - - 0 1"
    lead_board = chess.Board(lead_original)
    lead_move = chess.Move.from_uci("e4e8")
    lead_san = lead_board.san(lead_move)
    lead_board.push(lead_move)
    lead_start = lead_board.fen()

    return [
        puzzle(
            id="back-rank-mate",
            start_fen="6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1",
            goal="mate",
            rating=600,
            themes=["mate", "backRankMate", "mateIn1"],
            tree=line("6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1", ["e1e8"], {"e1e8": "Back rank."}),
        ),
        puzzle(
            id="queen-mate",
            start_fen="7k/5K2/8/8/8/8/8/6Q1 w - - 0 1",
            goal="mate",
            rating=500,
            themes=["mate", "mateIn1"],
            tree=[
                *line("7k/5K2/8/8/8/8/8/6Q1 w - - 0 1", ["g1g8"]),
                *line("7k/5K2/8/8/8/8/8/6Q1 w - - 0 1", ["g1g7"]),
                *line("7k/5K2/8/8/8/8/8/6Q1 w - - 0 1", ["g1h1"]),
                *line("7k/5K2/8/8/8/8/8/6Q1 w - - 0 1", ["g1h2"]),
            ],
        ),
        puzzle(
            id="two-rook-mate-2",
            start_fen=two_rook,
            goal="mate",
            rating=900,
            themes=["mate", "backRankMate", "mateIn2"],
            tree=line(two_rook, ["e2e8", "c8e8", "e1e8"], {"e2e8": "Deflect the rook."}),
        ),
        puzzle(
            id="scholars-mate",
            start_fen="r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
            goal="mate",
            rating=400,
            themes=["mate", "mateIn1", "kingsideAttack"],
            tree=line(
                "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
                ["h5f7"],
            ),
        ),
        puzzle(
            id="two-mate-branch",
            start_fen="k7/7Q/1K6/8/8/8/8/8 w - - 0 1",
            goal="mate",
            rating=700,
            themes=["mate", "mateIn1"],
            tree=two_mate_branch(),
        ),
        puzzle(
            id="hanging-queen",
            start_fen="4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1",
            goal="win_material",
            rating=550,
            themes=["hangingPiece", "queen"],
            tree=line("4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1", ["d1d5"]),
        ),
        puzzle(
            id="hanging-rook",
            start_fen="4k3/8/8/3r4/8/4N3/8/4K3 w - - 0 1",
            goal="win_material",
            rating=650,
            themes=["hangingPiece", "fork"],
            tree=line("4k3/8/8/3r4/8/4N3/8/4K3 w - - 0 1", ["e3d5"]),
        ),
        puzzle(
            id="lead-in-back-rank",
            start_fen=lead_start,
            original_fen=lead_original,
            lead_in_move={"uci": "e4e8", "san": lead_san},
            goal="mate",
            rating=800,
            themes=["mate", "backRankMate", "mateIn1"],
            tree=line(lead_start, ["e1e8"]),
        ),
        puzzle(
            id="knight-mate",
            start_fen="6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1",
            goal="mate",
            rating=850,
            themes=["mate", "mateIn1", "smotheredMate"],
            tree=line("6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", ["g5f7"]),
        ),
        puzzle(
            id="queen-file-mate",
            start_fen="4k3/1Q6/4K3/8/8/8/8/8 w - - 0 1",
            goal="mate",
            rating=500,
            themes=["mate", "mateIn1"],
            tree=line("4k3/1Q6/4K3/8/8/8/8/8 w - - 0 1", ["b7b8"]),
        ),
        puzzle(
            id="pin-bishop",
            start_fen="4k3/8/8/8/8/4b3/8/4Q1K1 w - - 0 1",
            goal="win_material",
            rating=600,
            themes=["hangingPiece", "pin"],
            tree=line("4k3/8/8/8/8/4b3/8/4Q1K1 w - - 0 1", ["e1e3"]),
        ),
        puzzle(
            id="promotion-mate",
            start_fen="2k5/P7/2K5/8/8/8/8/8 w - - 0 1",
            goal="mate",
            rating=750,
            themes=["mate", "mateIn1", "promotion"],
            tree=line("2k5/P7/2K5/8/8/8/8/8 w - - 0 1", ["a7a8q"]),
        ),
        puzzle(
            id="en-passant",
            start_fen="4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1",
            goal="win_material",
            rating=900,
            themes=["enPassant", "advancedPawn"],
            tree=line("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", ["e5d6"]),
        ),
        puzzle(
            id="skewer-queen",
            start_fen="q3k3/8/8/8/8/8/8/4K2R w K - 0 1",
            goal="win_material",
            rating=1100,
            themes=["skewer", "rookEndgame"],
            tree=skewer_tree(),
        ),
        puzzle(
            id="hanging-knight",
            start_fen="4k3/8/8/8/3n4/8/8/3QK3 w - - 0 1",
            goal="win_material",
            rating=520,
            themes=["hangingPiece"],
            tree=line("4k3/8/8/8/3n4/8/8/3QK3 w - - 0 1", ["d1d4"]),
        ),
    ]


def main() -> int:
    puzzles = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(puzzles, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(puzzles)} puzzles to {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
