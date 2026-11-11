from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

import chess
import chess.pgn
import io


@dataclass
class PlayerGame:
    index: int
    headers: Dict[str, str]
    player_color: chess.Color
    board_root: chess.Board
    moves: List[chess.Move]
    skip_reason: Optional[str] = None


@dataclass
class IngestResult:
    games: List[PlayerGame] = field(default_factory=list)
    skipped: List[dict] = field(default_factory=list)


def _match_color(headers: Dict[str, str], username: str) -> Optional[chess.Color]:
    uname = username.strip().lower()
    if not uname:
        return None
    white = (headers.get("White") or "").strip().lower()
    black = (headers.get("Black") or "").strip().lower()
    if white == uname:
        return chess.WHITE
    if black == uname:
        return chess.BLACK
    return None


def parse_pgn_for_player(pgn_text: str, username: str) -> IngestResult:
    result = IngestResult()
    handle = io.StringIO(pgn_text)
    idx = 0
    while True:
        game = chess.pgn.read_game(handle)
        if game is None:
            break
        headers = {k: game.headers.get(k, "") for k in game.headers.keys()}
        variant = (headers.get("Variant") or "Standard").strip()
        if variant and variant.lower() not in ("standard", "chess", ""):
            result.skipped.append(
                {"index": idx, "reason": f"unsupported_variant:{variant}", "white": headers.get("White"), "black": headers.get("Black")}
            )
            idx += 1
            continue

        color = _match_color(headers, username)
        if color is None:
            result.skipped.append(
                {
                    "index": idx,
                    "reason": "username_not_in_game",
                    "white": headers.get("White"),
                    "black": headers.get("Black"),
                }
            )
            idx += 1
            continue

        board = game.board()
        moves: list[chess.Move] = []
        try:
            for move in game.mainline_moves():
                board.push(move)
                moves.append(move)
        except Exception as exc:
            result.skipped.append({"index": idx, "reason": f"illegal_pgn:{exc}"})
            idx += 1
            continue

        result.games.append(
            PlayerGame(
                index=idx,
                headers=headers,
                player_color=color,
                board_root=game.board(),
                moves=moves,
            )
        )
        idx += 1
    return result


def player_positions(game: PlayerGame) -> List[Tuple[int, str]]:
    """Return (ply_index_0based_before_player_move, fen) for each player turn."""
    board = game.board_root.copy(stack=False)
    out: List[Tuple[int, str]] = []
    for ply, move in enumerate(game.moves):
        if board.turn == game.player_color:
            out.append((ply, board.fen()))
        board.push(move)
    return out
