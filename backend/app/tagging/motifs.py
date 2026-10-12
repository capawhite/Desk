"""Tactical tags for the move that should have been played.

This is not the Lichess puzzle generator. It names a few patterns on the best
move: pin, fork, skewer, and discovered attack.
"""

from __future__ import annotations

from typing import List, Optional, Set, Tuple

import chess

_SLIDER_DIRS = {
    chess.BISHOP: ((1, 1), (1, -1), (-1, 1), (-1, -1)),
    chess.ROOK: ((1, 0), (-1, 0), (0, 1), (0, -1)),
    chess.QUEEN: ((1, 1), (1, -1), (-1, 1), (-1, -1), (1, 0), (-1, 0), (0, 1), (0, -1)),
}

_VALUE = {
    chess.PAWN: 1,
    chess.KNIGHT: 3,
    chess.BISHOP: 3,
    chess.ROOK: 5,
    chess.QUEEN: 9,
    chess.KING: 100,
}

SquarePiece = Tuple[int, chess.Piece]


def motif_tags(fen: str, uci: str) -> List[str]:
    try:
        board = chess.Board(fen)
        move = chess.Move.from_uci(uci)
    except ValueError:
        return []
    if move not in board.legal_moves:
        return []

    attacker = board.turn
    pins_before = _ray_pairs(board, attacker, richer_behind=True)
    skewers_before = _ray_pairs(board, attacker, richer_behind=False)
    discovered_before = _slider_targets(board, attacker, ignore=None)

    board.push(move)

    tags: List[str] = []
    if _is_fork(board, move.to_square):
        tags.append("fork")
    if _ray_pairs(board, attacker, richer_behind=True) - pins_before:
        tags.append("pin")
    if _ray_pairs(board, attacker, richer_behind=False) - skewers_before:
        tags.append("skewer")
    discovered_after = _slider_targets(board, attacker, ignore=move.to_square)
    if discovered_after - discovered_before:
        tags.append("discoveredAttack")
    return tags


def _is_fork(board: chess.Board, square: int) -> bool:
    piece = board.piece_at(square)
    if piece is None or piece.piece_type == chess.QUEEN:
        return False
    targets = 0
    for sq in board.attacks(square):
        victim = board.piece_at(sq)
        if victim and victim.color != piece.color and victim.piece_type != chess.PAWN:
            targets += 1
    return targets >= 2


def _ray_pairs(board: chess.Board, attacker: chess.Color, *, richer_behind: bool) -> Set[Tuple[int, int]]:
    pairs: Set[Tuple[int, int]] = set()
    for origin, piece in board.piece_map().items():
        if piece.color != attacker or piece.piece_type not in _SLIDER_DIRS:
            continue
        for dx, dy in _SLIDER_DIRS[piece.piece_type]:
            enemies = _enemies_on_ray(board, origin, dx, dy, attacker)
            if len(enemies) < 2:
                continue
            front_sq, front = enemies[0]
            back_sq, back = enemies[1]
            front_value = _VALUE[front.piece_type]
            back_value = _VALUE[back.piece_type]
            if richer_behind and back_value > front_value:
                pairs.add((front_sq, back_sq))
            elif not richer_behind and front_value > back_value:
                pairs.add((front_sq, back_sq))
    return pairs


def _enemies_on_ray(
    board: chess.Board,
    origin: int,
    dx: int,
    dy: int,
    attacker: chess.Color,
) -> List[SquarePiece]:
    x, y = chess.square_file(origin), chess.square_rank(origin)
    found: List[SquarePiece] = []
    while True:
        x += dx
        y += dy
        if not (0 <= x < 8 and 0 <= y < 8):
            break
        square = chess.square(x, y)
        piece = board.piece_at(square)
        if piece is None:
            continue
        if piece.color == attacker:
            break
        found.append((square, piece))
        if len(found) == 2:
            break
    return found


def _slider_targets(
    board: chess.Board, color: chess.Color, ignore: Optional[int]
) -> Set[Tuple[int, int]]:
    hits: Set[Tuple[int, int]] = set()
    for sq, piece in board.piece_map().items():
        if sq == ignore or piece.color != color or piece.piece_type not in _SLIDER_DIRS:
            continue
        for target in board.attacks(sq):
            victim = board.piece_at(target)
            if victim and victim.color != color:
                hits.add((sq, target))
    return hits
