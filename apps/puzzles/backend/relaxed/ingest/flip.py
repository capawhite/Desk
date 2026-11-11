"""Vertical mirror + color swap. Solver always becomes White.

Uses chess.Board.mirror() / chess.square_mirror() only — never a 180° rotation.
"""

from __future__ import annotations

import re
from typing import Any, Dict, Iterable, List, Optional

import chess

from relaxed.ingest.errors import IngestError


def fen_key(fen: str) -> str:
    return " ".join(fen.split(" ")[:4])


def flip_fen(fen: str) -> str:
    return chess.Board(fen).mirror().fen()


def flip_uci(uci: str) -> str:
    move = chess.Move.from_uci(uci)
    flipped = chess.Move(
        chess.square_mirror(move.from_square),
        chess.square_mirror(move.to_square),
        promotion=move.promotion,
    )
    return flipped.uci()


def flip_comment(text: Optional[str]) -> Optional[str]:
    if not text:
        return text
    pairs = (
        (r"\bWhite\b", "§W§"),
        (r"\bBlack\b", "§B§"),
        (r"\bwhite\b", "§w§"),
        (r"\bblack\b", "§b§"),
    )
    out = text
    for pattern, token in pairs:
        out = re.sub(pattern, token, out)
    out = out.replace("§W§", "Black").replace("§B§", "White")
    out = out.replace("§w§", "black").replace("§b§", "white")
    return out


def flip_tree(fen: str, nodes: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    board = chess.Board(fen)
    flipped_board = board.mirror()
    return _flip_nodes(board, flipped_board, nodes)


def _flip_nodes(
    board: chess.Board,
    flipped: chess.Board,
    nodes: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for node in nodes:
        uci = node["uci"]
        move = chess.Move.from_uci(uci)
        if move not in board.legal_moves:
            raise IngestError("illegal_tree", "Move %s is illegal in %s" % (uci, board.fen()))
        flipped_uci = flip_uci(uci)
        flipped_move = chess.Move.from_uci(flipped_uci)
        if flipped_move not in flipped.legal_moves:
            raise IngestError(
                "flip_failed",
                "Flipped move %s is illegal in %s (from %s)" % (flipped_uci, flipped.fen(), uci),
            )
        san = flipped.san(flipped_move)
        board.push(move)
        flipped.push(flipped_move)
        children = _flip_nodes(board, flipped, node.get("children") or [])
        flipped.pop()
        board.pop()
        item = {
            "uci": flipped_uci,
            "san": san,
            "is_solution": bool(node.get("is_solution", True)),
            "children": children,
        }
        if node.get("comment"):
            item["comment"] = flip_comment(node["comment"])
        if node.get("eval"):
            item["eval"] = node["eval"]
        out.append(item)
    return out


def flip_puzzle(puzzle: Dict[str, Any]) -> Dict[str, Any]:
    """Color-flip a Black-to-solve puzzle so the solver is White."""
    start = puzzle["start_fen"]
    board = chess.Board(start)
    if board.turn == chess.WHITE:
        return dict(puzzle)

    original = puzzle.get("original_fen") or start
    lead = puzzle.get("lead_in_move")
    flipped_start = flip_fen(start)
    extras = [lead["uci"]] if lead and lead.get("uci") else []
    assert_flip_sound(start, puzzle.get("tree") or [], extras)

    flipped_tree = flip_tree(start, puzzle.get("tree") or [])
    flipped_original = flip_fen(original)
    flipped_lead = None
    if lead and lead.get("uci"):
        flipped_lead_uci = flip_uci(lead["uci"])
        lead_board = chess.Board(flipped_original)
        lead_move = chess.Move.from_uci(flipped_lead_uci)
        if lead_move not in lead_board.legal_moves:
            raise IngestError("flip_failed", "Flipped lead-in %s is illegal" % flipped_lead_uci)
        flipped_lead = {"uci": flipped_lead_uci, "san": lead_board.san(lead_move)}
        lead_board.push(lead_move)
        if fen_key(lead_board.fen()) != fen_key(flipped_start):
            raise IngestError(
                "flip_failed",
                "Flipped lead-in does not reach flipped start_fen",
            )

    next_puzzle = dict(puzzle)
    next_puzzle["start_fen"] = flipped_start
    next_puzzle["original_fen"] = flipped_original
    next_puzzle["tree"] = flipped_tree
    next_puzzle["was_flipped"] = True
    if flipped_lead:
        next_puzzle["lead_in_move"] = flipped_lead
    elif "lead_in_move" in next_puzzle:
        next_puzzle.pop("lead_in_move")
    source = dict(next_puzzle.get("source") or {})
    source.setdefault("fen", original)
    next_puzzle["source"] = source
    return next_puzzle


def collect_ucis(nodes: List[Dict[str, Any]], lead: Optional[Dict[str, Any]] = None) -> List[str]:
    ucis: List[str] = []
    if lead and lead.get("uci"):
        ucis.append(lead["uci"])

    def walk(items: List[Dict[str, Any]]) -> None:
        for node in items:
            ucis.append(node["uci"])
            walk(node.get("children") or [])

    walk(nodes)
    return ucis


def perft(board: chess.Board, depth: int) -> int:
    if depth == 0:
        return 1
    count = 0
    for move in board.legal_moves:
        board.push(move)
        count += perft(board, depth - 1)
        board.pop()
    return count


def assert_involution(fen: str, ucis: Iterable[str]) -> None:
    once = flip_fen(fen)
    twice = flip_fen(once)
    if fen_key(twice) != fen_key(fen):
        raise IngestError("flip_failed", "flip(flip(fen)) != fen for %s" % fen)
    for uci in ucis:
        back = flip_uci(flip_uci(uci))
        if back != uci:
            raise IngestError("flip_failed", "flip(flip(%s)) == %s" % (uci, back))


def assert_perft_equal(fen: str, depth: int = 3) -> None:
    board = chess.Board(fen)
    mirrored = board.mirror()
    if perft(board, depth) != perft(mirrored, depth):
        raise IngestError("flip_failed", "perft(%s) mismatch after flip" % depth)


def assert_flipped_tree_legal(fen: str, nodes: List[Dict[str, Any]]) -> None:
    board = chess.Board(fen)
    flipped = board.mirror()
    _assert_flipped_nodes(board, flipped, nodes)


def _assert_flipped_nodes(
    board: chess.Board,
    flipped: chess.Board,
    nodes: List[Dict[str, Any]],
) -> None:
    for node in nodes:
        uci = node["uci"]
        move = chess.Move.from_uci(uci)
        if move not in board.legal_moves:
            raise IngestError("illegal_tree", "Move %s illegal in %s" % (uci, board.fen()))
        flipped_move = chess.Move.from_uci(flip_uci(uci))
        if flipped_move not in flipped.legal_moves:
            raise IngestError("flip_failed", "Flipped %s illegal in %s" % (flip_uci(uci), flipped.fen()))
        board.push(move)
        flipped.push(flipped_move)
        _assert_flipped_nodes(board, flipped, node.get("children") or [])
        flipped.pop()
        board.pop()


def assert_flip_sound(
    fen: str,
    nodes: List[Dict[str, Any]],
    extra_ucis: Optional[Iterable[str]] = None,
    perft_depth: int = 3,
) -> None:
    ucis = collect_ucis(nodes)
    if extra_ucis:
        ucis = list(extra_ucis) + ucis
    assert_involution(fen, ucis)
    assert_perft_equal(fen, perft_depth)
    assert_flipped_tree_legal(fen, nodes)


def ensure_white_to_move(puzzle: Dict[str, Any]) -> Dict[str, Any]:
    board = chess.Board(puzzle["start_fen"])
    if board.chess960:
        raise IngestError("chess960", "Chess960 is out of scope")
    if board.turn == chess.BLACK:
        return flip_puzzle(puzzle)
    return dict(puzzle)
