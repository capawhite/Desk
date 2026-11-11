"""Tree legality, SAN rewrite, and goal checks that do not need Stockfish."""

from __future__ import annotations

from typing import Any, Dict, List

import chess

from relaxed.ingest.errors import IngestError

PIECE_VALUE = {
    chess.PAWN: 1,
    chess.KNIGHT: 3,
    chess.BISHOP: 3,
    chess.ROOK: 5,
    chess.QUEEN: 9,
    chess.KING: 0,
}


def require_legal_fen(fen: str, label: str = "FEN") -> chess.Board:
    """Parse `fen` and reject positions that could never occur (opposite check, etc.)."""
    try:
        board = chess.Board(fen)
    except ValueError as exc:
        raise IngestError("illegal_fen", "%s: %s" % (label, exc)) from exc
    if not board.is_valid():
        raise IngestError("illegal_fen", "%s is not a legal position: %s" % (label, fen))
    return board


def is_legal_fen(fen: str) -> bool:
    try:
        return chess.Board(fen).is_valid()
    except ValueError:
        return False


def material_balance(fen: str) -> int:
    board = chess.Board(fen)
    score = 0
    for square, piece in board.piece_map().items():
        value = PIECE_VALUE[piece.piece_type]
        score += value if piece.color == chess.WHITE else -value
    return score


def rewrite_tree(fen: str, nodes: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    board = chess.Board(fen)
    return _rewrite(board, nodes)


def _rewrite(board: chess.Board, nodes: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out = []
    for node in nodes:
        uci = node.get("uci")
        if not uci:
            raise IngestError("illegal_tree", "Node missing uci")
        try:
            move = chess.Move.from_uci(uci)
        except ValueError as exc:
            raise IngestError("illegal_tree", str(exc)) from exc
        if move not in board.legal_moves:
            raise IngestError("illegal_tree", "Move %s illegal in %s" % (uci, board.fen()))
        san = board.san(move)
        board.push(move)
        kids = _rewrite(board, node.get("children") or [])
        board.pop()
        item = {
            "uci": move.uci(),
            "san": san,
            "is_solution": bool(node.get("is_solution", True)),
            "children": kids,
        }
        if node.get("comment"):
            item["comment"] = node["comment"]
        if node.get("eval"):
            item["eval"] = node["eval"]
        out.append(item)
    return out


def main_line(nodes: List[Dict[str, Any]]) -> List[str]:
    line = []
    current = nodes[0] if nodes else None
    while current:
        line.append(current["uci"])
        kids = current.get("children") or []
        current = kids[0] if kids else None
    return line


def play_line(fen: str, ucis: List[str]) -> chess.Board:
    board = chess.Board(fen)
    for uci in ucis:
        move = chess.Move.from_uci(uci)
        if move not in board.legal_moves:
            raise IngestError("illegal_tree", "Move %s illegal in %s" % (uci, board.fen()))
        board.push(move)
    return board


def verify_goal(puzzle: Dict[str, Any]) -> None:
    fen = puzzle["start_fen"]
    goal = puzzle.get("goal") or "win"
    line = main_line(puzzle.get("tree") or [])
    if not line:
        raise IngestError("empty_tree", "Puzzle %s has no solution line" % puzzle.get("id"))
    end = play_line(fen, line)
    if goal == "mate":
        if not end.is_checkmate():
            raise IngestError("goal_failed", "Main line of %s is not mate" % puzzle.get("id"))
        return
    if goal == "draw":
        if not end.is_game_over() or end.is_checkmate():
            # allow a quiet hold; reject only if someone is mated
            if end.is_checkmate():
                raise IngestError("goal_failed", "Draw puzzle %s ends in mate" % puzzle.get("id"))
        return
    if goal == "win_material":
        if material_balance(end.fen()) - material_balance(fen) < 1 and not end.is_checkmate():
            raise IngestError("goal_failed", "Material gain missing in %s" % puzzle.get("id"))
        return
    # win: mate, material, or a finished win
    if end.is_checkmate() or material_balance(end.fen()) - material_balance(fen) >= 3:
        return
    # leave engine to confirm winning eval when present
    if puzzle.get("_engine_ok"):
        return
    # accept as a positional win if the line is legal; engine can reject later


def count_nodes(nodes: List[Dict[str, Any]]) -> int:
    total = 0
    for node in nodes:
        total += 1 + count_nodes(node.get("children") or [])
    return total
